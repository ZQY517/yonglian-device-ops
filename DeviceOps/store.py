"""SQLite storage, audit events and business rules. All dates are in China Standard Time."""
import os
import sqlite3
import json
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from fractions import Fraction
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent
DB = Path(os.environ.get("DEVICE_DB", ROOT / "data" / "devices.sqlite3"))
CST = timezone(timedelta(hours=8))
WEAR, UNIT, GROUP = "耗损告警", "设备功耗", "分组功耗"
PENDING, ACTIVE, DONE = "待处理", "处理中", "已处理"
SCHEMA = """
CREATE TABLE IF NOT EXISTS types (
 id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS groups_ (
 id INTEGER PRIMARY KEY, type_id INTEGER NOT NULL REFERENCES types(id),
 name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS devices (
 id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
 group_id INTEGER NOT NULL REFERENCES groups_(id), location TEXT NOT NULL,
 model TEXT NOT NULL, wear REAL, retired INTEGER DEFAULT 0, fault INTEGER DEFAULT 0,
 created TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS size_limit BEFORE INSERT ON devices
 WHEN (SELECT COUNT(*) FROM devices WHERE group_id=new.group_id)>=10 BEGIN
 SELECT RAISE(ABORT, '分组已满'); END;
CREATE TRIGGER IF NOT EXISTS move_limit BEFORE UPDATE OF group_id ON devices
 WHEN old.group_id<>new.group_id AND (SELECT COUNT(*) FROM devices WHERE group_id=new.group_id)>=10 BEGIN
 SELECT RAISE(ABORT, '分组已满'); END;
CREATE TABLE IF NOT EXISTS wear (
 id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES devices(id),
 group_id INTEGER NOT NULL REFERENCES groups_(id), previous REAL, value REAL NOT NULL CHECK(value BETWEEN 0 AND 100),
 operator TEXT NOT NULL, time TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS power (
 id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES devices(id),
 group_id INTEGER NOT NULL REFERENCES groups_(id), day TEXT NOT NULL, value REAL NOT NULL CHECK(value>=0),
 operator TEXT NOT NULL, time TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS power_day ON power(day,device_id,id);
CREATE VIEW IF NOT EXISTS readings AS SELECT * FROM power WHERE id IN
 (SELECT max(id) FROM power GROUP BY day,device_id);
CREATE TABLE IF NOT EXISTS inspections (
 id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL REFERENCES groups_(id), device_id INTEGER REFERENCES devices(id),
 result TEXT NOT NULL, note TEXT NOT NULL, operator TEXT NOT NULL, time TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS alerts (
 id INTEGER PRIMARY KEY, kind TEXT NOT NULL, device_id INTEGER REFERENCES devices(id),
 group_id INTEGER NOT NULL REFERENCES groups_(id), day TEXT NOT NULL,
 value REAL NOT NULL, baseline REAL NOT NULL, threshold REAL NOT NULL,
 refs INTEGER, status TEXT NOT NULL, is_above INTEGER NOT NULL, operator TEXT NOT NULL,
 time TEXT NOT NULL, delivery TEXT NOT NULL, resolution TEXT DEFAULT '', handler TEXT, handled_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS episode ON alerts(kind,ifnull(device_id,0),group_id,day) WHERE is_above=1;
CREATE TABLE IF NOT EXISTS repairs (
 id INTEGER PRIMARY KEY, alert_id INTEGER REFERENCES alerts(id), device_id INTEGER REFERENCES devices(id),
 group_id INTEGER NOT NULL REFERENCES groups_(id), note TEXT NOT NULL, status TEXT NOT NULL,
 operator TEXT NOT NULL, time TEXT NOT NULL, reviewer TEXT, reviewed_at TEXT, review TEXT);
CREATE TABLE IF NOT EXISTS events (
 id INTEGER PRIMARY KEY, category TEXT NOT NULL, action TEXT NOT NULL, record_id INTEGER NOT NULL,
 device_id INTEGER, group_id INTEGER, operator TEXT NOT NULL, time TEXT NOT NULL, day TEXT NOT NULL,
 kind TEXT, detail TEXT NOT NULL, snapshot TEXT NOT NULL);
"""

