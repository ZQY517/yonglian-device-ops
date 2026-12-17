"""Synthetic inspection history for the original 48 demo assets only. No live actions."""
from datetime import datetime, timedelta
import store as s
from sample import CATALOG, equipment

SOURCE = "演示补录"
KIND = "巡检告警"

# Metric, unit, typical value, demo limit, abnormal value, variation, observation, cause, resolution.
# These limits are example inspection settings, not manufacturer specifications.
PROFILES = {
    "排污泵": [
        ("泵体振动", "mm/s", 2.4, 4.5, 5.6, .1, "低水位时出现间歇碎石声，出水不稳", "浮球停泵位置偏低，吸入口卷气", "专业人员校正浮球位置，复测无异响、出水稳定"),
        ("排空用时", "min", 7, 12, 16, 1, "同一液位区间排空时间延长，出口流量下降", "进水格栅附着纤维杂物", "清理进水格栅，核对排水周期"),
        ("启停频次", "次/h", 4, 8, 11, 1, "停泵后液位回升，出口管路有撞击声", "止回阀密封不严导致回流", "检修止回阀并复查停泵回流情况"),
        ("运行电流", "A", 3.1, 4, 4.7, .1, "泵体间歇刮擦，电流波动且出水减弱", "叶轮缠绕纤维，转动阻力增大", "检修人员清除缠绕物并核对叶轮间隙，流量恢复"),
        ("轴承温度", "°C", 49, 70, 76, 1, "轴承侧持续啸叫，温升明显", "轴承磨损，机械密封检查未见渗漏", "检修人员更换轴承并复核密封，啸叫消失"),
    ],
    "变压器": [
        ("绕组最高温度", "°C", 71, 100, 108, 1, "温控显示偏高，冷却风机出风弱", "冷却风道积尘，散热受阻", "电气维保人员清理风道并复核温控联动"),
        ("三相电流不平衡率", "%", 5, 15, 19, .5, "低压侧三相负荷差异增大", "单相负载分配不均", "电气维保人员调整负荷分配，复测三相电流"),
        ("配电室温度", "°C", 26, 35, 38, .5, "室内积热，排风口风量偏小", "排风机皮带松弛", "修复通风系统，复查室温与绕组温升"),
    ],
    "消防泵": [
        ("试泵振动", "mm/s", 2.1, 4.5, 5.4, .1, "例行试泵时底座振动明显", "泵组底座固定件松动", "消防维保单位复紧底座并复核对中，试泵通过"),
        ("试泵建压用时", "s", 8, 15, 20, 1, "出口压力上升偏慢，试验回路流量不稳", "试验回路阀门反馈异常", "消防维保单位修复阀门并验证联动与建压时间"),
        ("电机轴承温度", "°C", 47, 70, 76, 1, "试泵中电机端温升偏高，伴连续异声", "电机端轴承磨损", "消防维保单位更换轴承，试泵复核温升与控制状态"),
    ],
    "电梯": [
        ("平层偏差绝对值", "mm", 3, 10, 14, 1, "一层停靠后轿厢地坎高于层门地坎", "平层感应器位置偏移", "有资质的电梯维保单位校正平层感应器，各层复测合格"),
        ("关门用时", "s", 3.2, 6, 7.5, .1, "关门末段迟滞，门机有摩擦声", "层门导槽内积有杂物", "电梯维保单位清理导槽，复核门锁与防夹功能"),
    ],
    "高压进线柜": [
        ("接点相间温差", "°C", 4, 15, 22, 1, "红外巡检记录显示 B 相接点局部温升", "接点接触不良，局部电阻偏大", "持证电气人员按工作票检修接点，复核同负荷温差"),
        ("柜内相对湿度", "%RH", 48, 75, 82, 1, "柜内湿度示值偏高，加热指示异常", "防凝露加热器控制回路故障", "持证电气人员修复防凝露回路，复核湿度和加热指示"),
    ],
}

def routine(name, i):
    return {
        "排污泵": f"集水井液位 {0.9+i*.04:.2f} m，出水 {13.6+i*.2:.1f} m³/h。浮球动作正常，泵体无异响，止回阀无回流",
        "变压器": f"低压侧线电压 {396+i} V，负载率 {51+i*2}%。冷却风机与温控显示正常，无异常气味",
        "消防泵": f"试泵出口压力 {0.59+i*.005:.2f} MPa。主备切换和反馈正常，泵体无渗漏，已恢复自动待命",
        "电梯": f"抽查 {i+2} 层与首层。平层平稳，开关门、光幕与紧急对讲检查正常",
        "高压进线柜": f"进线电压 {9.98+i*.02:.2f} kV。保护指示正常，柜体外观完好，无放电声或凝露",
    }[name]

