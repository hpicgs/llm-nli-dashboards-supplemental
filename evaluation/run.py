"""Runs the items of the banks of a run configuration under each condition with each model.

    python evaluation/run.py evaluation/config/generated_anthropic.yaml [--model NAME] [--condition NAME] [--limit N]

Every item is one fresh session: a new browser page and a new chat for the two integrations,
one request for the image and question-only conditions. Each session that ends writes one record,
evaluation/runs/<run>/records/<model>/<condition>/<bank>_<id>.json, with everything that the
session returned.

Models of different lanes run at the same time, up to parallel_providers of them; the models
of one lane run one after another, each with up to the `workers` of its lane at once. A model's
lane is its `lane` setting, or its provider if it has none.

Running the same command again continues the run: a session with a record is not run again,
except one that ended with the status "error" (a failed request, for example). Stopping the script
(Ctrl+C, a shutdown) loses at most the sessions that were running.

--model and --condition run only one model or condition of the configuration; --limit runs only
the first N items of each bank, for a trial.

A bank is a JSON file of the repository or an external benchmark, which an adapter in
evaluation/benchmarks/ reads from repos/ when the run starts. An item with images of
its own (the item of a benchmark) gets them in image_cards in the place of the screenshots of a
dashboard; it has no dashboard, so it runs only in image_cards and question_only.
"""

import argparse
import hashlib
import importlib
import json
import os
import random
import re
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent          # evaluation/
REPO = HERE.parent
sys.path.insert(0, str(REPO / "generation"))
import llm                                      # noqa: E402  (requests for the image and question-only conditions)
import cost as costs                            # noqa: E402  (dollars of a session, from the prices of the configuration)

INTEGRATIONS = {"lumos": REPO / "integrations" / "Lumos", "vacp": REPO / "integrations" / "VACP"}
CONDITIONS = ("lumos", "vacp", "image_cards", "question_only")
SCREENSHOTS = Path("data/snapshot/screenshots")  # relative to the repository, as llm.picture expects
SERVER_START_SECONDS = 180
STARTUP_SECONDS = 180                           # time of a CLI call beyond the chat: browser, page, data

log_lock = threading.Lock()
stopping = threading.Event()                    # set at a stop: sessions that have not started are skipped
servers = set()                                 # the servers that run, so that a stop can end them


# ----- Configuration --------------------------------------------------------------------------

def load_config(path):
    config = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
    for condition in config["conditions"]:
        if condition not in CONDITIONS:
            raise SystemExit(f"Unknown condition {condition!r}: use {', '.join(CONDITIONS)}")
    providers = config["providers"] = config.get("providers") or {}
    lanes = {model["lane"] for model in config.get("models") or [] if model.get("lane")}
    for provider, settings in providers.items():
        if provider not in llm.PROVIDERS and provider not in lanes:
            raise SystemExit(f"Unknown provider {provider!r} under providers: use {', '.join(llm.PROVIDERS)}, or a lane of a model")
        if set(settings or {}) - {"workers"} or int((settings or {}).get("workers", 1)) < 1:
            raise SystemExit(f"providers: {provider}: takes workers, a number of at least 1")
    names = set()
    for model in config["models"]:
        if model.get("provider") not in llm.PROVIDERS:
            raise SystemExit(f"A model needs provider: {', '.join(llm.PROVIDERS)}")
        if model.get("temperature") is not None and model["provider"] != "ollama":
            raise SystemExit("temperature is a setting for Ollama only")
        if model.get("max_output_tokens") is not None and model["provider"] != "ollama":
            raise SystemExit("max_output_tokens is a setting for Ollama only")
        model.setdefault("name", model_name(model))
        if model["name"] in names:
            raise SystemExit(f"Two models have the name {model['name']!r}: give one a name of its own")
        names.add(model["name"])
    return config


def model_name(model):
    """A name for the folders of a model: its name and its level of reasoning."""
    name = model["model"] + (f"-{model['reasoning']}" if model.get("reasoning") else "")
    return re.sub(r"[^A-Za-z0-9.-]+", "_", name)


