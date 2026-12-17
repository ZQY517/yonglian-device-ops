"""Offline integration tests for the public demo. No live model calls."""
from concurrent.futures import ThreadPoolExecutor
import json
import time

from fastapi.testclient import TestClient
import ai
import store as s
from main import app


def test_consult(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "DB", tmp_path / "ai.sqlite3")
    monkeypatch.setenv("DEVICE_SEED", "1")
    monkeypatch.delenv("ASTRAFLOW_API_KEY", raising=False)
    monkeypatch.setenv("AI_MINUTE_LIMIT", "2")
    monkeypatch.setenv("AI_DAILY_LIMIT", "3")
    monkeypatch.delenv("FEISHU_WEBHOOK", raising=False)
    with TestClient(app) as client:
        def ask(payload=None, origin="http://testserver", status=200):
            response = client.post("/api/ai/consult", headers={"origin": origin},
                                   json={"device_id": 1, "question": "本机能耗正常吗？", **(payload or {})})
            assert response.status_code == status
            if status == 200:
                assert "excluded" not in response.text
                return [json.loads(line) for line in response.text.splitlines()]
        ask(origin="https://example.org", status=403)
        ask({"device_id": -1}, status=400)
        ask({"question": "x" * 381}, status=400)
        ask({"alert_id": 999999}, status=400)
        rows, fallback = ask()
        assert fallback["reason"] == "disabled"
        assert "同类日对比" in str(rows)
        assert "operator" not in str(rows)
        monkeypatch.setenv("ASTRAFLOW_API_KEY", "excluded")

        class Response:
            def open(self, request, timeout):
                assert request.full_url == "https://api.modelverse.cn/v1/chat/completions"
                assert b"excluded" not in request.data
                assert timeout == 30
                return self

            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def read(self, size):
                return json.dumps({"choices": [{"message": {"reasoning_content": "excluded",
                                  "content": "<think>excluded</think>请核对记录 [1]。"}}]}).encode()

        monkeypatch.setattr(ai.urllib.request, "build_opener", lambda *a: Response())
        trace = ask()
        assert [r["stage"] for r in trace] == ["records", "model", "done"]
        assert trace[-1]["answer"] == "请核对记录 [1]。"

        def fail(*args):
            raise RuntimeError("excluded")
        monkeypatch.setattr(ai, "complete", fail)
        assert ask()[-1]["reason"] == "provider"
        assert ask()[-1]["reason"] == "minute"
        assert client.get("/api/ai/status").json()["used"] == 2
        assert "ai_calls" not in client.get("/api/export").text


def test_parallel_budget(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "DB", tmp_path / "tickets.sqlite3")
    monkeypatch.setenv("AI_DAILY_LIMIT", "7")
    monkeypatch.setenv("AI_MINUTE_LIMIT", "3")
    with s.session(True) as db:
        db.execute(ai.SCHEMA)

    def ticket(visitor):
        time.sleep(0.001)
        return ai.reserve(str(visitor), "2026-12-17T23:59:59+08:00")[0]
    with ThreadPoolExecutor(max_workers=12) as pool:
        assert list(pool.map(ticket, [0]*9)).count("minute") == 6
        assert list(pool.map(ticket, range(1, 31))).count("") == 4
    assert ai.reserve("visitor", "2026-12-18T00:00:00+08:00")[1]["used"] == 1