def now():
    return datetime.now(CST).isoformat(timespec="seconds")

def today():
    return now()[:10]

@contextmanager
def session(write=False):
    db = sqlite3.connect(DB, timeout=12)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

def rows(db, sql, *args):
    return [dict(r) for r in db.execute(sql, args)]

def get(db, table, key):
    row = db.execute(f'SELECT * FROM {table} WHERE id=?', (key,)).fetchone()
    if row is None:
        raise ValueError("未找到对应记录，请刷新后重试")
    return dict(row)

def add(db, table, **data):
    fields = ",".join(data)
    marks = ",".join("?" for _ in data)
    return db.execute(f"INSERT INTO {table} ({fields}) VALUES ({marks})", tuple(data.values())).lastrowid

def change(db, table, key, **data):
    fields = ",".join(f"{k}=?" for k in data)
    db.execute(f"UPDATE {table} SET {fields} WHERE id=?", (*data.values(), key))

CATEGORIES = {"care":"健康与诊断","devices":"设备","types":"设备类型","groups_":"分组","inspections":"巡检","weekly":"周能耗","week_rules":"能耗基准",
              "wear":"耗损","power":"功耗","repairs":"维修","alerts":"告警"}

def log(db, table, key, action, detail, op, t):
    row = get(db, table, key)
    did = key if table=="devices" else row.get("device_id")
    gid = key if table=="groups_" else row.get("group_id")
    kind = row.get("kind")
    if row.get("alert_id"):
        kind = get(db, "alerts", row["alert_id"])["kind"]
    if did:
        d = get(db, "devices", did)
        row["device_code"],row["device_name"] = d["code"], d["name"]
    if gid:
        g = get(db, "groups_", gid)
        row["group_name"] = g["name"]
        row["type_name"] = get(db, "types", g["type_id"])["name"]
    if table=="care":
        row["payload"]=json.loads(row["payload"])
    add(db, "events", category=row["event"] if table=="care" else CATEGORIES[table], action=action, record_id=key, device_id=did,
        group_id=gid, operator=op, time=t, day=row["day"] if table in ("power","weekly") else t[:10],
        kind=kind, detail=detail, snapshot=json.dumps(row, ensure_ascii=False))

def care_log(db,event,did,detail,payload,op,t):
    key=add(db,"care",event=event,device_id=did,group_id=get(db,"devices",did)["group_id"] if did else None,
            payload=json.dumps(payload,ensure_ascii=False),detail=detail,operator=op,time=t)
    log(db,"care",key,event,detail,op,t)
    return key

def auto_state(db,did,state,reason,op,t):
    care_log(db,"运行状态",did,state+" · "+reason,dict(state=state,reason=reason),op,t)

def pending_week(a):
    return a["kind"]=="周能耗预警" and a["status"]==PENDING and a.get("review_status") in (None,"待复核")

def group_for(db, type_id, op, t):
    get(db,"types",type_id)
    existing=db.execute("""SELECT g.id FROM groups_ g LEFT JOIN devices d ON g.id=d.group_id
        WHERE g.type_id=? GROUP BY g.id HAVING count(d.id)<10 ORDER BY g.id LIMIT 1""",(type_id,)).fetchone()
    if existing:
        return existing[0]
    seq=db.execute("SELECT IFNULL(MAX(id),0)+1 FROM groups_").fetchone()[0]
    name=f"{seq:02d} 组"
    gid=add(db,"groups_",type_id=type_id,name=name)
    log(db,"groups_",gid,"创建分组",name,op,t)
    return gid

def device(db, did):
    d=get(db,"devices",did)
    if d["retired"]:
        raise ValueError("设备已退役，无法继续录入")
    return d

