import base64
import csv
import hashlib
import hmac
import io
import ipaddress
import json
import os
import socket
import sqlite3
import time
import urllib.request
from contextlib import asynccontextmanager
from datetime import date, timedelta
from typing import Literal, Annotated
from urllib.parse import urlsplit

import qrcode
import qrcode.image.svg
from fastapi import FastAPI, Request, BackgroundTasks, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
import store as s
import weekly
import care
import ai
import inspection_demo
import energy_demo
from sample import seed, upgrade_catalog

def initialize():
    s.DB.parent.mkdir(exist_ok=True,parents=True)
    with s.session() as db:
        db.executescript(s.SCHEMA)
        weekly.initialize(db)
        care.initialize(db)
        inspection_demo.initialize(db)
    with s.session(True) as db:
        version=db.execute("PRAGMA user_version").fetchone()[0]
        if version < 3:
            if version == 0 and os.getenv("DEVICE_SEED","1")!="0":
                seed(db)
            if version in (1,2) and db.execute("SELECT 1 FROM alerts WHERE delivery='演示数据' LIMIT 1").fetchone():
                upgrade_catalog(db)
            if version < 2 and os.getenv("DEVICE_SEED","1")!="0" and db.execute("SELECT 1 FROM alerts WHERE delivery='演示数据' LIMIT 1").fetchone():
                weekly.sample(db)
            db.execute("PRAGMA user_version=3")
        if version < 4 and os.getenv("DEVICE_SEED","1")!="0":
            inspection_demo.backfill(db)
            db.execute("PRAGMA user_version=4")
        if version < 5 and os.getenv("DEVICE_SEED","1")!="0":
            energy_demo.backfill(db)
            db.execute("PRAGMA user_version=5")
        if version < 6 and os.getenv("DEVICE_SEED","1")!="0":
            care.seed_experiences(db)
            db.execute("PRAGMA user_version=6")

@asynccontextmanager
async def lifespan(app):
    initialize()
    yield

app=FastAPI(title="连峰物业设备全生命周期数智化平台 API",lifespan=lifespan)
app.include_router(ai.router)

@app.exception_handler(ValueError)
def invalid(request,ex):
    return JSONResponse({"detail":str(ex)},status_code=400)

@app.exception_handler(sqlite3.IntegrityError)
def conflict(request,ex):
    return JSONResponse({"detail":"编号或名称重复，或分组已满，请检查录入信息"},status_code=409)

Text=Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=80)]
Note=Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=500)]
class Action(BaseModel):
    model_config=ConfigDict(str_strip_whitespace=True,extra="forbid",allow_inf_nan=False)
    operator: Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=30)]
    role: Literal["管理员","操作员"]="管理员"
    def admin(self):
        if self.role!="管理员":
            raise HTTPException(403,"请切换到管理员身份操作")

class TypeForm(Action):
    id: int|None=None
    name: Text
class DeviceForm(Action):
    id: int|None=None
    type_id:int
    code:Text
    name:Text
    location:Text
    model:str=Field("",max_length=80)
    retired:bool=False
class WearForm(Action):
    device_id:int
    value:float=Field(ge=0,le=100)
class PowerForm(Action):
    week_start:date|None=None
    day:date
    values:dict[int,Annotated[float,Field(ge=0,le=1e9)]]=Field(min_length=1,max_length=1000)
class WeeklyForm(Action):
    week_start:date|None=None
    device_id:int
    day:date
    value:float=Field(ge=0,le=1e9)
class CareForm(Action):
    event:Text
    device_id:int|None=None
    detail:Note
    payload:dict
class WeekReview(Action):
    id:int
    decision:Literal["已确认","已忽略"]
    value:float
    rule_id:int
    note:Note
class WeekRuleForm(Action):
    device_ids:list[int]|None=Field(None,min_length=1,max_length=100)
    transition_months:list[Annotated[int,Field(ge=1,le=12)]]=Field(default_factory=list,max_length=10)
    transition_min:float|None=None
    transition_max:float|None=None
    device_id:int
    winter_from:int=Field(ge=1,le=12)
    summer_from:int=Field(ge=1,le=12)
    winter_min:float
    winter_max:float
    summer_min:float
    summer_max:float
class InspectionForm(Action):
    group_id:int
    device_id:int|None=None
    result:Literal["正常","异常"]
    note:str=Field("",max_length=500)
class RepairForm(Action):
    device_id:int|None=None
    alert_id:int|None=None
    note:Note
class ReviewForm(Action):
    id:int
    passed:bool
    note:Note
class CloseForm(Action):
    id:int
    note:Note

