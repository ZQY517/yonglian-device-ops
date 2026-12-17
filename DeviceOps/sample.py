"""Deterministic recent examples. Seeding never contacts a webhook."""
from datetime import datetime,timedelta
import store as s

# Keep the original device IDs and group slots so QR links and readings remain valid.
CATALOG = [
    ("排污泵", "PWB", "50WQ15-15-1.5", 24, 31, "集水井"),
    ("变压器", "BYQ", "SCB14-800/10", 10, 18, "变配电室"),
    ("消防泵", "XFB", "XBD6.0/20G", 10, 18, "消防泵房"),
    ("电梯", "DT", "TKJ1000/1.75", 2, 18, "单元楼"),
    ("高压进线柜", "GYG", "KYN28A-12", 2, 46, "高压配电室"),
]

def equipment(category, number):
    name, prefix, model, _, _, site = category
    area = "ABC"[min((number-1)//10, 2)]
    location = f"{number} 号楼 · 1 单元" if name == "电梯" else f"{area} 区 · {site}"
    return dict(code=f"{prefix}-{number:03d}",name=f"{name} {number:02d}",model=model,location=location)

def upgrade_catalog(db):
    """Upgrade only the unchanged legacy demo inventory, never a custom ledger."""
    old = [("离心泵","CP","ISG-80",24), ("排风机","EF","F4-72",22), ("空压机","AC","GA-15",2)]
    if [tuple(r) for r in db.execute("SELECT id,name FROM types ORDER BY id")] != list(enumerate([r[0] for r in old],1)):
        return
    layout = [tuple(r) for r in db.execute("SELECT id,type_id FROM groups_ ORDER BY id")]
    if layout != list(enumerate([1,1,1,2,2,2,3],1)):
        return
    expected = []
    gid = 0
    for name, prefix, model, count in old:
        for i in range(1,count+1):
            if i % 10 == 1:
                gid += 1
            expected.append((len(expected)+1, f"{prefix}-{i:03d}", f"{name} {i:02d}", model,
                             gid, f"{'ABC'[(gid-1)%3]} 区 · {gid} 号线"))
    if [tuple(r) for r in db.execute("SELECT id,code,name,model,group_id,location FROM devices ORDER BY id")] != expected:
        return
    op, t = "演示数据", s.now()
    did = 0
    for tid, category in enumerate(CATALOG,1):
        name = category[0]
        if tid <= len(old):
            s.change(db,"types",tid,name=name)
        else:
            s.add(db,"types",id=tid,name=name)
        s.log(db,"types",tid,"修改类型" if tid<=len(old) else "新增类型",name,op,t)
        for i in range(1,category[3]+1):
            did += 1
            gid = expected[did-1][4]
            if i == 1 and layout[gid-1][1] != tid:
                s.change(db,"groups_",gid,type_id=tid)
                s.log(db,"groups_",gid,"调整分组类型",name,op,t)
            info = equipment(category,i)
            s.change(db,"devices",did,**info)
            s.log(db,"devices",did,"修改设备",info["name"],op,t)
    # Re-evaluate affected comparisons without adding readings or sending notifications.
    for day, in db.execute("SELECT DISTINCT day FROM power WHERE group_id IN (4,5,6) ORDER BY day").fetchall():
        for r in s.analysis(db,day):
            if r["group_id"] in (4,5,6):
                s.evaluate(db,s.UNIT if r["device_id"] else s.GROUP,r["device_id"],r["group_id"],day,
                           r["value"],r["baseline"],r["threshold"],r["refs"],r["status"]=="异常",op,t,None)

def seed(db):
    base=datetime.now(s.CST).replace(microsecond=0)
    def at(days, h=8, m=0):
        return (base-timedelta(days=days)).replace(hour=h,minute=m,second=0).isoformat()
    def ago(minutes):
        return max(base.replace(hour=0,minute=0,second=0),base-timedelta(minutes=minutes)).isoformat()
    loads={}
    for category in CATALOG:
        name,_,_,n,load,_=category
        tid=s.add(db,"types",name=name)
        s.log(db,"types",tid,"新增类型",name,"陈明",at(42))
        for j in range(1,n+1):
            t=at(40-(j%7))
            gid=s.group_for(db,tid,"陈明",t)
            did=s.add(db,"devices",**equipment(category,j),group_id=gid,created=t)
            loads[did]=load
            s.log(db,"devices",did,"新增设备",name,"陈明",t)
            s.record_wear(db,did,(j*17+gid)%55+8,"陈明",at(29))
    for did in [40,41]:
        s.change(db,"devices",did,retired=1)
        s.log(db,"devices",did,"设备退役","更新换代","陈明",at(28))
        del loads[did]
    staff=["周宁","王磊","林晓","陈明"]
    factors=[0.71,0.66,0.95,0.85,0.99,0.84,1.07,0.87,1.02,0.83,1.10,0.93,1.17,1.06,
             0.65,0.89,0.79,0.97,0.72,0.86,0.98,0.81,1.05,0.92,1.25,1.08,1.16,1.31]
    counts=[7,5,6,7,6,5,7,5,6,4,7,5,6,5]
    for ix,f in enumerate(factors):
        offset=len(factors)-ix-1
        t=at(offset,18,20) if offset else ago(8)
        values={k:round(v*f*(1+((k*17+ix)%13-6)/110),2) for k,v in loads.items()}
        if offset==0:
            values.update({21:51.7,22:64.5,23:47.2,24:46.3})
            values[30]=33.8
        s.record_power(db,t[:10],values,staff[ix%4],t)
        for gid in range(1,counts[ix%14]+1):
            s.inspect(db,gid,None,"正常","现场运行平稳",staff[gid%4],at(offset,9,gid*4) if offset else ago(40-gid))
    for offset,did in [(6,31),(4,19),(2,5)]:
        s.record_wear(db,did,72,"陈明",at(offset,10))
        aid=db.execute("SELECT max(id) FROM alerts").fetchone()[0]
        rid=s.repair(db,aid,None,"更换易损部件并试运行","王磊",at(offset,11))
        s.record_wear(db,did,8,"陈明",at(offset,14))
        s.review(db,rid,True,"运行平稳，复核通过","周宁",at(offset,15))
    s.inspect(db,2,12,"异常","轴承异响，需排查","王磊",ago(24))
    s.repair(db,None,12,"检查轴承并补充润滑油","王磊",ago(22))
    s.record_wear(db,8,75,"陈明",ago(19))
    aid=db.execute("SELECT max(id) FROM alerts").fetchone()[0]
    s.repair(db,aid,None,"安排更换机械密封件","林晓",ago(16))
    s.record_wear(db,36,82,"陈明",ago(12))
    s.record_wear(db,47,78,"陈明",ago(3))