def compare(readings):
    """Use exact rational arithmetic for even medians and the strict 1.2 boundary."""
    types={}
    for row in readings:
        types.setdefault(row["type_id"],{}).setdefault(row["group_id"],{})[row["device_id"]] = Fraction(str(row["value"]))
    result=[]
    for tid, groups in types.items():
        units={d:v for g in groups.values() for d,v in g.items()}
        means={g:sum(vals.values()) / len(vals) for g,vals in groups.items()}
        def check(gid,did,value,others):
            base=median(others) if len(others)>=(3 if did else 2) else None
            limit=base*6/5 if base is not None else None
            status="样本不足" if base is None else ("异常" if value>limit else "正常")
            result.append(dict(type_id=tid,group_id=gid,device_id=did,refs=len(others),size=len(groups[gid]),
                    value=float(value),baseline=None if base is None else float(base),
                    threshold=None if limit is None else float(limit),status=status))
        for gid, group in groups.items():
            check(gid,None,means[gid],[v for k,v in means.items() if k!=gid])
            for did,v in group.items():
                check(gid,did,v,[x for k,x in units.items() if k!=did])
    return result

def analysis(db, day):
    return compare(rows(db,"""SELECT r.*,g.type_id FROM readings r JOIN groups_ g ON r.group_id=g.id
                             WHERE r.day=? ORDER BY r.group_id,r.device_id""",day))

def state_change(db, alert, status, note, op, t):
    change(db,"alerts",alert["id"],status=status,handler=op,handled_at=t,resolution=note)
    log(db,"alerts",alert["id"],status,note,op,t)

def evaluate(db, kind, did, gid, day, value, base, limit, refs, above, op, t, notify, limits=None):
    # Acknowledgement and condition clearance are independent. An open threshold
    # episode remains latched after review until a below-threshold reading arrives.
    limits=limits or {}
    sql="SELECT * FROM alerts WHERE is_above=1 AND kind=? AND "
    if kind==WEAR:
        prev=rows(db,sql+"device_id=?",kind,did)
    else:
        prev=rows(db,sql+"device_id IS ? AND group_id=? AND day=?",kind,did,gid,day)
    if prev:
        alert=prev[0]
        if not above:
            change(db,"alerts",alert["id"],is_above=0)
            if pending_week(alert):
                change(db,"alerts",alert["id"],review_status="已解除")
            if alert["status"]==PENDING:
                state_change(db,alert,DONE,"读数已恢复，自动关闭",op,t)
            else:
                log(db,"alerts",alert["id"],"解除异常","读数已恢复",op,t)
        elif (value,base,limit,refs)!=(alert["value"],alert["baseline"],alert["threshold"],alert["refs"]) or any(alert[k]!=v for k,v in limits.items()):
            if limits and alert["status"]==PENDING:
                change(db,"alerts",alert["id"],review_status="待复核",reviewer=None,review_note=None,reviewed_at=None)
            change(db,"alerts",alert["id"],value=value,baseline=base,threshold=limit,refs=refs,**limits)
            log(db,"alerts",alert["id"],"更新读数",f"{kind} · 当前值 {value:g}",op,t)
        return
    if not above:
        return
    delivery="演示数据" if notify is None else ("待发送" if os.getenv("FEISHU_WEBHOOK") else "未配置")
    if limits:limits={**limits,"review_status":"待复核"}
    key=add(db,"alerts",kind=kind,device_id=did,group_id=gid,day=day,value=value,baseline=base,
        threshold=limit,refs=refs,status=PENDING,is_above=1,operator=op,time=t,delivery=delivery,**limits)
    desc=(f"耗损率 {value:g}%，请安排维修或评估退役" if kind==WEAR else
          f"{kind} {value:g} kWh，高于基线 {base:g} kWh 的 120%")
    if limits:
        desc=f"{day} 当周 {value:g} kWh，{limits['season']}范围 {limits['lower']:g}–{limits['upper']:g} kWh，"+("偏高" if value>limit else "偏低")
    log(db,"alerts",key,"触发告警",desc,op,t)
    if delivery=="待发送":
        notify.append(key)