def load_banks(config, limit=None):
    """{label: (items, sha256 of the source files)}.

    A bank is the path of a JSON file, or the settings of an external benchmark: adapter (a module
    of evaluation/benchmarks/), its own settings, and optionally sample (how many items, drawn at
    random with seed, in the order of the benchmark).
    """
    banks = {}
    for label, entry in config["banks"].items():
        if isinstance(entry, str):
            items, sources = json.loads((REPO / entry).read_bytes()), [entry]
        else:
            adapter = importlib.import_module(f"benchmarks.{entry['adapter']}")
            items, sources = adapter.load(entry)
            if entry.get("sample"):
                drawn = set(random.Random(entry.get("seed", 1)).sample(range(len(items)), int(entry["sample"])))
                items = [item for i, item in enumerate(items) if i in drawn]
        if any(not item.get("dashboard") for item in items) and set(config["conditions"]) & set(INTEGRATIONS):
            raise SystemExit(f"Bank {label} has items without a dashboard: use only image_cards and question_only")
        digest = hashlib.sha256(b"".join((REPO / source).read_bytes() for source in sources)).hexdigest()
        banks[label] = (items[:limit] if limit else items, digest)
    return banks


# ----- What the model gets -------------------------------------------------------------------

def public_item(item, config):
    """The fields that the integrations accept, and the images of an item that has its own. The
    answer key stays out."""
    public = {"dashboard": item.get("dashboard"), "question_stem": item["question_stem"]}
    if item.get("images"):
        public["images"] = item["images"]
    if item.get("options"):
        public["options"] = item["options"]
        if config.get("answer_format"):
            public["instruction"] = config["answer_format"]
    return public


def item_text(public):
    """The message of the user, as the integrations write it (prepareItem in integrations/shared/item.js)."""
    parts = [public["question_stem"].strip()]
    if public.get("options"):
        parts.append("\n".join(f"({chr(65 + i)}) {option.strip()}" for i, option in enumerate(public["options"])))
    if public.get("instruction"):
        parts.append(public["instruction"].strip())
    return "\n\n".join(parts)


def card_pictures(dashboard):
    """The screenshots of all cards of a dashboard, in the order of the dashboard."""
    folder = SCREENSHOTS / dashboard / "cards"
    pictures = sorted(p.relative_to(REPO).as_posix() for p in (REPO / folder).glob("*.png"))
    if not pictures:
        raise RuntimeError(f"No screenshots in {folder}")
    return pictures


# ----- Sessions -------------------------------------------------------------------------------

def run_integration(condition, public, model, url, config):
    """One item in a fresh session of an integration, through its CLI."""
    timeout = int(config.get("timeout_seconds", 300))
    command = ["node", "cli.js", "--url", url, "--provider", model["provider"], "--model", model["model"],
               "--timeout", str(timeout * 1000)]
    done = subprocess.run(command, cwd=INTEGRATIONS[condition], input=json.dumps(public, ensure_ascii=False),
                          capture_output=True, text=True, timeout=timeout + STARTUP_SECONDS)
    if done.returncode not in (0, 2):
        raise RuntimeError((done.stderr or done.stdout).strip()[-2000:] or f"exit code {done.returncode}")
    result = json.loads(done.stdout)
    return result["status"], result.get("rawResponse"), result


def run_request(condition, public, model):
    """One item as one request: the screenshots of all cards or the item's own images (image_cards),
    or none (question_only)."""
    message = {"role": "user", "text": item_text(public)}
    if condition == "image_cards":
        message["images"] = public.get("images") or card_pictures(public["dashboard"])
    settings = {"provider": model["provider"], "model": model["model"], "effort": model.get("reasoning"),
                "temperature": model.get("temperature"), "max_output_tokens": model.get("max_output_tokens")}
    answer, reasoning, usage, _ = llm.ask([message], settings)
    status = "completed" if answer and answer.strip() else "incomplete"
    return status, answer, {"messages": [message], "settings": settings, "reasoning": reasoning, "usage": usage}


def session(task, config, run, urls):
    if stopping.is_set():
        return None
    bank, item, condition, model = task
    public = public_item(item, config)
    started = now()
    if condition in INTEGRATIONS:
        status, answer, result = run_integration(condition, public, model, urls[condition], config)
    else:
        status, answer, result = run_request(condition, public, model)
    record = {
        "bank": bank, "id": item["id"], "condition": condition,
        "model": {k: model.get(k) for k in ("name", "provider", "model", "reasoning", "temperature", "max_output_tokens")},
        "started": started, "finished": now(), "status": status, "answer": answer,
        "item": item, "result": result,
    }
    write_json(record_path(run, task), record)
    return status


