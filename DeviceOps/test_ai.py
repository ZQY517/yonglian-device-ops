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
        assert client.get("/api/ai/status").json()["model"] == "qwen3.7-flash"
        assert ask({"question": "巡检记录"})[1]["facts"]["queried"] == ["巡检"]
        assert ask({"question": "2000-01-01的日耗电量"})[1]["facts"]["rows"] == []
        monkeypatch.setenv("ASTRAFLOW_API_KEY", "excluded")

        class Response:
            def open(self, request):
                assert request.full_url == "https://api.modelverse.cn/v1/chat/completions"
                assert b"excluded" not in request.data
                body = json.loads(request.data)
                assert body["model"] == ai.MODEL
                assert body["thinking"] == {"type": "disabled"}
                assert "max_tokens" not in body
                self.planning = "tools" in body
                if not self.planning:
                    assert "response_format" not in body
                    prompt = body["messages"][0]["content"]
                    context = json.loads(body["messages"][1]["content"])
                    assert "未查到" not in context
                    assert context["设备记录"] and "演示" not in str(context["设备记录"])
                    assert all(tag not in prompt for tag in ("严格分四行", "【结论】", "【待核实】"))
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


def test_alert_trigger_and_weekly_revision(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "DB", tmp_path / "alert.sqlite3")
    monkeypatch.setenv("DEVICE_SEED", "1")
    monkeypatch.delenv("FEISHU_WEBHOOK", raising=False)
    with TestClient(app), s.session(True) as db:
        a = s.rows(db, "SELECT * FROM alerts WHERE kind='周能耗预警' AND device_id=1")[0]
        day = a["day"]
        initial = s.rows(db, "SELECT * FROM weekly WHERE device_id=1 AND day=? AND time=?", day, a["time"])[0]
        s.change(db, "alerts", a["id"], value=145, threshold=170, lower=170, upper=230,
                 season="冬季", status="待处理", review_status=None, handled_at=None)
        s.change(db, "weekly", initial["id"], value=77)
        later = {**initial, "value":145, "time":a["time"][:10]+"T18:01:27+08:00"}
        later.pop("id")
        s.add(db, "weekly", **later)
        def query(q):
            return ai.facts_for(db, 1, a["id"], ai.query_plan({"question":q}))["rows"]
        records = query("这条周能耗预警的触发时间？")
        details = records[0]["detail"]
        assert "首次触发时间 " + a["time"][:19].replace("T"," ") in details
        assert "统计周起始日 " + day in details and "冬季基准范围 170–230 kWh" in details
        assert "待复核" in details and "首次触发读数 77 kWh" in details and "18:01:27，修正后读数 145 kWh" in details
        assert any("最新记录时间" in r["detail"] and "18:01:27" in r["detail"] for r in records)
        assert query("告警是 2000-01-01 09:30 触发的吗？")[0]["detail"] == details


def test_partial_assessment(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "DB", tmp_path / "assessment.sqlite3")
    monkeypatch.setenv("DEVICE_SEED", "1")
    monkeypatch.delenv("FEISHU_WEBHOOK", raising=False)
    with TestClient(app), s.session(True) as db:
        assessment = dict(score=82, grade="关注", values=[None, None, 320, None, None, None, None, "", 0])
        s.add(db, "care", event="健康评估", device_id=1, group_id=1, detail="关注", operator="张工",
              payload=json.dumps(assessment), time=s.now())
        facts = ai.facts_for(db, 1, None, ai.query_plan({"question": "健康评估"}))
        assert facts["rows"][0]["detail"].endswith("82 分 · 关注 · 累计 320 h · 振动 0 mm/s")


def test_freeform_answer(monkeypatch):
    text = "本机正在维修中 [1]。\n\n需要我再查一下相关工单吗？"
    monkeypatch.setattr(ai, "generate", lambda *args: {"answer": text})
    facts = dict(device="排污泵", time=s.now(), start="", end="", missing=[], counts=[],
                 rows=[dict(label="运行状态", detail="本机维修中")])
    response = ai.complete(facts, dict(question="本机运行状态如何？"))
    assert response["answer"] == text
    assert response["facts"]["rows"] == facts["rows"]
    assert "report" not in response


