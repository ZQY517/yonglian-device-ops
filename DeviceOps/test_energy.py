from datetime import date, timedelta
from fastapi.testclient import TestClient

import ai
import care
import energy_demo
import store as s
import weekly
from main import app


def test_device_energy_archive_and_week_boundaries(tmp_path,monkeypatch):
    monkeypatch.setattr(s,"DB",tmp_path/"archive.db")
    monkeypatch.setenv("DEVICE_SEED","1")
    monkeypatch.delenv("FEISHU_WEBHOOK",raising=False)
    with TestClient(app) as client:
        with s.session(True) as db:
            energy_demo.backfill(db)
            care.seed_experiences(db)
            assert db.total_changes==0
            faults=s.rows(db,"SELECT * FROM alerts WHERE fault_type IS NOT NULL")
            assert len(faults)==144 and len({r["fault_type"] for r in faults})==20
            for did in range(1,49):
                cases=[a for a in faults if a["device_id"]==did]
                assert len({a["fault_type"] for a in cases})==3
                for a in cases:
                    assert a["value"]>a["threshold"]>=a["verified_value"] and a["status"]==s.DONE
                    for field,reading in (("inspection_id","value"),("recheck_id","verified_value")):
                        row=s.get(db,"inspections",a[field])
                        assert row["device_id"]==did and row["value"]==a[reading]
                facts=ai.facts_for(db,did,cases[0]["id"],ai.query_plan({"question":"这条告警怎么处理？"}))
                assert cases[0]["fault_type"] in facts["rows"][0]["detail"]
                assert db.execute("SELECT count(*) FROM weekly WHERE device_id=?",(did,)).fetchone()[0]>=47
            for did in [40,41]:
                retirement=db.execute("SELECT day FROM events WHERE device_id=? AND action='设备退役'",(did,)).fetchone()[0]
                assert db.execute("SELECT MAX(day) FROM power WHERE device_id=?",(did,)).fetchone()[0]<retirement
        day=weekly.monday(date.fromisoformat(s.today()))-timedelta(weeks=2)
        for path,params in [("weekly",dict(device_id=1,value=195)),("power",dict(values={"1":0}))]:
            def submit(offset):
                return client.post("/api/"+path,json=dict(**params,operator="测试",week_start=str(day),day=str(day+timedelta(days=offset))))
            assert submit(-1).status_code==submit(7).status_code==400
            assert submit(0).status_code==submit(6).status_code==200
        data=client.get("/api/state").json()
        topics={(r["payload"]["type"],r["payload"]["direction"]) for r in data["care"] if r["event"]=="自有经验"}
        assert all((t["name"],d) in topics for t in data["types"] for d in ("偏高","偏低"))
        assert data["daily"]["1"][str(day)]==0
        assert data["daily"]["1"][str(day+timedelta(days=6))]==0
        assert "fault_type" in client.get("/api/export?table=alerts&fmt=csv").text
