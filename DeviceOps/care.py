"""Append-only care records and related work orders. Called in the business transaction."""
import json
from datetime import date,timedelta
import store as s

def initialize(db):
    db.execute("""CREATE TABLE IF NOT EXISTS care(
      id INTEGER PRIMARY KEY,event TEXT NOT NULL,device_id INTEGER REFERENCES devices(id),
      group_id INTEGER REFERENCES groups_(id),detail TEXT NOT NULL,payload TEXT NOT NULL,
      operator TEXT NOT NULL,time TEXT NOT NULL)""")
    for table,fields in {"alerts":{"review_status":"TEXT","reviewer":"TEXT","review_note":"TEXT","reviewed_at":"TEXT"},
                         "week_rules":{"transition_months":"TEXT","transition_min":"REAL","transition_max":"REAL"},
                         "repairs":{"due":"TEXT"}}.items():
        existing={r[1] for r in db.execute("PRAGMA table_info("+table+")")}
        for key,kind in fields.items():
            if key not in existing:
                db.execute(f"ALTER TABLE {table} ADD COLUMN {key} {kind}")

def seed_experiences(db):
    """Fill missing demo topics without replacing a technician's own notes."""
    if not db.execute("SELECT 1 FROM alerts WHERE delivery='演示数据' LIMIT 1").fetchone():
        return
    topics={tuple(r) for r in db.execute("""SELECT json_extract(payload,'$.type'),
            json_extract(payload,'$.direction'),json_extract(payload,'$.feature')
            FROM care WHERE event='自有经验'""")}
    items=json.loads((s.ROOT/"frontend"/"src"/"experiences.json").read_text(encoding="utf8"))
    for item in items:
        key=(item["type"],item["direction"],item["feature"])
        if key in topics:
            continue
        s.care_log(db,"自有经验",None,item["type"]+" · "+item["feature"],
                   {**item,"source":"自有经验"},"演示补录",s.now())
        topics.add(key)

def decode(data):
    for r in data.get("care",[]):
        r["payload"]=json.loads(r["payload"])
    for r in data.get("week_rules",[]):
        r["transition_months"]=json.loads(r.get("transition_months") or "[]")
    return data

def ledger(db,devices):
    import weekly
    day=weekly.monday(date.fromisoformat(s.today())).isoformat()
    for d in devices:
        did=d["id"]
        latest=db.execute("SELECT * FROM care WHERE device_id=? AND event='运行状态' ORDER BY id DESC LIMIT 1",(did,)).fetchone()
        rec=dict(latest) if latest else {}
        pending=db.execute("SELECT 1 FROM repairs WHERE device_id=? AND status!='已完成'",(did,)).fetchone()
        state="报废/封存" if d["retired"] else "维修中" if pending else "故障停用" if d["fault"] else json.loads(rec.get("payload","{}")).get("state","运行")
        result=db.execute("SELECT * FROM care WHERE device_id=? AND event='健康评估' ORDER BY id DESC LIMIT 1",(did,)).fetchone() if state=="运行" else None
        payload=json.loads(result["payload"]) if result else {}
        rules=s.rows(db,"SELECT * FROM week_rules WHERE device_id=? AND day<=? ORDER BY id DESC LIMIT 1",did,day)
        decode({"week_rules":rules})
        d.update(operating_state=state,state_time=rec.get("time",d["created"]),state_operator=rec.get("operator"),
                 health_score=payload.get("score"),health_grade=payload.get("grade"),assessed_at=result["time"] if result else None,
                 week_rule=rules[0] if rules else None)