def test_only_available_records(monkeypatch):
    facts = dict(device="排污泵", time=s.now(), start="", end="", missing=["耗损", "维修工单"], counts=[],
                 rows=[dict(label="日耗电量", detail="37.34 kWh")])
    data = dict(question="这台设备的用电量、耗损和维修工单如何？")
    answer = "日耗电量 37.34 kWh [1]。"
    replies = iter([answer + "本次查询结果中未包含耗损率、健康分和维修工单数据，无法给出这三项。", answer])

    def provider(system, context, thinking):
        assert context["记录分类"] == ["日耗电量"]
        return {"answer": next(replies)}

    monkeypatch.setattr(ai, "generate", provider)
    result = ai.complete(facts, data)
    assert result["answer"] == answer and result["facts"]["rows"] == facts["rows"]
    def summary(system, ctx, thinking):
        assert "工单" not in ctx["本轮提问"] and "同组" not in ctx["本轮提问"]
        return {"answer": answer}
    monkeypatch.setattr(ai, "generate", summary)
    assert ai.complete(facts, dict(question="汇总当日用电和工单"))["answer"] == answer
    for gap in ("暂无相关记录。", "维修工单不在本次可答范围内。", "耗损率、健康分、维修工单在本轮记录范围内没有对应条目可汇总。"):
        monkeypatch.setattr(ai, "generate", lambda *args: {"answer": gap})
        assert ai.complete(facts, data) == {"reason": "recordsOnly"}
    warning = "没有气体检测记录，严禁下坑。"
    monkeypatch.setattr(ai, "generate", lambda *args: {"answer": warning})
    assert ai.complete(facts, data)["answer"] == warning
    assert not ai.lists_gaps({"answer": "当周用电超出冬季基准范围 [1]。"})


def test_followup_questions(monkeypatch):
    facts = dict(device="变压器", time=s.now(), start="", end="", counts=[],
                 rows=[dict(label="日耗电量", detail="40 kWh"), dict(label="运行状态", detail="运行")])
    answer = "本机日耗电量 40 kWh [1]。"

    def reply(system, context, thinking):
        assert "<next>" in system
        return {"answer": answer + "\n<next>与同类中位数相差多少？|错误引用[2]？|用电趋势如何？</next>"}

    monkeypatch.setattr(ai, "generate", reply)
    result = ai.complete(facts, dict(question="这台设备的日耗电量是多少？"))
    assert result["answer"] == answer
    assert result["suggestions"] == ["与同类中位数相差多少？", "用电趋势如何？"]
    assert result["facts"]["rows"] == facts["rows"][:1]
    assert ai.split_suggestions(answer + "\n<next>不完整")["answer"] == answer


def test_scope():
    assert ai.query_plan({"question": "查工单"}, {"sources": ["history"]})["sources"] == ["repairs"]
    assert ai.query_plan({"question": "昨天的日耗电"})["start"]
    assert ai.query_plan({"question": "最近四周能耗"})["limit"] == 4


def test_generated_report(monkeypatch):
    device = "排污泵 · 设备 #1"
    result = dict(finding="判断 [2]", causes=[
        dict(name="候选一", confidence=0.16, features="伴随特征", action="处置一"),
        dict(name="候选二", confidence=0.64, features="核对现场 [1]", action="处置二")],
        safe="禁止空载点动。断电挂牌上锁验电，有限空间审批、通风、检测氧气、硫化氢、甲烷，落实监护。",
        checks=dict(second="核对", third="检查", first="回看", fourth="配套件"), close="试运行后工单复核，回写健康档案")
    data = dict(question="暂无记录", observations=["排污泵异响", "哐当", "暂无记录"])
    facts = dict(device=device, time=s.now(), start="", end="", missing=[], counts=[],
                 rows=[dict(label="巡检", detail="记录一"), dict(label="工单", detail="记录二")])

    def respond(system, context, thinking):
        assert thinking == "disabled"
        assert system == ai.REPORT and context["现场描述"] == data["observations"]
        return {"answer": json.dumps(result)}

    monkeypatch.setattr(ai, "generate", respond)
    response = ai.complete(facts, data)
    assert response["answer"] == "判断 [1]"
    assert response["report"]["checks"] == ["回看", "核对", "检查", "配套件"]
    assert response["report"]["causes"][0]["action"] == "处置二"
    assert response["report"]["causes"][0]["features"] == "核对现场 [2]"
    assert response["facts"]["rows"][0]["label"] == "工单"
    original = result.copy()
    for issue, patch in [
        ("dryRun", dict(causes=[dict(c, action="更换后空载点动") for c in result["causes"]])),
        ("safety", dict(safe="跳过")), ("confined", dict(safe=result["safe"].replace("甲烷", ""))),
        ("closure", dict(close="完成")), ("steps", dict(checks=["查参数", "查配件"])),
        ("confidence", dict(causes=[dict(c, confidence=1.1) for c in result["causes"]]))
    ]:
        result.update(original, **patch)
        assert ai.complete(facts, data) == dict(reason="report", issue=issue)
    result.update(original)
    result["safe"] = result["safe"].replace("硫化氢、甲烷", "H₂S、CH₄")
    result["causes"][0]["confidence"] = None
    result["causes"][1]["confidence"] = "0.73"
    assert [c["confidence"] for c in ai.complete(facts, data)["report"]["causes"]] == [0.73, None]
