"""Version 5: additive, synthetic fault cases and historical meter ledgers.
No device state changes, remote notifications or replacement of entered values.
"""
from datetime import date, timedelta
import math

import store as s
import weekly
from inspection_demo import SOURCE, KIND
from sample import CATALOG, equipment

# Fault, observed metric, unit, normal, example limit, actual, symptom, cause, verified repair
FAULTS = {
    "排污泵": [
        ("浮球卡滞","启泵延时","s",3,10,22,"液位到达启泵点后泵组迟启","浮球被线缆牵绊","维保人员整理线缆并核验液位联动"),
        ("机械密封渗漏","油室含水率","%",0.3,2,4.8,"油室取样乳化，密封监测提示异常","机械密封端面磨损","检修人员更换密封和油液，复检无渗漏"),
        ("出水管路堵塞","排水压力","MPa",0.13,0.2,0.26,"出口压力升高，集水井水位下降缓慢","弯管内沉积物阻塞流道","检修人员疏通管路并核对排水能力"),
        ("接触器触点老化","接触器温差","°C",5,15,24,"控制柜热像记录显示单相局部过热","触点烧蚀导致接触电阻增大","持证电工更换接触器，复核三相温差"),
    ],
    "变压器": [
        ("冷却风机停转","风机停转数量","台",0,0,2,"温控发出启动信号但风机无反馈","风机电机损坏","电气维保人员更换故障风机并核验联动"),
        ("谐波超限","电压总谐波畸变率","%",2,5,8.2,"负荷高峰波形畸变，伴异常嗡鸣","非线性负荷集中投入","供配电专业人员优化滤波及投切策略"),
        ("测温探头漂移","温度示值误差","°C",1,4,11,"同相测温通道与复核记录差异明显","测温元件漂移","电气维保人员更换并校准探头"),
        ("母排连接过热","母排接点温差","°C",4,15,27,"低压侧接头局部温升显著","连接面氧化","持证人员停电检修连接面，同负荷复核热像"),
    ],
    "消防泵": [
        ("主备切换延迟","切换反馈时延","s",2,6,13,"计划联动试验中备用泵反馈滞后","控制继电器动作迟缓","消防维保单位更换继电器并复验主备切换"),
        ("稳压系统泄漏","稳压泵启动频次","次/h",2,6,14,"非用水时段稳压泵频繁启动","试验回水阀内漏","消防维保单位修复阀门并复核保压能力"),
        ("压力变送器失准","压力示值偏差","MPa",0.01,0.04,0.09,"泵房压力表与远端显示偏差增大","压力变送器零点漂移","消防维保单位更换变送器并完成比对"),
        ("控制回路欠压","控制电压偏差","%",2,8,17,"控制器记录间歇性供电异常","控制电源模块输出不稳","消防维保单位更换模块并复核供电与联动"),
    ],
    "电梯": [
        ("光幕误触发","无障碍重开门次数","次/班",0,1,6,"无人遮挡时轿门多次重开","门区光幕受污遮挡","电梯维保单位清洁并复验防夹保护"),
        ("导靴磨损","轿厢横向加速度","m/s²",0.09,0.2,0.36,"运行中出现周期性横向晃动","导靴衬垫偏磨","电梯维保单位更换导靴衬垫并复核运行平稳性"),
        ("门锁反馈异常","门锁反馈时延","ms",90,250,530,"层门闭合后门锁信号间歇丢失","门锁触点接触不良","电梯维保单位更换触点并验证门锁安全回路"),
        ("制动器反馈滞后","制动反馈时延","ms",130,300,490,"控制器记录制动器反馈超时","制动器监测开关故障","电梯维保单位检修开关并完成制动安全检验"),
    ],
    "高压进线柜": [
        ("断路器储能超时","机构储能用时","s",6,12,19,"储能过程延长，机构噪声增大","储能机构传动阻力增大","持证电气人员按工作票检修机构并复验"),
        ("局部放电异常","超声巡检增量","dB",3,10,17,"带电显示区附近出现异常超声信号","绝缘支撑件表面受潮污损","专业单位隔离检修并通过绝缘与局放复测"),
        ("保护通信中断","通信丢包率","%",0,1,12,"后台间歇收不到保护装置状态","通信光纤接头损坏","专业人员更换接头并核对保护与监控通信"),
        ("直流电源纹波偏高","直流纹波系数","%",0.4,1,2.3,"操作电源出现纹波告警","整流模块滤波元件老化","专业人员检修直流系统并复核保护电源"),
    ],
}
# Inclusive weekly example ranges. Existing settings always take precedence.
RANGES = {
    "排污泵": (145,270,165,315), "变压器": (80,170,90,195),
    "消防泵": (80,165,80,180), "电梯": (83,175,85,188),
    "高压进线柜": (205,428,220,465),
}
OP = "演示补录"

