"""Manual weekly totals and seasonal ranges. The week starts on Monday (CST)."""
from datetime import date, timedelta
from statistics import median
import store as s
import json

KIND = '周能耗预警'
DDL = """
CREATE TABLE IF NOT EXISTS week_rules(
 id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES devices(id),
 group_id INTEGER NOT NULL REFERENCES groups_(id), day TEXT NOT NULL,
 winter_from INTEGER NOT NULL, summer_from INTEGER NOT NULL,
 winter_min REAL NOT NULL, winter_max REAL NOT NULL,
 summer_min REAL NOT NULL, summer_max REAL NOT NULL, operator TEXT NOT NULL, time TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS weekly(
 id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES devices(id),
 group_id INTEGER NOT NULL REFERENCES groups_(id), day TEXT NOT NULL, value REAL NOT NULL,
 rule_id INTEGER NOT NULL REFERENCES week_rules(id), season TEXT NOT NULL,
 lower REAL NOT NULL, upper REAL NOT NULL, baseline REAL NOT NULL, refs INTEGER NOT NULL,
 status TEXT NOT NULL, operator TEXT NOT NULL, time TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS weekly_device ON weekly(device_id,day,id);
"""

def initialize(db):
    db.executescript(DDL)
    fields={r[1] for r in db.execute('PRAGMA table_info(alerts)')}
    for k,t in [('lower','REAL'),('upper','REAL'),('rule_id','INTEGER'),('season','TEXT')]:
        if k not in fields:
            db.execute(f'ALTER TABLE alerts ADD COLUMN {k} {t}')

def monday(day):
    return day-timedelta(days=day.weekday())

def energy(value):
    if not 0<=value<=1e9 or value!=round(value,2):
        raise ValueError('用电量须为非负数，最多两位小数')

def rule(db,did,limits,op,t,notify=None):
    d=s.device(db,did)
    for p in ['winter','summer']:
        low,high=limits[p+'_min'],limits[p+'_max']
        energy(low)
        energy(high)
        if low>=high or not 1<=limits[p+'_from']<=12:
            raise ValueError('请检查月份和上下限')
    if limits['winter_from']==limits['summer_from']:
        raise ValueError('冬夏起始月份须不同')
    months=limits.get('transition_months',[])
    if months:
        lo,hi=limits.get('transition_min'),limits.get('transition_max')
        if lo is None or hi is None or lo>=hi:raise ValueError("请检查过渡季范围")
        energy(lo)
        energy(hi)
    limits["transition_months"]=json.dumps(months)
    start=monday(date.fromisoformat(t[:10]))
    key=s.add(db,'week_rules',device_id=did,group_id=d['group_id'],day=start.isoformat(),operator=op,time=t,**limits)
    desc='冬季 {winter_min:g}–{winter_max:g}，夏季 {summer_min:g}–{summer_max:g} kWh/周'.format(**limits)
    s.log(db,'week_rules',key,'设置能耗基准',desc,op,t)
    prev=db.execute('SELECT value FROM weekly WHERE device_id=? AND day=? ORDER BY id DESC LIMIT 1',(did,start.isoformat())).fetchone()
    if prev:
        record(db,did,start,prev[0],op,t,notify,True)
    return key

def record(db,did,day,value,op,t,notify=None,recheck=False):
    energy(value)
    d=s.device(db,did)
    if day>date.fromisoformat(t[:10]) or day<date(1900,1,1):
        raise ValueError('统计日须不晚于今天')
    start=monday(day)
    day=start.isoformat()
    limits,base,refs=describe(db,did,start)
    lower,upper,season=limits['lower'],limits['upper'],limits['season']
    status='偏高' if value>upper else '偏低' if value<lower else '正常'
    prev=db.execute('SELECT 1 FROM weekly WHERE device_id=? AND day=? LIMIT 1',(did,day)).fetchone()
    key=s.add(db,'weekly',device_id=did,group_id=d['group_id'],day=day,value=value,operator=op,time=t,
              status=status,baseline=base,refs=refs,**limits)
    action='按新基准复算' if recheck else '修正周能耗' if prev else '录入周能耗'
    s.log(db,'weekly',key,action,f"{day} 至 {start+timedelta(days=6)} · {value:g} kWh · {season} · {status}",op,t)
    s.evaluate(db,KIND,did,d['group_id'],day,value,base,upper,refs,status=='偏高',op,t,notify,limits)
    return s.get(db,'weekly',key)

def describe(db,did,start):
    day=start.isoformat()
    rules=s.rows(db,'SELECT * FROM week_rules WHERE device_id=? ORDER BY id',did)
    if not rules:
        raise ValueError('请先设置冬夏季周能耗基准')
    selected=next((r for r in reversed(rules) if r['day']<=day),rules[0])
    is_winter=(start.month-selected['winter_from'])%12 < (selected['summer_from']-selected['winter_from'])%12
    season='冬季' if is_winter else '夏季'
    prefix='winter' if is_winter else 'summer'
    if start.month in json.loads(selected.get("transition_months") or "[]"):
        season,prefix="过渡季","transition"
    lower,upper=selected[prefix+'_min'],selected[prefix+'_max']
    samples=s.rows(db,"""SELECT value FROM weekly WHERE id IN (
      SELECT MAX(id) FROM weekly WHERE device_id=? AND day>=? AND day<? GROUP BY day)
      AND status='正常' AND season=? AND rule_id=?""",did,(start-timedelta(weeks=4)).isoformat(),day,season,selected['id'])
    base=round(median(r['value'] for r in samples) if samples else (lower+upper)/2,3)
    return dict(lower=lower,upper=upper,rule_id=selected['id'],season=season),base,len(samples)

def sample(db):
    d=db.execute("SELECT id FROM devices WHERE code='PWB-001' AND retired=0").fetchone()
    if not d or db.execute('SELECT 1 FROM week_rules LIMIT 1').fetchone():
        return
    start=monday(date.fromisoformat(s.today()))
    offsets=[0,6,17,54,-4,12,-7,15,-7,19,2,-12,9,12,-8,17,-12,3,14,-2,-9,5,14,-10,7,-12,17]
    who='演示数据'
    rule(db,d[0],dict(winter_from=11,summer_from=5,winter_min=170,winter_max=230,summer_min=220,summer_max=280),
         who,(start-timedelta(weeks=26)).isoformat()+'T17:00:00+08:00')
    for i in range(26,0,-1):
        day=start-timedelta(weeks=i)
        value=(250 if 5<=day.month<11 else 200)+offsets[i]
        when=(day+timedelta(days=6)).isoformat()
        record(db,d[0],day,value,who,when+'T17:00:00+08:00')
        if i==3:
            a=s.rows(db,'SELECT * FROM alerts WHERE kind=? AND device_id=? AND day=?',KIND,d[0],day.isoformat())[0]
            s.state_change(db,a,s.DONE,'示例 · 复核当周延时运行记录，已恢复正常排班',who,when+'T18:00:00+08:00')
