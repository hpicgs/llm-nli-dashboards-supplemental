"""One request to a model of OpenAI (Responses API), of Anthropic (Messages API) or to a local
model served by Ollama (its chat API).

The run configuration names the provider and the model of the composer and of the checker:

    composer:
      provider: anthropic        # or: openai, ollama
      model: claude-opus-5-5
      effort: high               # optional: how much the model reasons
      max_output_tokens: 16000   # optional
      temperature: 0.2           # optional, OpenAI and Ollama only
      context_length: 32768      # optional, Ollama only
      host: http://localhost:11434   # optional, Ollama only

A message can hold files (the datasets of the charts).
The model then gets a code execution tool to read them. This needs an OpenAI or Anthropic model with code execution.
"""

import base64
import hashlib
import json
import os
import sqlite3
import time
import urllib.error
import urllib.request
from contextlib import closing

from common import HERE, REPO

KEY_FILE = HERE / ".env"        # not in git; holds the lines OPENAI_API_KEY=... and ANTHROPIC_API_KEY=...
KEY_NAMES = {"openai": "OPENAI_API_KEY", "anthropic": "ANTHROPIC_API_KEY"}
PROVIDERS = ("anthropic", "openai", "ollama")     # Ollama runs locally and needs no key

# Ollama: the address of the local server, unless the configuration or OLLAMA_HOST names another.
OLLAMA_HOST = "http://localhost:11434"
OLLAMA_TIMEOUT_SECONDS = 3600   # a local model can take long for one answer

# Anthropic requires a limit for the output, which includes the reasoning of the model.
ANTHROPIC_MAX_OUTPUT_TOKENS = 16000

# Anthropic, requests with files. The code execution tool runs the code of the model in a
# container of Anthropic, which holds the files of the request and has no internet access.
CODE_EXECUTION_TOOL = {"type": "code_execution_20260521", "name": "code_execution"}
FILE_LIFETIME_SECONDS = 3600    # uploads expire after an hour
MAX_PAUSED_REQUESTS = 5         # how often a turn that the API pauses is taken up again

_clients = {}


def read_key(provider):
    """The API key of a provider from the key file."""
    name = KEY_NAMES[provider]
    if not KEY_FILE.exists():
        raise SystemExit(f"No API key: create {KEY_FILE} with the line {name}=... (see .env.example)")
    for line in KEY_FILE.read_text(encoding="utf-8").splitlines():
        key, _, value = line.partition("=")
        if key.strip() == name and value.strip():
            return value.strip().strip('"').strip("'")
    raise SystemExit(f"{KEY_FILE} has no line {name}=...")


def prepare(settings, files=False):
    """Checks the settings of a model and makes the client of its provider.

    Called once before the requests are sent, so that a missing package, a missing key or
    a wrong setting stops the run at the start.
    files: whether the requests hold files, which the model reads with a code execution tool.
    """
    provider = settings.get("provider")
    if provider not in PROVIDERS:
        raise SystemExit(f'The configuration needs "provider:" anthropic, openai or ollama, not {provider!r}')
    if files and provider == "ollama":
        raise SystemExit("The datasets are files. Use OpenAI or "
                         "Anthropic for file attachments and code execution. Ollama cannot run these requests.")
    if provider == "anthropic" and settings.get("temperature") is not None:
        raise SystemExit("The Messages API of Anthropic takes no temperature: remove it from the configuration")
    for option in ("context_length", "host"):
        if provider != "ollama" and settings.get(option) is not None:
            raise SystemExit(f"{option} is a setting for Ollama only: remove it from the configuration")
    if provider == "ollama":
        prepare_ollama(settings)
        return
    if provider not in _clients:
        try:
            if provider == "openai":
                from openai import OpenAI as Client
            else:
                from anthropic import Anthropic as Client
        except ImportError:
            raise SystemExit(f"The package {provider} is missing. Activate the environment first: "
                             "source .venv/bin/activate (README.md, Setup)")
        _clients[provider] = Client(api_key=read_key(provider))