def stamp(day, hour, minute=0):
    return f"{day}T{hour:02d}:{minute:02d}:00+08:00"

def faults(db,d,name,anchor):
    did,gid=d["id"],d["group_id"]
    existing={x[0] for x in db.execute("SELECT fault_type FROM alerts WHERE device_id=? AND source=?",(did,SOURCE))}
    for i in range(3):
        fault,metric,unit,normal,threshold,value,symptom,cause,fix=FAULTS[name][(i+did)%4]
        if fault in existing:
            continue
        day=anchor-timedelta(days=(33+i if d["retired"] else 2+8*i+(did+i)%5))
        start=stamp(day,10,(did*11+i)%60)
        if start<d["created"]:
            day=date.fromisoformat(d["created"][:10])
            start=stamp(day,14,(did*11+i)%60)
        end=stamp(day,17,(did*11+i)%60)
        if start<d["created"] or (d['retired'] and day>=anchor-timedelta(days=28)):
            continue
        staff=["演示·周宁","演示·林晓","演示·王磊","演示·陈明"]
        op,handler=staff[(did+i)%4],staff[(did+i+1)%4]
        target=dict(device_id=did,group_id=gid,metric=metric,unit=unit,source=SOURCE)
        def check(result,reading,text,t,actor,phase):
            note=f"{metric} {reading:g} {unit}。{text}"
            key=s.add(db,"inspections",**target,phase=phase,result=result,value=reading,note=note,time=t,operator=actor)
            s.log(db,"inspections",key,phase,f"{SOURCE} · {fault} · {note}",actor,t)
            return key
        iid=check("异常",value,symptom,start,op,"故障排查")
        aid=s.add(db,"alerts",**target,kind=KIND,fault_type=fault,day=str(day),value=value,baseline=normal,
                  threshold=threshold,refs=0,status=s.PENDING,is_above=1,inspection_id=iid,operator=op,time=start,delivery="演示数据")
        s.log(db,"alerts",aid,"触发告警",f"{SOURCE} · {fault} · {metric} {value:g} {unit}，超过示例上限 {threshold:g} {unit}",op,start)
        rid=check("正常",normal,fix,end,handler,"整改复测")
        note=f"{fix}。复测{metric} {normal:g} {unit}，已恢复"
        s.change(db,"alerts",aid,status=s.DONE,is_above=0,cause=cause,handler=handler,handled_at=end,
                 resolution=note,recheck_id=rid,verified_value=normal)
        s.log(db,"alerts",aid,"复测关闭",f"{SOURCE} · {fault} · {cause}。{note}",handler,end)