def notify(ids):
    url=os.environ.get("FEISHU_WEBHOOK")
    for aid in ids:
        with s.session() as db:
            a=s.get(db,"alerts",aid)
            if not url or a["delivery"]!="待发送":
                continue
            group=s.get(db,"groups_",a["group_id"])
            name=s.get(db,"types",group["type_id"])["name"]+" · "+group["name"]
            if a["device_id"]:
                d=s.get(db,"devices",a["device_id"])
                name+=f" / {d['name']} ({d['code']})"
        wear=a["kind"]==s.WEAR
        tip="已达到 70% 耗损阈值，请安排维修或评估退役。" if wear else "高于同类基线 20%，请检查负载与设备运行状态。"
        if a['kind']==weekly.KIND:
            tip=f"{a['season']}周基准范围 {a['lower']:g}–{a['upper']:g} kWh，"+("用电偏高，请检查负载和运行时长。" if a['value']>a['upper'] else "用电偏低，请核查停机和抄表记录。")
        unit="%" if wear else " kWh"
        msg=(f"【连峰物业 · {a['kind']} #{aid}】{name}\n统计日 {a['day']}\n当前值 {a['value']:g}{unit}，"
             f"基线 {a['baseline']:g}{unit}，阈值 {a['threshold']:g}{unit}\n{tip}\n"
             f"{a['operator']} · {a['time']} · {a['status']}")
        if a['kind']==weekly.KIND:
            msg=msg.replace("统计日 ","统计周起始日 ")
        body={"msg_type":"text","content":{"text":msg}}
        secret=os.getenv("FEISHU_SECRET")
        if secret:
            stamp=str(int(time.time()))
            sig=hmac.new(f"{stamp}\n{secret}".encode(),b"",hashlib.sha256).digest()
            body.update(timestamp=stamp,sign=base64.b64encode(sig).decode())
        status="发送失败"
        try:
            req=urllib.request.Request(url,json.dumps(body,ensure_ascii=False).encode(),{"Content-Type":"application/json"})
            with urllib.request.urlopen(req,timeout=5) as res:
                reply=json.load(res)
            if reply.get("code",reply.get("StatusCode"))==0:
                status="已发送"
        except Exception:
            pass  # The webhook URL must never appear in logs or API responses.
        with s.session(True) as db:
            s.change(db,"alerts",aid,delivery=status)
            s.log(db,"alerts",aid,"飞书通知",status,"系统",s.now())
        if len(ids)>1:
            time.sleep(.22)

@app.post("/api/types")
def save_type(x:TypeForm):
    x.admin()
    with s.session(True) as db:
        if x.id is not None:
            s.get(db,"types",x.id)
            s.change(db,"types",x.id,name=x.name)
            key=x.id
        else:
            key=s.add(db,"types",name=x.name)
        s.log(db,"types",key,"修改类型" if x.id else "新增类型",x.name,x.operator,s.now())
        return {"id":key}

@app.post("/api/devices")
def save_device(x:DeviceForm):
    x.admin()
    with s.session(True) as db:
        op,t=x.operator,s.now()
        prev=s.get(db,"devices",x.id) if x.id is not None else {}
        if bool(prev.get("retired"))!=x.retired:
            raise ValueError("请通过运行状态登记报废或恢复审批")
        gid=prev.get("group_id")
        if not gid or s.get(db,"groups_",gid)["type_id"]!=x.type_id:
            if gid and db.execute("SELECT id FROM power WHERE device_id=? LIMIT 1",(x.id,)).fetchone():
                raise ValueError("已有功耗记录，不能直接更换类型。请退役原设备后新建设备。")
            gid=s.group_for(db,x.type_id,op,t)
        data=dict(group_id=gid,code=x.code,name=x.name,location=x.location,model=x.model,retired=int(x.retired))
        if prev:
            s.change(db,"devices",x.id,**data)
            key=x.id
        else:
            key=s.add(db,"devices",created=t,**data)
        action="修改设备" if prev else "新增设备"
        if prev and x.retired!=bool(prev["retired"]):
            action="设备退役" if x.retired else "重新启用"
        s.log(db,"devices",key,action,f"{x.name} · {x.code}",op,t)
        return {"id":key,"group_id":gid}

@app.post("/api/wear")
def wear(x:WearForm, bg:BackgroundTasks):
    x.admin()
    ids=[]
    with s.session(True) as db:
        s.record_wear(db,x.device_id,x.value,x.operator,s.now(),ids)
    bg.add_task(notify,ids)
    return {"ok":True}

@app.post("/api/care")
def submit_care(x:CareForm):
    with s.session(True) as db:
        return {"id":care.submit(db,x,s.now())}

