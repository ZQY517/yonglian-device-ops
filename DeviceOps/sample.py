"""Deterministic recent examples. Seeding never contacts a webhook."""
from datetime import datetime,timedelta
import store as s

def seed(db):
    base=datetime.now(s.CST).replace(microsecond=0)
    def at(days, h=8, m=0):
        return (base-timedelta(days=days)).replace(hour=h,minute=m,second=0).isoformat()
    def ago(minutes):
        return max(base.replace(hour=0,minute=0,second=0),base-timedelta(minutes=minutes)).isoformat()
    categories=[("离心泵","CP","ISG-80",24,31),("排风机","EF","F4-72",22,18),("空压机","AC","GA-15",2,46)]
    loads={}
    for name,code,model,n,load in categories:
        tid=s.add(db,"types",name=name)
        s.log(db,"types",tid,"新增类型",name,"陈明",at(42))
        for j in range(1,n+1):
            t=at(40-(j%7))
            gid=s.group_for(db,tid,"陈明",t)
            did=s.add(db,"devices",code=f"{code}-{j:03d}",name=f"{name} {j:02d}",model=model,
                      location=f"{'ABC'[(gid-1)%3]} 区 · {gid} 号线",group_id=gid,created=t)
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
