"""Offline tests for real SQLite changes, restricted tool scope and citation mapping."""
import json
from fastapi.testclient import TestClient
import ai
import store as s
from main import app


def test_consult(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "DB", tmp_path / "ai.sqlite3")
    monkeypatch.setenv("DEVICE_SEED", "1")
    monkeypatch.delenv("ASTRAFLOW_API_KEY", raising=False)
    monkeypatch.delenv("FEISHU_WEBHOOK", raising=False)
    with TestClient(app) as client:
        def ask(payload=None, origin="http://testserver", status=200):
            response = client.post("/api/ai/consult", headers={"origin": origin},
                                   json={"device_id": 1, "question": "本机最近四周能耗正常吗？", **(payload or {})})
            assert response.status_code == status
            if status == 200:
                assert "excluded" not in response.text
                return [json.loads(line) for line in response.text.splitlines()]
        ask(origin="https://example.org", status=403)
        ask({"device_id": -1}, status=400)
        ask({"question": " "}, status=400)
        ask({"alert_id": 999999}, status=400)
        ask({"mode": "bad"}, status=400)
        _, rows, fallback = ask()
        assert fallback["reason"] == "disabled"
        assert rows["facts"]["queried"] == ["周能耗"]
        assert len(rows["facts"]["rows"]) == 4
        assert "operator" not in str(rows)
        assert set(client.get("/api/ai/status").json()) == {"model", "enabled"}
        assert ask({"question": "巡检记录"})[1]["facts"]["queried"] == ["巡检"]
        assert ask({"question": "2000-01-01的日耗电量"})[1]["facts"]["rows"] == []
        monkeypatch.setenv("ASTRAFLOW_API_KEY", "excluded")

        class Response:
            def open(self, request):
                assert request.full_url == "https://api.modelverse.cn/v1/chat/completions"
                assert b"excluded" not in request.data
                body = json.loads(request.data)
                assert "max_tokens" not in body
                self.planning = "tools" in body
                return self

            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def read(self):
                message = {"reasoning_content": "excluded", "content": "<think>excluded</think>请核对记录 [1][99]。"}
                if self.planning:
                    args = {"sources": ["power"], "device_id": 2}
                    message = {"tool_calls": [{"function": {"name": "query_device_records", "arguments": json.dumps(args)}}]}
                return json.dumps({"choices": [{"message": message}]}).encode()

        monkeypatch.setattr(ai.urllib.request, "build_opener", lambda *a: Response())
        trace = ask({"question": "查最近的读数"})
        assert [r["stage"] for r in trace] == ["plan", "query", "records", "model", "done"]
        assert trace[-1]["answer"] == "请核对记录 [1]。"
        assert trace[-1]["facts"]["matched"] == 7
        assert len(trace[-1]["facts"]["rows"]) == 1
        assert trace[-1]["facts"]["method"] == "model"
        with s.session(True) as db:
            s.record_power(db, s.today(), {1: 17.63}, "excluded", s.now(), [])
        new = ask({"question": "日耗电量"})[-1]["facts"]["rows"][0]
        assert "17.63 kWh" in new["detail"]
        assert trace[-1]["facts"]["rows"][0] != new
        for _ in range(55):
            assert ask({"mode": "quick", "question": "当前运行状态"})[-1]["answer"]
        with s.session() as db:
            assert not db.execute("SELECT * FROM sqlite_master WHERE name='ai_calls'").fetchone()

        def fail(*args):
            raise RuntimeError("excluded")
        monkeypatch.setattr(ai, "complete", fail)
        assert ask()[-1]["reason"] == "provider"


def test_scope():
    assert ai.query_plan({"question": "查工单"}, {"sources": ["history"]})["sources"] == ["repairs"]
    assert ai.query_plan({"question": "昨天的日耗电"})["start"]
    assert ai.query_plan({"question": "最近四周能耗"})["limit"] == 4
