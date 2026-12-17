from fastapi.testclient import TestClient
import ai
import inspection_demo
import store as s
from main import app, initialize


def test_inspection_coverage_and_upgrade(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "DB", tmp_path / "demo.sqlite3")
    monkeypatch.setenv("DEVICE_SEED", "1")
    monkeypatch.delenv("FEISHU_WEBHOOK", raising=False)
    with TestClient(app) as client:
        def get():
            return client.get("/api/state").json()
        before = get()
        with s.session(True) as db:
            inspection_demo.backfill(db)
        initialize()
        data = get()
        for k in ("devices", "inspections", "alerts", "repairs"):
            assert data[k] == before[k]
        samples = [a for a in data["alerts"] if a["source"] == "演示补录" and not a.get("fault_type") and a["kind"]=="巡检告警"]
        assert len(samples) == 48
        with s.session() as db:
            for a in samples:
                did = a["device_id"]
                d = s.get(db, "devices", did)
                checks = s.rows(db, "SELECT * FROM inspections WHERE device_id=? AND source=? AND id IN (SELECT id FROM inspections WHERE device_id=? AND source=? ORDER BY id LIMIT 5) ORDER BY time",
                                did, "演示补录",did,"演示补录")
                assert len(checks) == 5 and checks[0]["time"] >= d["created"]
                if d["retired"]:
                    retired = db.execute("SELECT time FROM events WHERE action='设备退役' AND device_id=?", (did,)).fetchone()[0]
                    assert checks[-1]["time"] < retired
                assert checks[1]["id"] == a["inspection_id"] and checks[1]["result"] == "异常"
                assert checks[2]["id"] == a["recheck_id"] and checks[2]["result"] == "正常"
                assert checks[1]["value"] == a["value"] > a["threshold"] >= a["verified_value"] == checks[2]["value"]
                assert a["handler"] != a["operator"] and a["status"] == "已处理" and not a["is_above"]
                if d["retired"]:
                    continue
                plan = ai.query_plan({"question": "本机最近十四条巡检和告警信息"})
                plan["limit"]=14
                facts = ai.facts_for(db, did, None, plan)
                assert all(r["detail"].startswith("本机") for r in facts["rows"])
                assert any(a["cause"] in r["detail"] for r in facts["rows"])
                assert any(checks[1]["note"] in r["detail"] for r in facts["rows"])
        history = client.get("/api/history", params={"device_id": 1, "kind": "巡检告警"}).json()
        assert history["total"] == 8
        assert history["items"][0]["snapshot"]["verified_value"] is not None
        assert sum(row["snapshot"]["status"]=="待处理" for row in history["items"])==4
        out = client.get("/api/export?table=alerts&fmt=csv").text
        assert "inspection_id" in out and "演示补录" in out
