"""Offline checks for file uploads and model requests."""

import json
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx2
from anthropic import Anthropic
from openai import OpenAI

import llm


class OpenAIRequests(unittest.TestCase):
    settings = {"provider": "openai", "model": "gpt-6.3-astra", "effort": "high"}

    def setUp(self):
        folder = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.dict(llm.FILE_CACHES, openai=folder / "cache.sqlite3"))
        self.dataset = folder / "dataset.csv"
        self.dataset.write_bytes(b"data")
        self.file = {"name": "chart_1.csv", "path": self.dataset}
        self.messages = [{"role": "user", "text": "Read the CSV", "files": [self.file]}]
        self.uploads = []
        self.output = []
        client = OpenAI(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(self.respond)))
        self.addCleanup(client.close)
        self.enterContext(patch.dict(llm._clients, openai=client))

    def respond(self, request):
        if request.url.path.endswith("/files"):
            self.uploads.append(request.content)
            return httpx2.Response(200, json={"id": f"file-{len(self.uploads)}"})
        self.request = json.loads(request.content)
        if getattr(self, "deleted", None) in self.request.get("tools", [{}])[0].get("container", {}).get("file_ids", []):
            return httpx2.Response(404, json={"error": {"message": f"File {self.deleted} not found"}})
        message = {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "OK"}]}
        return httpx2.Response(200, json={"output": self.output + [message], "usage": {
            "input_tokens": 10, "output_tokens": 5, "output_tokens_details": {"reasoning_tokens": 2}}})

    def test_files(self):
        llm.prepare(self.settings, files=True)
        files = [{"name": f"chart_{n}.csv", "path": f"{n}.csv"} for n in (1, 2)]
        messages = [{"role": "user", "text": "Read both charts", "files": files, "images": ["chart.png"]}]
        self.output = [{"type": "code_interpreter_call", "id": "ci_1", "container_id": "cntr_1",
                        "status": "completed", "code": "print(42)", "outputs": [{"type": "logs", "logs": "42"}]}]
        with patch("llm.REPO") as repo:
            (repo / "file").read_bytes.return_value = b"data"
            answer, _, used, code = llm.ask(messages, self.settings)
        self.assertEqual(len(self.uploads), 2)
        for file, upload in zip(files, self.uploads):
            self.assertIn(file["name"].encode(), upload)
            self.assertIn(b"user_data", upload)
            self.assertIn(b"3600", upload)
        self.assertEqual(self.request["tools"], [{"type": "code_interpreter",
                          "container": {"type": "auto", "file_ids": ["file-1", "file-2"]}}])
        self.assertEqual(self.request["include"], ["code_interpreter_call.outputs"])
        self.assertEqual(self.request["input"][0]["content"][1]["type"], "input_image")
        self.assertEqual(self.request["reasoning"], {"effort": "high"})
        self.assertEqual((answer, used["reasoning_tokens"]), ("OK", 2))
        self.assertEqual(code, [{"tool": "code_interpreter", "input": {"code": "print(42)"},
                                 "result": {"status": "completed", "outputs": self.output[0]["outputs"]}}])

    def test_reuse_and_expiry(self):
        with ThreadPoolExecutor(4) as workers:
            list(workers.map(lambda _: llm.ask(self.messages, self.settings), range(8)))
        self.assertEqual(len(self.uploads), 1)
        with patch("llm.time.time", return_value=llm.time.time() + 3550):
            llm.ask(self.messages, self.settings)
        self.assertEqual(len(self.uploads), 2)

    def test_content_name_and_project(self):
        llm.ask(self.messages, self.settings)
        self.dataset.write_bytes(b"changed")
        llm.ask(self.messages, self.settings)
        self.file["name"] = "chart_2.csv"
        llm.ask(self.messages, self.settings)
        llm._clients["openai"].project = "other"
        llm.ask(self.messages, self.settings)
        self.assertEqual(len(self.uploads), 4)

    def test_deleted_file(self):
        self.messages[0]["files"].append(dict(self.file, name="chart_2.csv"))
        llm.ask(self.messages, self.settings)
        self.deleted = "file-1"
        llm.ask(self.messages, self.settings)
        self.assertEqual(self.request["tools"][0]["container"]["file_ids"], ["file-3", "file-2"])

    def test_inline(self):
        self.assertIsNone(llm.ask([{"role": "user", "text": "Hello"}], self.settings)[3])
        self.assertFalse(self.uploads)
        self.assertNotIn("tools", self.request)
        self.assertNotIn("include", self.request)