@app.post("/api/week_review")
def week_review(x:WeekReview):
    with s.session(True) as db:
        a=s.get(db,"alerts",x.id)
        if not s.pending_week(a) or a["rule_id"]!=x.rule_id or a["value"]!=x.value:
            raise ValueError("请刷新预警状态后重试")
        t=s.now()
        fields=dict(review_status=x.decision,review_note=x.note,reviewed_at=t,reviewer=x.operator)
        if x.decision=="已忽略":
            fields.update(status=s.DONE,handler=x.operator,handled_at=t,resolution=x.note)
        s.change(db,"alerts",x.id,**fields)
        s.log(db,"alerts",x.id,"预警复核 · "+x.decision,x.note,x.operator,t)
    return {"ok":True}

@app.post("/api/week_rules")
def save_week_rule(x:WeekRuleForm,bg:BackgroundTasks):
    x.admin()
    ids=[]
    with s.session(True) as db:
        limits=x.model_dump(exclude={'operator','role','device_id','device_ids'})
        t=s.now()
        for did in dict.fromkeys(x.device_ids or [x.device_id]):
            key=weekly.rule(db,did,limits.copy(),x.operator,t,ids)
    bg.add_task(notify,ids)
    return {'id':key}

def validate_week(x):
    if x.week_start is not None and weekly.monday(x.day) != x.week_start:
        raise ValueError("日期必须在所选自然周内")

@app.post("/api/weekly")
def save_week(x:WeeklyForm,bg:BackgroundTasks):
    validate_week(x)
    ids=[]
    with s.session(True) as db:
        row=weekly.record(db,x.device_id,x.day,x.value,x.operator,s.now(),ids)
    bg.add_task(notify,ids)
    return row

@app.post("/api/power")
def power(x:PowerForm,bg:BackgroundTasks):
    validate_week(x)
    day=x.day.isoformat()
    if day>s.today():
        raise ValueError("不能录入未来日期")
    ids=[]
    with s.session(True) as db:
        s.record_power(db,day,x.values,x.operator,s.now(),ids)
    bg.add_task(notify,ids)
    return {"day":day}

@app.post("/api/inspections")
def inspect(x:InspectionForm):
    with s.session(True) as db:
        s.inspect(db,x.group_id,x.device_id,x.result,x.note,x.operator,s.now())
    return {"ok":True}

@app.post("/api/repairs")
def repair(x:RepairForm):
    with s.session(True) as db:
        key=s.repair(db,x.alert_id,x.device_id,x.note,x.operator,s.now())
        return {"id":key}

@app.post("/api/review")
def review(x:ReviewForm):
    with s.session(True) as db:
        s.review(db,x.id,x.passed,x.note,x.operator,s.now())
    return {"ok":True}

@app.post("/api/close")
def close(x:CloseForm):
    with s.session(True) as db:
        a=s.get(db,"alerts",x.id)
        if a["status"]!=s.PENDING or s.pending_week(a):
            raise ValueError("请通过关联维修单复核")
        s.state_change(db,a,s.DONE,x.note,x.operator,s.now())
    return {"ok":True}

def origins(request):
    urls=[str(request.base_url).rstrip("/")]
    if os.getenv("PUBLIC_BASE_URL"):
        urls.insert(0,os.environ["PUBLIC_BASE_URL"].rstrip("/"))
    elif os.getenv("DEVICE_LAN")=="1":
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            address=ipaddress.ip_address(ip)
            if address.is_private and not address.is_loopback and not address.is_link_local:
                urls.insert(0,"http://"+ip+":"+str(request.url.port or 80))
    return list(dict.fromkeys(urls))

@app.get("/api/health")
def health():
    return {"service":"xunwei"}

@app.get("/api/state")
def dashboard(request:Request, day:date|None=None):
    t=s.now()
    today=t[:10]
    selected=day.isoformat() if day else today
    with s.session() as db:
        data={k:s.rows(db,"SELECT * FROM "+("groups_" if k=="groups" else k)+" ORDER BY id")
              for k in ("devices","types","groups","week_rules","weekly","care")}
        care.decode(data)
        for k in ("alerts","repairs","inspections","wear"):
            data[k]=s.rows(db,f"SELECT * FROM {k} ORDER BY time DESC, id DESC")
        data["readings"]=s.rows(db,"SELECT * FROM readings WHERE day=?",selected)
        data["analysis"]=s.analysis(db,selected)
        trend=[]
        totals={}
        data["daily"]={}
        for did,day,value in db.execute("SELECT device_id,day,value FROM readings ORDER BY day"):
            data["daily"].setdefault(did,{})[day]=value
            totals[day]=totals.get(day,0)+value
        counts=dict(db.execute("""SELECT substr(time,1,10),count(DISTINCT group_id) FROM inspections
                         WHERE device_id IS NULL GROUP BY substr(time,1,10)"""))
        for i in range(27,-1,-1):
            day=(date.fromisoformat(today)-timedelta(days=i)).isoformat()
            total=totals.get(day)
            count=counts.get(day,0)
            open_count=db.execute("""SELECT count(*) FROM alerts WHERE substr(time,1,10)<=?
                  AND (status!='已处理' OR substr(handled_at,1,10)>?)""",(day,day)).fetchone()[0]
            high=db.execute("""SELECT count(*) FROM wear WHERE id IN
                  (SELECT max(id) FROM wear WHERE substr(time,1,10)<=? GROUP BY device_id) AND value>=70""",(day,)).fetchone()[0]
            trend.append(dict(day=day,total=round(total,2) if total is not None else None,inspected=count,alerts=open_count,high=high))
        return dict(**data,trend=trend,today=today,day=selected,time=t,feishu=bool(os.getenv("FEISHU_WEBHOOK")),origins=origins(request))