def meters(db,d,name,load,anchor,today):
    did,gid=d["id"],d["group_id"]
    until=anchor-timedelta(days=29) if d["retired"] else today
    begin=weekly.monday(min(date(today.year,1,1),today-timedelta(weeks=52)))
    if not db.execute("SELECT 1 FROM week_rules WHERE device_id=?",(did,)).fetchone():
        w0,w1,s0,s1=RANGES[name]
        key=s.add(db,"week_rules",device_id=did,group_id=gid,day=str(begin),time=stamp(begin,7),operator=OP,
                  winter_min=w0,winter_max=w1,summer_min=s0,summer_max=s1,winter_from=11,summer_from=5)
        s.log(db,"week_rules",key,"设置能耗基准",f"{OP} · 冬季 {w0}–{w1}，夏季 {s0}–{s1} kWh/周",OP,stamp(begin,7))
    # Dated archive readings predate the demo's ledger entry. Preserve all existing values, including zero.
    days=dict(db.execute("SELECT day,value FROM power WHERE device_id=? ORDER BY id",(did,)))
    weeks=dict(db.execute("SELECT day,value FROM weekly WHERE device_id=? ORDER BY id",(did,)))
    sample_weeks={r[0] for r in db.execute("SELECT day FROM weekly WHERE device_id=? GROUP BY day HAVING MAX(id)=MAX(CASE WHEN operator='演示数据' THEN id END)",(did,))}
    start=begin
    while start<=until:
        dates=[start+timedelta(days=i) for i in range(7) if start+timedelta(days=i)<=until]
        key=str(start)
        values=[]
        for day in dates:
            ix=day.toordinal()
            weight=(1+.06*math.sin(ix*.33)+.04*math.sin(ix*.07+did*.46)+.018*math.cos(ix*did))
            values.append(weight*[1.02,1.04,1.01,1.06,1.03,.94,.9][day.weekday()])
        avg=load*(1.14 if 5<=start.month<11 else .96)*(1+(did%7-3)*.009)
        # For old demo weeks without any daily record, keep the archived weekly total exact.
        target=weeks.get(key) if key in sample_weeks and len(dates)==7 and all(str(t) not in days for t in dates) else None
        readings=[round(v*(target/sum(values) if target is not None else avg),2) for v in values]
        if target is not None:
            readings[-1]=round(target-sum(readings[:-1]),2)
        imported=[]
        for day,v in zip(dates,readings):
            if str(day) in days:
                continue
            t=stamp(day,0 if day==today else 18)
            pid=s.add(db,"power",device_id=did,group_id=gid,day=str(day),value=v,time=t,operator=OP)
            days[str(day)]=v
            imported.append((pid,str(day),v))
        if imported:
            # A single import event links all original readings in this device/week batch.
            event=f"{OP} · {imported[0][1]} 至 {imported[-1][1]} · {len(imported)} 天 · 日读数 #{imported[0][0]}–#{imported[-1][0]}"
            s.log(db,"power",imported[0][0],"导入日耗电明细",event,OP,t)
        if key not in weeks and len(dates)==7 and dates[-1]<today:
            v=round(sum(days[str(day)] for day in dates),2)
            limits,base,refs=weekly.describe(db,did,start)
            status="偏高" if v>limits["upper"] else "偏低" if v<limits["lower"] else "正常"
            t=stamp(dates[-1],20)
            wid=s.add(db,"weekly",device_id=did,group_id=gid,day=key,value=v,operator=OP,time=t,
                      baseline=base,refs=refs,status=status,**limits)
            s.log(db,"weekly",wid,"导入周能耗",f"{OP} · {key} 至 {dates[-1]} · {v:g} kWh · {status}",OP,t)
            if status=="偏高" and not db.execute("SELECT 1 FROM alerts WHERE device_id=? AND kind=? AND day=?",(did,weekly.KIND,key)).fetchone():
                s.evaluate(db,weekly.KIND,did,gid,key,v,base,limits["upper"],refs,True,OP,t,None,limits)
                alert=s.rows(db,"SELECT * FROM alerts WHERE day=? AND device_id=? AND kind=? AND operator=? AND status=?",
                             key,did,weekly.KIND,OP,s.PENDING)
                if alert:
                    t=stamp(dates[-1],21)
                    a=alert[-1]
                    s.change(db,"alerts",a["id"],review_status="已确认",reviewer=OP,reviewed_at=t,
                             review_note="历史演示 · 已核对每日耗电合计",source=OP)
                    s.state_change(db,a,s.DONE,"历史演示 · 已核对周用电及运行时段",OP,t)
        start+=timedelta(days=7)

def backfill(db,as_of=None):
    first=db.execute("SELECT time FROM wear WHERE device_id=1 AND previous IS NULL AND value=26 ORDER BY id LIMIT 1").fetchone()
    if not first:
        return
    anchor=date.fromisoformat(first[0][:10])+timedelta(days=29)
    today=as_of or date.fromisoformat(s.today())
    if anchor>today:
        return
    catalog={equipment(cat,j)["code"]:(cat,j) for cat in CATALOG for j in range(1,cat[3]+1)}
    for d in s.rows(db,"""SELECT d.*,t.name AS type FROM devices d JOIN groups_ g ON g.id=d.group_id
                        JOIN types t ON g.type_id=t.id ORDER BY d.id"""):
        if d["code"] not in catalog or (d["retired"] and d["id"] not in (40,41)):
            continue
        cat,j=catalog[d["code"]]
        if d["name"]!=equipment(cat,j)["name"] or d["type"]!=cat[0]:
            continue
        if not db.execute("SELECT 1 FROM inspections WHERE device_id=? AND source=?",(d["id"],SOURCE)).fetchone():
            continue
        meters(db,d,cat[0],cat[4],anchor,today)
        faults(db,d,cat[0],anchor)