def record_wear(db, did, value, op, t, notify=None):
    d=device(db,did)
    gid=d["group_id"]
    key=add(db,"wear",device_id=did,group_id=gid,previous=d["wear"],value=value,operator=op,time=t)
    change(db,"devices",did,wear=value)
    old="未录入" if d["wear"] is None else f"{d['wear']:g}%"
    log(db,"wear",key,"录入耗损",f"{old} → {value:g}%",op,t)
    evaluate(db,WEAR,did,gid,t[:10],value,70,70,None,value>=70,op,t,notify)

def record_power(db, day, values, op, t, notify=None):
    for did,value in values.items():
        d=device(db,did)
        old=db.execute("SELECT group_id FROM readings WHERE day=? AND device_id=?",(day,did)).fetchone()
        gid=old[0] if old else d["group_id"]
        key=add(db,"power",device_id=did,group_id=gid,day=day,value=value,operator=op,time=t)
        log(db,"power",key,"修正功耗" if old else "录入功耗",f"{day} · {value:g} kWh",op,t)
    # Log the aggregate after the underlying individual readings.
    for r in sorted(analysis(db,day),key=lambda row: row["device_id"] is None):
        evaluate(db,UNIT if r["device_id"] else GROUP,r["device_id"],r["group_id"],day,
                 r["value"],r["baseline"],r["threshold"],r["refs"],r["status"]=="异常",op,t,notify)

def inspect(db, gid, did, result, note, op, t):
    get(db,"groups_",gid)
    if did:
        if device(db,did)["group_id"]!=gid:
            raise ValueError("设备不属于当前分组")
        was=get(db,"devices",did)["fault"]
        change(db,"devices",did,fault=int(result=="异常"))
        if (was or result=="异常") and not db.execute("SELECT 1 FROM repairs WHERE device_id=? AND status!='已完成'",(did,)).fetchone():
            auto_state(db,did,"故障停用" if result=="异常" else "运行","逐台排查 · "+result,op,t)
    elif not db.execute("SELECT id FROM devices WHERE group_id=? AND retired=0",(gid,)).fetchone():
        raise ValueError("该组没有在用设备")
    if result=="异常" and not note:
        raise ValueError("请填写异常情况")
    key=add(db,"inspections",device_id=did,group_id=gid,result=result,note=note,operator=op,time=t)
    log(db,"inspections",key,"逐台排查" if did else "分组巡检",result+(" · "+note if note else ""),op,t)

def repair(db, aid, did, note, op, t):
    alert=get(db,"alerts",aid) if aid else None
    if alert:
        if alert["status"]!=PENDING or pending_week(alert):
            raise ValueError("该告警已处理或已关联维修")
        did=alert["device_id"]
        gid=alert["group_id"]
    else:
        gid=device(db,did)["group_id"]
    key=add(db,"repairs",alert_id=aid,device_id=did,group_id=gid,note=note,status="待复核",operator=op,time=t)
    log(db,"repairs",key,"登记维修",note,op,t)
    if did:auto_state(db,did,"维修中",f"维修单 WX-{key}",op,t)
    if alert:
        state_change(db,alert,ACTIVE,f"关联维修单 WX-{key:03d}",op,t)
    return key

def review(db, rid, passed, note, op, t):
    rec=get(db,"repairs",rid)
    if rec["status"]=="已完成":
        raise ValueError("该维修已复核完成")
    status="已完成" if passed else "待返修"
    change(db,"repairs",rid,review=note,status=status,reviewer=op,reviewed_at=t)
    log(db,"repairs",rid,"复核通过" if passed else "复核未通过",note,op,t)
    if passed:
        if rec["alert_id"]:
            state_change(db,get(db,"alerts",rec["alert_id"]),DONE,note,op,t)
        if rec["device_id"] and not db.execute("SELECT 1 FROM repairs WHERE device_id=? AND status!='已完成'",(rec["device_id"],)).fetchone():
            change(db,"devices",rec["device_id"],fault=0)
            auto_state(db,rec["device_id"],"运行","维修复核通过 · "+note,op,t)