def record_path(run, task):
    bank, item, condition, model = task
    return run / "records" / model["name"] / condition / f"{bank}_{item['id']}.json"


def failed_before(run, model):
    """(bank, id) of the sessions of this model that failed before they returned, from failures.jsonl."""
    path = run / "failures.jsonl"
    rows = [json.loads(line) for line in path.open(encoding="utf-8")] if path.exists() else []
    return {(row["bank"], row["id"]) for row in rows if row.get("model") == model["name"]}


def pending(run, task):
    """Whether a session still has to run: no record yet, or one that ended with an error."""
    path = record_path(run, task)
    return not path.exists() or json.loads(path.read_text(encoding="utf-8"))["status"] == "error"


# ----- Servers of the integrations ------------------------------------------------------------

def start_server(condition, models_file, model):
    """Starts the development server of an integration with the model list of the run."""
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    env = dict(os.environ, MODELS_FILE=str(models_file))
    if model["provider"] in llm.KEY_NAMES:
        env[llm.KEY_NAMES[model["provider"]]] = llm.read_key(model["provider"])
    process = subprocess.Popen(
        ["npx", "vite", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
        cwd=INTEGRATIONS[condition], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        start_new_session=True)
    servers.add(process)
    url = f"http://127.0.0.1:{port}"
    deadline = time.monotonic() + SERVER_START_SECONDS
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise SystemExit(f"The server of {condition} stopped at the start (run npm ci in {INTEGRATIONS[condition]})")
        try:
            with urllib.request.urlopen(url + "/api/models/", timeout=5) as response:
                entry = json.loads(response.read())[0]
            if not entry["available"]:
                raise SystemExit(f"The server of {condition} has no API key for {model['provider']}")
            return process, url
        except (OSError, ValueError):
            time.sleep(1)
    stop_server(process)
    raise SystemExit(f"The server of {condition} did not start within {SERVER_START_SECONDS} s")


def stop_server(process):
    servers.discard(process)
    if process.poll() is not None:
        return
    try:
        os.killpg(process.pid, signal.SIGTERM)
        process.wait(timeout=10)
    except (ProcessLookupError, PermissionError):     # macOS: the group is already ending
        pass
    except subprocess.TimeoutExpired:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass


# ----- Files ----------------------------------------------------------------------------------

def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def write_json(path, data):
    """Writes a file whole or not at all: first under another name, then renamed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    part.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(part, path)


def append_line(path, data):
    with log_lock, path.open("a", encoding="utf-8") as file:
        file.write(json.dumps(data, ensure_ascii=False) + "\n")


def file_hash(path):
    return hashlib.sha256((REPO / path).read_bytes()).hexdigest()


def git(*args):
    return subprocess.run(["git", *args], cwd=REPO, capture_output=True, text=True).stdout.strip()


# ----- Main -----------------------------------------------------------------------------------

def stop_on_signal(signum, frame):
    """Closing the terminal or a shutdown stops the script as Ctrl+C does, so the servers stop too."""
    raise KeyboardInterrupt


def main():
    signal.signal(signal.SIGTERM, stop_on_signal)
    signal.signal(signal.SIGHUP, stop_on_signal)
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("config")
    parser.add_argument("--model", help="run only the model of this name")
    parser.add_argument("--condition", choices=CONDITIONS, help="run only this condition")
    parser.add_argument("--limit", type=int, help="run only the first N items of each bank")
    args = parser.parse_args()

    config = load_config(args.config)
    run = HERE / "runs" / Path(args.config).stem
    banks = load_banks(config, args.limit)
    models = [m for m in config["models"] if not args.model or m["name"] == args.model]
    conditions = [c for c in config["conditions"] if not args.condition or c == args.condition]
    if not models or not conditions:
        raise SystemExit("No model or condition of the configuration matches")

    run.mkdir(parents=True, exist_ok=True)
    append_line(run / "starts.jsonl", {
        "time": now(), "arguments": sys.argv[1:], "config": config,
        "commit": git("rev-parse", "HEAD"), "uncommitted_changes": bool(git("status", "--porcelain")),
        "banks": {label: digest for label, (_, digest) in banks.items()},
        "snapshot_manifest": file_hash("data/snapshot/manifest.json"),
        "screenshots_index": file_hash(SCREENSHOTS / "index.json"),
    })

    # The models of a lane run one after another; up to parallel_providers lanes at once.
    lanes = {}
    for model in models:
        lanes.setdefault(model.get("lane", model["provider"]), []).append(model)
    executor = ThreadPoolExecutor(max_workers=int(config.get("parallel_providers", 1)))
    futures = [executor.submit(run_provider, group, conditions, banks, config, run) for group in lanes.values()]
    try:
        while not all(future.done() for future in futures):
            time.sleep(1)               # the main thread waits here, where Ctrl+C reaches it
    except KeyboardInterrupt:
        stopping.set()
        print("Stopping: sessions that have not started are skipped, running requests end. "
              "Run the same command to continue.", flush=True)
        for process in list(servers):
            stop_server(process)
        executor.shutdown()
        raise SystemExit(1)
    executor.shutdown()


def run_provider(models, conditions, banks, config, run):
    """The models of one provider, one after another."""
    for model in models:
        if stopping.is_set():
            return
        try:
            run_model(model, conditions, banks, config, run)
        except (SystemExit, Exception) as error:     # the other models and providers go on
            print(f"{model['name']}: stopped ({error})", flush=True)


def run_model(model, conditions, banks, config, run):
    tasks = [(bank, item, condition, model) for condition in conditions
             for bank, (items, _) in banks.items() for item in items]
    tasks = [task for task in tasks if pending(run, task)]
    failed = failed_before(run, model)
    tasks.sort(key=lambda task: (task[0], task[1]["id"]) in failed)     # sessions that failed before go last
    print(f"{model['name']}: {len(tasks)} sessions to run", flush=True)
    if not tasks:
        return
    if model["provider"] == "ollama" or any(task[2] not in INTEGRATIONS for task in tasks):
        llm.prepare({"provider": model["provider"], "model": model["model"]})
    # The servers get a model list with this model only, written into the run.
    models_file = run / "models" / f"{model['name']}.yaml"
    models_file.parent.mkdir(parents=True, exist_ok=True)
    entry = {k: model[k] for k in ("provider", "model", "reasoning", "temperature") if model.get(k) is not None}
    models_file.write_text(yaml.safe_dump({"models": [entry]}, allow_unicode=True), encoding="utf-8")
    started, urls = [], {}
    try:
        for condition in sorted({task[2] for task in tasks} & set(INTEGRATIONS)):
            process, urls[condition] = start_server(condition, models_file, model)
            started.append(process)
        run_tasks(tasks, config, run, urls)
    finally:
        for process in started:
            stop_server(process)


def workers(config, lane):
    """How many sessions of a model of this lane run at once (providers: <lane>: workers)."""
    return int((config["providers"].get(lane) or {}).get("workers", 1))


spent = {"dollars": 0.0}        # cost of the sessions of this start, from the prices of the configuration
spent_lock = threading.Lock()


def cost_note(config, run, task):
    """", $0.0012 (this start: $1.23)" for a session of a model with a price, else nothing."""
    price = (config.get("prices") or {}).get(task[3]["model"])
    if not price:
        return ""
    record = json.loads(record_path(run, task).read_text(encoding="utf-8"))
    dollars = costs.session_cost(record["result"], price)
    with spent_lock:
        spent["dollars"] += dollars
        return f", ${dollars:.4f} (this start: ${spent['dollars']:.2f})"


def run_tasks(tasks, config, run, urls):
    """The sessions of one model, up to the workers of its provider at once."""
    with ThreadPoolExecutor(max_workers=workers(config, tasks[0][3].get("lane", tasks[0][3]["provider"]))) as executor:
        futures = {executor.submit(session, task, config, run, urls): task for task in tasks}
        for done, future in enumerate(as_completed(futures), 1):
            bank, item, condition, model = futures[future]
            label = f"[{done}/{len(tasks)}] {model['name']} {condition} {bank}_{item['id']}"
            try:
                status = future.result()
            except Exception as error:      # the session is run again at the next start
                print(f"{label}: failed ({error})", flush=True)
                append_line(run / "failures.jsonl", {"time": now(), "bank": bank, "id": item["id"],
                                                     "condition": condition, "model": model["name"],
                                                     "error": str(error)})
                continue
            if status is not None:          # None: skipped after a stop
                print(f"{label}: {status}{cost_note(config, run, futures[future])}", flush=True)


if __name__ == "__main__":
    main()