def initialize(db):
    for table, columns in {
        "inspections": dict(source="TEXT", phase="TEXT", metric="TEXT", unit="TEXT", value="REAL"),
        "alerts": dict(source="TEXT", fault_type="TEXT", metric="TEXT", unit="TEXT", cause="TEXT", inspection_id="INTEGER",
                       recheck_id="INTEGER", verified_value="REAL"),
    }.items():
        current = {r[1] for r in db.execute(f"PRAGMA table_info({table})")}
        for name, typ in columns.items():
            if name not in current:
                db.execute(f"ALTER TABLE {table} ADD COLUMN {name} {typ}")

def backfill(db):
    # The original first wear reading was 29 days before the fixture reference date.
    marker = db.execute("""SELECT time FROM wear WHERE device_id=1 AND value=26 AND previous IS NULL
                            ORDER BY id LIMIT 1""").fetchone()
    if not marker or not db.execute("SELECT 1 FROM alerts WHERE delivery='演示数据' LIMIT 1").fetchone():
        return
    anchor = datetime.fromisoformat(marker[0]) + timedelta(days=29)
    if anchor.date() > datetime.now(s.CST).date():
        return
    catalog = {equipment(cat,j)["code"]: (cat,j) for cat in CATALOG for j in range(1,cat[3]+1)}
    staff = ("演示·王磊", "演示·周宁", "演示·林晓", "演示·陈明")
    for d in s.rows(db, """SELECT d.*,t.name AS type FROM devices d JOIN groups_ g ON g.id=d.group_id
                            JOIN types t ON g.type_id=t.id ORDER BY d.id"""):
        if d["code"] not in catalog:
            continue
        cat, j = catalog[d["code"]]
        name, did = cat[0], d["id"]
        if (d["type"] != name or d["name"] != equipment(cat,j)["name"] or
                db.execute("SELECT 1 FROM inspections WHERE device_id=? AND source=?", (did,SOURCE)).fetchone()):
            continue
        retired = d["retired"]
        if retired and did not in (40,41):
            continue
        first, incident, follow, recent = ((32,31,30,29) if retired else
                                          (26, 11+did%10, 5+did%4, 1+did%3))
        def stamp(offset,hour):
            return (anchor-timedelta(days=offset)).replace(hour=hour,minute=(did*7)%60,
                        second=0,microsecond=0).isoformat()
        if stamp(first,8) < d["created"]:
            continue
        profiles = PROFILES[name]
        metric, unit, base, limit, high, step, symptom, cause, fix = profiles[(j-1)%len(profiles)]
        def scaled(v, n):
            return round(v+step*n,2)
        def measurement(v):
            return f"{metric} {v:g} {unit}"
        def inspect(phase, value, note, time, person, abnormal=False):
            text = f"{measurement(value)}。{note}"
            key = s.add(db, "inspections", **target, result="异常" if abnormal else "正常", phase=phase,
                        value=value, note=text, time=time, operator=person)
            s.log(db, "inspections", key, phase, f"{SOURCE} · {text}", person, time)
            return key
        op, reviewer = staff[did%4], staff[(did+1)%4]
        target = dict(device_id=did, group_id=d["group_id"], metric=metric, unit=unit, source=SOURCE)
        normal = scaled(base, (did+1)%3-1)
        abnormal = scaled(high, did%4)
        verified = scaled(base, did%3-1)
        inspect("例行巡检", normal, routine(name,did%8), stamp(first,8), op)
        t, end = stamp(incident,9), stamp(incident,16)
        iid = inspect("专项排查", abnormal, symptom, t, op, True)
        aid = s.add(db, "alerts", **target, kind=KIND, day=t[:10], value=abnormal, baseline=normal,
                    threshold=limit, refs=1, status=s.PENDING, is_above=1, inspection_id=iid,
                    operator=op, time=t, delivery="演示数据")
        s.log(db, "alerts", aid, "触发告警", f"{SOURCE} · {measurement(abnormal)}，超过示例上限 {limit:g} {unit}。{symptom}", op, t)
        rid = inspect("整改复测", verified, fix, end, reviewer)
        resolution = f"{fix}。复测{measurement(verified)}，已回到示例上限以内"
        s.change(db, "alerts", aid, status=s.DONE, is_above=0, cause=cause, recheck_id=rid,
                 verified_value=verified, handler=reviewer, handled_at=end, resolution=resolution)
        s.log(db, "alerts", aid, "复测关闭", f"{SOURCE} · {cause}。{resolution}", reviewer, end)
        inspect("跟踪巡检", scaled(base, 1-did%3), routine(name,(did+3)%8), stamp(follow,10), reviewer)
        inspect("例行巡检", scaled(base, (did+2)%3-1), routine(name,(did+5)%8), stamp(recent,14), staff[(did+2)%4])