def ask(messages, settings):
    """Sends a conversation to the model. Returns the text of its answer, its reasoning, the token
    usage and the code that it ran.

    messages: a list of {"role": "system" | "user" | "assistant", "text": ..., "images": [paths],
              "files": [{"name": ..., "path": ...}]}. "images" and "files" are optional; the paths
              are relative to the repository. A file is given to the model under its name, with a
              code execution tool to read it (OpenAI or Anthropic).
    settings: the block "composer" or "checker" of the run configuration.

    The reasoning is what the model wrote before its answer, as far as the provider returns it:
    a summary of the reasoning (Anthropic), the reasoning itself (Ollama) or None (OpenAI).

    The usage holds the tokens of the request as counted by the provider and the time the request
    took, measured here from sending to the full answer:
    {"input_tokens": ..., "output_tokens": ..., "reasoning_tokens": ..., "seconds": ...}.
    The reasoning tokens are part of the output tokens.

    The code is what the model ran with the code execution tool, in order (code_steps); None for
    a request without files.
    """
    ask_provider = {"openai": ask_openai, "ollama": ask_ollama}.get(settings["provider"], ask_anthropic)
    start = time.monotonic()
    answer, reasoning, used, code = ask_provider(messages, settings)
    used["seconds"] = round(time.monotonic() - start, 1)
    return answer, reasoning or None, used, code


def picture(path):
    """A picture of the repository as base64 text."""
    return base64.b64encode((REPO / path).read_bytes()).decode("ascii")


def usage(response, reasoning_field):
    """The token usage of a request, in the same form for both providers.

    reasoning_field: the name under which the provider reports the reasoning tokens.
    """
    used = response.usage
    details = getattr(used, "output_tokens_details", None)
    return {
        "input_tokens": getattr(used, "input_tokens", None),
        "output_tokens": getattr(used, "output_tokens", None),
        "reasoning_tokens": getattr(details, reasoning_field, None),
    }


# ----- Uploaded datasets ---------------------------------------------------------------------

FILE_CACHES = {provider: HERE / f".{provider}-files.sqlite3" for provider in KEY_NAMES}
FILE_EXPIRY_MARGIN = 120  # leave time for the request to start