class AnthropicRequests(unittest.TestCase):
    settings = {"provider": "anthropic", "model": "claude-sonnet-5-5"}

    def setUp(self):
        folder = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.dict(llm.FILE_CACHES, anthropic=folder / "cache.sqlite3"))
        dataset = folder / "data.csv"
        dataset.write_bytes(b"data")
        self.files = [{"name": "chart_1.csv", "path": dataset}]
        self.messages = [{"role": "user", "text": "Read the CSV", "files": self.files}]
        self.uploads = []
        self.requests = []
        self.expires = datetime.now(timezone.utc).timestamp() + 3600
        self.deleted = None
        self.pause = False
        client = Anthropic(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(self.respond)))
        self.addCleanup(client.close)
        self.enterContext(patch.dict(llm._clients, anthropic=client))

    def respond(self, request):
        if request.url.path.endswith("/files"):
            self.uploads.append(request.content)
            expiry = datetime.fromtimestamp(self.expires, timezone.utc).isoformat()
            return httpx2.Response(200, json={"id": f"file_{len(self.uploads)}", "expires_at": expiry})
        body = json.loads(request.content)
        self.requests.append(body)
        if self.deleted and self.deleted in request.content.decode():
            return httpx2.Response(404, json={"error": {"type": "not_found_error",
                                                       "message": f"File not found: {self.deleted}"}})
        reason = "pause_turn" if self.pause else "end_turn"
        self.pause = False
        events = [
            {"type": "message_start", "message": {"type": "message", "id": "msg_1", "role": "assistant",
             "model": body["model"], "content": [], "usage": {"input_tokens": 2, "output_tokens": 1}}},
            {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": "OK"}},
            {"type": "content_block_stop", "index": 0},
            {"type": "message_delta", "delta": {"stop_reason": reason, "stop_sequence": None},
             "usage": {"output_tokens": 2}},
            {"type": "message_stop"},
        ]
        data = "".join(f"event: {event['type']}\ndata: {json.dumps(event)}\n\n" for event in events)
        return httpx2.Response(200, headers={"content-type": "text/event-stream"}, text=data)

    def test_concurrent_reuse_and_provider_expiry(self):
        self.expires -= 1800
        with ThreadPoolExecutor(4) as workers:
            list(workers.map(lambda _: llm.ask(self.messages, self.settings), range(8)))
        self.assertEqual(len(self.uploads), 1)
        self.assertIn(b"chart_1.csv", self.uploads[0])
        self.assertIn(b"expires_in_seconds", self.uploads[0])
        self.assertIn(b"3600", self.uploads[0])
        with patch("llm.time.time", return_value=self.expires - 60):
            llm.ask(self.messages, self.settings)
        self.assertEqual(len(self.uploads), 2)

    def test_deleted_file_and_pause(self):
        self.files.append(dict(self.files[0], name="chart_2.csv"))
        llm.ask(self.messages, self.settings)
        self.deleted = "file_1"
        self.pause = True
        answer, _, used, _ = llm.ask(self.messages, self.settings)
        self.assertEqual(answer, "OK\n\nOK")
        self.assertEqual(used["input_tokens"], 4)
        self.assertEqual(len(self.uploads), 3)
        self.assertEqual(len(self.requests), 4)
        for request in self.requests[-2:]:
            blocks = request["messages"][0]["content"]
            self.assertEqual([b["file_id"] for b in blocks if b["type"] == "container_upload"],
                             ["file_3", "file_2"])
        self.assertEqual(self.requests[-1]["messages"][-1]["role"], "assistant")

    def test_uploads_follow_scripted_assistant_reply(self):
        self.files.append(dict(self.files[0], name="chart_2.csv"))
        self.messages.extend([{"role": "assistant", "text": "Ready."},
                              {"role": "user", "text": "Check the item."}])
        llm.ask(self.messages, self.settings)
        messages = self.requests[0]["messages"]
        self.assertEqual(messages[0]["content"], "Read the CSV")
        self.assertEqual(messages[-1]["content"], [
            {"type": "text", "text": "Check the item."},
            {"type": "container_upload", "file_id": "file_1"},
            {"type": "container_upload", "file_id": "file_2"},
        ])