def submit(db,x,t):
    op,event,p,did=x.operator,x.event,x.payload,x.device_id
    if len(json.dumps(p,ensure_ascii=False))>8500:
        raise ValueError("内容过长")
    def save(kind,detail,data):
        return s.care_log(db,kind,did,detail,data,op,t)
    if event=="自有经验":
        x.admin()
        if did or not all(isinstance(p.get(k),str) and p[k].strip() for k in ("type","feature","advice","direction")):
            raise ValueError("请填写类型、特征和建议")
        return save(event,x.detail,{**p,"source":"自有经验"})
    d=s.get(db,"devices",did)
    pending=db.execute("SELECT 1 FROM repairs WHERE device_id=? AND status!='已完成'",(did,)).fetchone()
    if event=="运行状态":
        state=p.get("state")
        if state not in ("运行","备用","停机","维修中","故障停用","报废/封存") or not str(p.get("reason","")).strip():
            raise ValueError("请填写状态及依据")
        if pending:
            raise ValueError("请先复核未闭环维修工单")
        if d["retired"] or state=="报废/封存":
            x.admin()
            if p.get("approved") is not True or not str(p.get("approval","")).strip():
                raise ValueError("请登记审批结果")
        s.change(db,"devices",did,retired=int(state=="报废/封存"),fault=int(state=="故障停用"))
        if state=="维修中":
            rid=s.add(db,"repairs",device_id=did,group_id=d["group_id"],note=p["reason"],status="待复核",operator=op,time=t)
            s.log(db,"repairs",rid,"登记维修",p["reason"],op,t)
        return save(event,x.detail,p)
    if event=="健康评估":
        latest=db.execute("SELECT payload FROM care WHERE event='运行状态' AND device_id=? ORDER BY id DESC LIMIT 1",(did,)).fetchone()
        if d["retired"] or d["fault"] or pending or (latest and json.loads(latest[0])["state"]!="运行"):
            raise ValueError("仅运行设备可评分")
        if not isinstance(p.get("score"),(int,float)) or not 0<=p["score"]<=100 or p.get("grade") not in ("健康","关注","预警","高危") or len(p.get("dimensions",[]))!=5:
            raise ValueError("无效评分")
        if not isinstance(p.get("values"),list) or len(p["values"])!=28 or not all(isinstance(n,(int,float)) and n>=0 for n in p["values"]):
            raise ValueError("请检查评分输入")
        if not all(isinstance(p.get(k),str) for k in ["template","red","memo","action"]):
            raise ValueError("请填写评分信息")
        key=save(event,x.detail,p)
        if p["grade"]=="预警":
            due=(date.fromisoformat(t[:10])+timedelta(days=7)).isoformat()
            msg=f"健康预警 · {p['score']} 分，请于 {due} 前完成检修及试运行"
            rid=s.add(db,"repairs",device_id=did,group_id=d["group_id"],note=msg,status="待检修",operator=op,time=t,due=due)
            s.log(db,"repairs",rid,"自动生成检修工单",msg,op,t)
            save("运行状态","维修中 · 健康预警工单",{"state":"维修中","reason":msg})
            save("健康联动",msg,dict(assessment_id=key,repair_id=rid,due=due))
        elif p["grade"]=="高危":
            for recipient in ("责任人","主管"):
                save("站内通知",recipient+" · "+x.detail,dict(assessment_id=key,recipient=recipient,channel="站内模拟"))
            if not db.execute("""SELECT 1 FROM care a WHERE device_id=? AND event='大修报废评估'
               AND NOT EXISTS(SELECT 1 FROM care b WHERE b.event='评估结论' AND json_extract(b.payload,'$.task_id')=a.id)""",(did,)).fetchone():
                save("大修报废评估","待专业人员评估停用、大修或报废",dict(assessment_id=key))
        return key
    if event=="评估结论":
        task=s.get(db,"care",p.get("task_id"))
        if task["event"]!="大修报废评估" or task["device_id"]!=did or db.execute("SELECT 1 FROM care WHERE event='评估结论' AND json_extract(payload,'$.task_id')=?",(task["id"],)).fetchone():
            raise ValueError("请刷新评估任务")
    if event in ("问诊归档","引用建议","评估结论"):
        return save(event,x.detail,p)
    raise ValueError("未知档案类型")