def cached_file_id(provider, file, missing_id=None):
    """Reuse uploads across stages and runs, preserving the filename used in the prompt."""
    data = (REPO / file["path"]).read_bytes()
    client = _clients[provider]
    scope = [str(client.base_url)]
    if provider == "openai":
        scope.extend([client.organization, client.project])
    scope.extend([client.api_key, file["name"]])
    digest = hashlib.sha256(json.dumps(scope).encode())
    digest.update(data)
    key = digest.hexdigest()

    # Lock before lookup so concurrent workers and processes cannot upload the same CSV twice.
    with closing(sqlite3.connect(FILE_CACHES[provider], timeout=120)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("CREATE TABLE IF NOT EXISTS uploads (key TEXT PRIMARY KEY, file_id TEXT, expires INTEGER)")
        db.execute("DELETE FROM uploads WHERE expires <= ?", (time.time() + FILE_EXPIRY_MARGIN,))
        row = db.execute("SELECT file_id FROM uploads WHERE key = ?", (key,)).fetchone()
        if row and row[0] != missing_id:
            return row[0]
        started = int(time.time())
        csv = (file["name"], data, "text/csv")
        if provider == "openai":
            uploaded = client.files.create(file=csv, purpose="user_data",
                                           expires_after={"anchor": "created_at", "seconds": FILE_LIFETIME_SECONDS})
            expires = uploaded.expires_at
        else:
            uploaded = client.files.upload(file=csv, expires_in_seconds=FILE_LIFETIME_SECONDS)
            expires = uploaded.expires_at.timestamp() if uploaded.expires_at else None
        expires = expires or started + FILE_LIFETIME_SECONDS
        db.execute("INSERT OR REPLACE INTO uploads VALUES (?, ?, ?)", (key, uploaded.id, expires))
        return uploaded.id


def send_with_files(provider, files, send):
    """Retry the initial request once if an upload was deleted before expiry."""
    if provider == "openai":
        from openai import BadRequestError, NotFoundError
    else:
        from anthropic import BadRequestError, NotFoundError

    ids = [cached_file_id(provider, file) for file in files]
    try:
        return send(ids)
    except (BadRequestError, NotFoundError) as error:
        message = str(error).lower()
        if not any(word in message for word in ("not found", "expired", "does not exist", "no such file")):
            raise
        for index, file_id in enumerate(ids):
            if file_id.lower() in message:
                ids[index] = cached_file_id(provider, files[index], missing_id=file_id)
                break
        else:
            raise
    return send(ids)


# ----- OpenAI: Responses API ------------------------------------------------------------------

def ask_openai(messages, settings):
    request = {"model": settings["model"], "input": [openai_message(message) for message in messages]}
    for option in ("temperature", "max_output_tokens"):
        if settings.get(option) is not None:
            request[option] = settings[option]
    if settings.get("effort"):
        request["reasoning"] = {"effort": settings["effort"]}
    client = _clients["openai"]
    files = [file for message in messages for file in message.get("files", [])]
    code = None
    if files:
        def send(ids):
            request["tools"] = [{"type": "code_interpreter", "container": {"type": "auto", "file_ids": ids}}]
            request["include"] = ["code_interpreter_call.outputs"]
            return client.responses.create(**request)

        response = send_with_files("openai", files, send)
        code = [
            {"tool": "code_interpreter", "input": {"code": call.code},
             "result": {"status": call.status, "outputs": call.model_dump(mode="json")["outputs"]}}
            for call in response.output if call.type == "code_interpreter_call"
        ]
    else:
        response = client.responses.create(**request)
    # The reasoning of the model is not asked for here, so there is none to return.
    return response.output_text, None, usage(response, "reasoning_tokens"), code


def openai_message(message):
    if not message.get("images"):
        return {"role": message["role"], "content": message["text"]}
    content = [{"type": "input_text", "text": message["text"]}]
    for path in message["images"]:
        content.append({"type": "input_image", "image_url": f"data:image/png;base64,{picture(path)}"})
    return {"role": message["role"], "content": content}


# ----- Anthropic: Messages API ----------------------------------------------------------------

def ask_anthropic(messages, settings):
    request = {
        "model": settings["model"],
        "max_tokens": settings.get("max_output_tokens") or ANTHROPIC_MAX_OUTPUT_TOKENS,
        # The system message is a field of its own; the other messages alternate between user and assistant.
        "system": "\n".join(message["text"] for message in messages if message["role"] == "system"),
        # The models reason on their own (adaptive thinking, also without this setting). "summarized"
        # makes the API return a summary of the reasoning; without it the reasoning blocks are empty.
        # The reasoning itself is never returned. Models that do not reason by default (Opus 4.8 and
        # older) start to reason with this setting.
        "thinking": {"type": "adaptive", "display": "summarized"},
    }
    if settings.get("effort"):
        request["output_config"] = {"effort": settings["effort"]}
    if any(message.get("files") for message in messages):
        return ask_anthropic_with_files(request, messages)
    request["messages"] = [anthropic_message(message) for message in messages if message["role"] != "system"]
    response = _clients["anthropic"].messages.create(**request)
    # The text blocks are the answer, the thinking blocks the summary of the reasoning.
    answer = "".join(block.text for block in response.content if block.type == "text")
    reasoning = "\n\n".join(block.thinking for block in response.content if block.type == "thinking" and block.thinking)
    return answer, reasoning, usage(response, "thinking_tokens"), None


def anthropic_message(message, file_ids=()):
    if not message.get("images") and not file_ids:
        return {"role": message["role"], "content": message["text"]}
    # Pictures first, then the text, as the documentation of Anthropic recommends; then the files.
    content = [
        {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": picture(path)}}
        for path in message.get("images", [])
    ]
    content.append({"type": "text", "text": message["text"]})
    for file_id in file_ids:
        content.append({"type": "container_upload", "file_id": file_id})
    return {"role": message["role"], "content": content}


def ask_anthropic_with_files(request, messages):
    """A request whose messages hold files. The files are uploaded (Files API) and put into the
    container of the code execution tool, where the model reads them with code that it writes.
    Anthropic runs the code and gives its output back to the model within the same turn.

    request: the request as ask_anthropic builds it, without its messages.
    """
    client = _clients["anthropic"]
    messages = [message for message in messages if message["role"] != "system"]
    files = [file for message in messages for file in message.get("files", [])]
    request["tools"] = [CODE_EXECUTION_TOOL]

    def stream_response():
        with client.messages.stream(**request) as stream:
            return stream.get_final_message()

    def start_turn(ids):
        # Mount uploads on the final user turn, after any scripted assistant replies.
        request["messages"] = [anthropic_message(message) for message in messages[:-1]]
        request["messages"].append(anthropic_message(messages[-1], ids))
        return stream_response()

    # One turn of the model can come in several responses: the API pauses a long turn
    # (stop_reason "pause_turn"), and the turn goes on when the response is sent back as it is,
    # in the same container. The request is streamed, since a turn with code can take minutes.
    blocks = []
    used = {"input_tokens": 0, "output_tokens": 0, "reasoning_tokens": 0}
    for turn in range(MAX_PAUSED_REQUESTS + 1):
        response = send_with_files("anthropic", files, start_turn) if turn == 0 else stream_response()
        blocks += response.content
        for key, tokens in usage(response, "thinking_tokens").items():
            used[key] += tokens or 0
        if response.stop_reason != "pause_turn":
            break
        request["messages"].append({"role": "assistant", "content": response.content})
        if response.container:
            request["container"] = response.container.id
    else:
        raise RuntimeError(f"the turn of the model is still paused after {MAX_PAUSED_REQUESTS + 1} requests")

    # The model can write text before and between its calls of the tool; all of it is the answer.
    answer = "\n\n".join(block.text for block in blocks if block.type == "text")
    reasoning = "\n\n".join(block.thinking for block in blocks if block.type == "thinking" and block.thinking)
    return answer, reasoning, used, code_steps(blocks)


def code_steps(blocks):
    """What the model ran with the code execution tool, in order. One entry per call:

      tool    bash_code_execution (a shell command, e.g. one that runs Python) or
              text_editor_code_execution (it views, creates or edits a file)
      input   what the model sent, e.g. {"command": ...}
      result  what came back, e.g. stdout, stderr and return_code of a command, or an error code;
              None if the response holds no result for the call
    """
    steps, by_id = [], {}
    for block in blocks:
        if block.type == "server_tool_use":
            by_id[block.id] = {"tool": block.name, "input": block.input, "result": None}
            steps.append(by_id[block.id])
        elif block.type.endswith("code_execution_tool_result") and block.tool_use_id in by_id:
            by_id[block.tool_use_id]["result"] = block.content.model_dump(mode="json")
    return steps


# ----- Ollama: chat API of the local server ---------------------------------------------------

def ollama_host(settings):
    return (settings.get("host") or os.environ.get("OLLAMA_HOST") or OLLAMA_HOST).rstrip("/")


def ollama_post(settings, path, body, timeout=OLLAMA_TIMEOUT_SECONDS):
    """Sends a request to the Ollama server and returns its answer as a dictionary."""
    request = urllib.request.Request(ollama_host(settings) + path, data=json.dumps(body).encode("utf-8"),
                                     headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as error:
        message = error.read().decode("utf-8", "replace")
        raise RuntimeError(f"Ollama answered {error.code}: {message}") from None


def prepare_ollama(settings):
    """Checks that the server runs and has the model."""
    try:
        details = ollama_post(settings, "/api/show", {"model": settings["model"]}, timeout=30)
    except urllib.error.URLError:
        raise SystemExit(f"Ollama does not answer at {ollama_host(settings)}: start it (ollama serve or the app)")
    except RuntimeError:
        raise SystemExit(f"Ollama has no model {settings['model']!r}: ollama pull {settings['model']}")
    if "vision" not in details.get("capabilities", []):
        print(f"Warning: Ollama does not list {settings['model']} as a model that accepts images")


def ask_ollama(messages, settings):
    request = {"model": settings["model"], "messages": [ollama_message(message) for message in messages],
               "stream": False}
    options = {}
    if settings.get("temperature") is not None:
        options["temperature"] = settings["temperature"]
    if settings.get("max_output_tokens") is not None:
        options["num_predict"] = settings["max_output_tokens"]
    if settings.get("context_length") is not None:
        options["num_ctx"] = settings["context_length"]
    if options:
        request["options"] = options
    if settings.get("effort") is not None:
        # Ollama's think: true or false for a model with a thinking switch, a level name for others
        # (the values that ollama show lists). "off" is false.
        effort = settings["effort"]
        request["think"] = {"on": True, "off": False, "none": False}.get(effort, effort)
    response = ollama_post(settings, "/api/chat", request)
    # message.content is the answer; message.thinking is the reasoning of a model that reasons.
    # Ollama counts the output tokens with the reasoning and does not report the reasoning tokens apart.
    used = {"input_tokens": response.get("prompt_eval_count"), "output_tokens": response.get("eval_count"),
            "reasoning_tokens": None}
    return response["message"]["content"], response["message"].get("thinking"), used, None


def ollama_message(message):
    entry = {"role": message["role"], "content": message["text"]}
    if message.get("images"):
        entry["images"] = [picture(path) for path in message["images"]]
    return entry
