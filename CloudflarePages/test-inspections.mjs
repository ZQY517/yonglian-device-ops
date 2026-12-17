// Run after npm run build:static. Only repository fixtures are used.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {mergeInspectionDemo,inspectionSource} from './inspection-demo.js'
import {deviceFacts,queryPlan} from './context.js'
import {query} from './read.js'
import {mutate} from './engine.js'
const fixture=JSON.parse(fs.readFileSync('site/demo.json','utf8'))
const guides=JSON.parse(fs.readFileSync('src/inspection-standards.json','utf8'))
assert.deepEqual(guides.map(g=>g.type).sort(),fixture.types.map(t=>t.name).sort())
for(const {id,name} of fixture.types){
  const guide=guides.find(g=>g.type===name)
  assert.ok(guide.safety.trim()&&guide.items.length>0)
  assert.equal(new Set(guide.items.map(i=>i.title)).size,guide.items.length)
  const examples={}
  for(const item of guide.items){
    for(const key of ['title','normal','method','action'])assert.ok(item[key].trim())
    Object.assign(examples,item.examples)
  }
  const groups=fixture.groups.filter(g=>g.type_id===id).map(g=>g.id)
  const rows=fixture.alerts.filter(a=>a.kind==='巡检告警'&&groups.includes(a.group_id))
  assert.deepEqual(examples,Object.fromEntries(rows.map(a=>[a.metric,a.threshold+' '+a.unit])),name)
}
console.log('PASS inspection standards and example limits for all device types')
const db=structuredClone(fixture)
const extra=new Set(fixture.alerts.filter(a=>a.fault_type).flatMap(a=>[a.inspection_id,a.recheck_id]))
fixture.inspections=fixture.inspections.filter(r=>!extra.has(r.id))
fixture.alerts=fixture.alerts.filter(r=>!r.fault_type)
fixture.history=fixture.history.filter(r=>r.operator!=='演示补录'&&!r.snapshot?.fault_type&&!(r.category==='巡检'&&extra.has(r.record_id)))
db.history=structuredClone(fixture.history)
const sample=r=>(r.source||r.snapshot?.source)===inspectionSource
for(const k of ['alerts','history','inspections'])db[k]=db[k].filter(r=>!sample(r))
// Simulate a previous installation with extra checks and alerts and a different last id.
mutate(db,'inspections',{device_id:2,group_id:1,result:'正常',operator:'人工',note:'原始记录'},fixture.devices[0].created)
mutate(db,'wear',{device_id:2,value:77,operator:'人工',role:'管理员'},fixture.devices[0].created)
const before=structuredClone(db)
assert.equal(mergeInspectionDemo(db,fixture),48)
assert.equal(mergeInspectionDemo(db,fixture),0)
for(const k of ['inspections','alerts','history']){
  assert.deepEqual(before[k],db[k].slice(0,before[k].length))
  assert.ok(db[k].every((x,i)=>x.id===i+1))
}
assert.deepEqual(db.devices,before.devices)
assert.equal(db.alerts.filter(sample).length,48)
assert.equal(db.inspections.filter(sample).length,240)
assert.equal(db.history.filter(sample).length,336)
for(const d of db.devices){
  const checks=db.inspections.filter(r=>sample(r)&&r.device_id===d.id)
  assert.equal(checks.length,5)
  const retirement=db.history.find(r=>r.action==='设备退役'&&r.device_id===d.id)
  assert.ok(checks.every(r=>r.time>=d.created&&(!retirement||r.time<retirement.time)))
  const a=db.alerts.find(r=>sample(r)&&r.device_id===d.id)
  const trigger=db.inspections[a.inspection_id-1],review=db.inspections[a.recheck_id-1]
  assert.equal(trigger.id,checks[1].id)
  assert.equal(review.id,checks[2].id)
  assert.equal(a.verified_value,review.value)
  assert.equal(a.time,trigger.time)
  assert.equal(a.handled_at,review.time)
  assert.ok(trigger.value>a.threshold&&review.value<=a.threshold&&a.status==='已处理'&&!a.is_above)
  const h=query(db,'history',new URLSearchParams({device_id:d.id,kind:'巡检告警'}))
  assert.equal(h.total,2)
  assert.equal(h.items[0].snapshot.recheck_id,review.id)
  assert.equal(h.items[1].snapshot.status,'待处理')
  if(d.retired)continue
  const facts=deviceFacts(db,d.id,null,queryPlan({question:'这台设备的巡检和告警明细'}))
  assert.ok(facts.rows.every(r=>r.detail.startsWith('本机')))
  assert.ok(facts.rows.some(r=>r.detail.includes(a.cause)&&r.detail.includes(a.unit)))
  assert.ok(facts.rows.some(r=>r.detail.includes(trigger.note)))
  assert.ok(facts.rows.some(r=>r.detail.includes('预置历史样本')))
  assert.ok(facts.rows.every(r=>!r.detail.includes('演示')))
  assert.ok(!JSON.stringify(facts).includes('原始记录'))
  const pending=deviceFacts(db,d.id,null,queryPlan({question:'本机未结告警'}))
  assert.ok(!pending.rows.some(r=>r.detail.includes(a.cause)))
}
for(const k of ['inspections','alerts']){
  const csv=query(db,'export',new URLSearchParams({table:k,fmt:'csv'}))
  assert.ok(csv.includes('演示补录')&&csv.includes('metric'))
}
console.log('PASS 48 assets, 240 checks, 48 closed alerts, 336 snapshots, AI scope, upgrade and export')
