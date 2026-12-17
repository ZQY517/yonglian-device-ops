// Build the static fixture first. No production access is required.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {series,windowFor} from './src/energy-series.js'
import {query} from './read.js'
import {mutate} from './engine.js'
import {mergeExperiences,upgradeDemo} from './energy-demo.js'
import {queryPlan,deviceFacts} from './context.js'

const db=JSON.parse(fs.readFileSync('site/demo.json','utf8'))
const examples=db.care.filter(r=>r.event==='自有经验')
for(const type of db.types)for(const direction of ['偏高','偏低']){
  assert.ok(examples.some(r=>r.payload.type===type.name&&r.payload.direction===direction))
}
const archive={care:[],history:[],eventOffset:0}
mutate(archive,'care',{...examples[0],role:'管理员',operator:'人工',payload:{...examples[0].payload,advice:'保留这条经验'}},examples[0].time)
mergeExperiences(archive,db)
mergeExperiences(archive,db)
assert.equal(archive.care.length,examples.length)
assert.equal(archive.care[0].payload.advice,'保留这条经验')
assert.deepEqual(archive.history.map(e=>e.snapshot),archive.care)
assert.ok(query(archive,'export',new URLSearchParams('table=care&fmt=csv'),'').includes(examples.at(-1).payload.feature))
const state=query(db,'state',new URLSearchParams())
state.today='2026-12-17'
const all=db.alerts.filter(a=>a.fault_type)
assert.equal(new Set(all.map(a=>a.fault_type)).size,20)
assert.equal(all.length,144)
for(const d of db.devices){
  const id=d.id
  assert.ok(Object.keys(state.daily[id]).length>=330)
  assert.ok(db.week_rules.some(r=>r.device_id===id))
  assert.ok(db.weekly.filter(r=>r.device_id===id).length>=47)
  assert.equal(new Set(all.filter(a=>a.device_id===id).map(a=>a.fault_type)).size,3)
  const anchor=d.retired?'2026-11-17':'2026-12-17'
  for(const view of ['周','季度','年度']){
    const r=series(state,id,anchor,view)
    const days=r.points.reduce((sum,p)=>sum+p.days,0)
    assert.equal(r.days,days)
    assert.ok(Math.abs(r.value-r.points.reduce((sum,p)=>sum+(p.row?.value||0),0))<.00001)
    assert.equal(r.points[0].day,r.start)
    assert.equal(r.points.at(-1).end,r.end)
    if(view==='周')assert.equal(r.points.length,7)
    if(view==='年度')assert.equal(r.points.length,12)
  }
  for(const a of all.filter(x=>x.device_id===id)){
    assert.equal(a.status,'已处理')
    assert.equal(db.inspections[a.inspection_id-1].value,a.value)
    assert.equal(db.inspections[a.recheck_id-1].value,a.verified_value)
    const facts=deviceFacts(db,id,a.id,queryPlan({question:'这个告警怎么处理？'}))
    assert.ok(facts.rows[0].detail.includes(a.fault_type))
    assert.ok(facts.rows[0].detail.includes(a.cause))
  }
}
assert.equal(windowFor('2027-01-01','周').start,'2026-12-28')
assert.equal(windowFor('2024-02-29','季度').end,'2024-03-31')
const sample={...state,today:'2026-04-02',daily:{1:{'2026-03-31':100,'2026-04-01':0,'2026-04-02':2,'2026-04-03':500}}}
assert.equal(series(sample,1,'2026-04-01','季度').value,2)
assert.equal(series(sample,1,'2026-04-01','季度').days,2)
assert.equal(series(sample,1,'2026-04-01','周').value,102)
const date='2026-12-17T18:00:00+08:00'
const form={device_id:1,operator:'测试',value:200,values:{1:7},week_start:'2026-12-14'}
for(const route of ['power','weekly'])for(const day of ['2026-12-13','2026-12-21','2026-12-18']){
  assert.throws(()=>mutate(db,route,{...form,day},date))
}
const older=structuredClone(db)
const ids=new Set(all.flatMap(a=>[a.inspection_id,a.recheck_id]))
older.inspections=older.inspections.filter(r=>!ids.has(r.id))
older.alerts=older.alerts.filter(a=>!a.fault_type)
older.history=older.history.filter(e=>e.operator!=='演示补录'&&!e.snapshot.fault_type&&!(e.category==='巡检'&&ids.has(e.record_id)))
for(const k of ['power','week_rules','weekly'])older[k]=older[k].filter(r=>r.operator!=='演示补录')
mutate(older,'power',{operator:'测试',day:'2026-04-20',values:{2:0}},date)
assert.ok(upgradeDemo(older,db)>0)
assert.equal(upgradeDemo(older,db),0)
assert.equal(query(older,'state',new URLSearchParams()).daily[2]['2026-04-20'],0)
for(const table of ['history','alerts','inspections','power','weekly','week_rules'])assert.ok(older[table].every((r,i)=>r.id===i+1),table)
assert.equal(older.alerts.filter(a=>a.fault_type).length,144)
for(const a of older.alerts.filter(a=>a.fault_type)){
  const logs=older.history.filter(e=>e.category==='告警'&&e.record_id===a.id)
  assert.equal(logs.length,2)
  assert.equal(logs[0].snapshot.status,'待处理')
  assert.equal(logs[1].snapshot.recheck_id,a.recheck_id)
}
mutate(db,'power',{day:'2026-12-15',operator:'测试',week_start:form.week_start,values:{1:0}},date)
assert.equal(query(db,'state',new URLSearchParams()).daily[1]['2026-12-15'],0)
console.log('PASS calendars, latest reading, day limits, 48 ledgers, 144 faults, offline upgrades and AI source')