def history(db,start="",end="",device_id=0,group_id=0,operator="",kind="",category=""):
    cond=[]
    vals=[]
    for field,value in (("day>=?",start),("day<=?",end),("device_id=?",device_id),
          ("group_id=?",group_id),("instr(operator,?)>0",operator),("kind=?",kind),("category=?",category)):
        if value:
            cond.append(field)
            vals.append(value)
    sql="SELECT * FROM events"+(" WHERE "+" AND ".join(cond) if cond else "")+" ORDER BY time DESC,id DESC"
    events=s.rows(db,sql,*vals)
    for e in events:
        e["snapshot"]=json.loads(e["snapshot"])
    return events

@app.get("/api/history")
def events(start:str="",end:str="",device_id:int=0,group_id:int=0,operator:str="",kind:str="",category:str="",page:int=1):
    with s.session() as db:
        data=history(db,start,end,device_id,group_id,operator,kind,category)
    offset=max(0,page-1)*20
    return {"total":len(data),"items":data[offset:offset+20]}

@app.get("/api/export")
def download(fmt:Literal["json","csv"]="json",table:Literal["all","care","cases","devices","groups","types","inspections","wear","power","weekly","week_rules","repairs","alerts","history"]="all",
             start:str="",end:str="",device_id:int=0,group_id:int=0,operator:str="",kind:str="",category:str=""):
    with s.session() as db:
        bundle={}
        for key in s.CATEGORIES:
            label=key.rstrip("_")
            if table in ("all",label):
                query="SELECT * FROM "+key
                if key=="power":
                    query="SELECT p.*, (r.id IS NOT NULL) AS is_latest FROM power p LEFT JOIN readings r ON p.id=r.id"
                bundle[label]=s.rows(db,query)
        care.decode(bundle)
        if table in ("cases","all"):
            bundle["cases"]=json.loads((s.ROOT/"frontend"/"src"/"cases.json").read_text(encoding="utf8"))
        if "devices" in bundle:
            care.ledger(db,bundle["devices"])
        for a in bundle.get("alerts",[]):
            if s.pending_week(a):
                a["review_status"]="待复核"
        if table in ("all","history"):
            bundle["history"]=history(db,start,end,device_id,group_id,operator,kind,category)
    headers={"Content-Disposition":f'attachment; filename="lianfeng-{table}-{s.today()}.{fmt}"'}
    if fmt=="json":
        return Response(json.dumps(bundle,ensure_ascii=False,indent=2),media_type="application/json",headers=headers)
    fields=["table"]+list(dict.fromkeys(k for records in bundle.values() for row in records for k in row))
    file=io.StringIO(newline="")
    w=csv.DictWriter(file,fieldnames=fields)
    w.writeheader()
    def safe(v):
        if isinstance(v,(dict,list)):
            return json.dumps(v,ensure_ascii=False)
        return "'"+v if isinstance(v,str) and v.lstrip().startswith(("=","+","-","@")) else v
    for key,records in bundle.items():
        for row in records:
            w.writerow({"table":key,**{k:safe(v) for k,v in row.items()}})
    return Response(file.getvalue().encode("utf-8-sig"),media_type="text/csv",headers=headers)

@app.get("/api/qr/{gid}")
def qr(gid:int,base:str):
    url=urlsplit(base)
    if url.scheme not in ("http","https") or not url.hostname or url.username or url.query or url.fragment or len(base)>300:
        raise ValueError("请填写可访问的站点地址")
    with s.session() as db:
        s.get(db,"groups_",gid)
    img=qrcode.make(base.rstrip("/")+f"/inspect/{gid}",image_factory=qrcode.image.svg.SvgPathImage,border=4)
    return Response(img.to_string(),media_type="image/svg+xml")

@app.get("/")
@app.get("/inspect/{gid}")
def index():
    return FileResponse(s.ROOT/"static"/"index.html",headers={"Cache-Control":"no-cache"})

app.mount("/",StaticFiles(directory=s.ROOT/"static"),name="static")
