// Carry only curated rows across to an existing demo, preserving any extra manual records.
export const inspectionSource='演示补录'
export function mergeInspectionDemo(db,fixture){
  const sample=new Map(fixture.devices.map(d=>[d.id,d]))
  const covered=new Set(db.inspections.filter(r=>r.source===inspectionSource).map(r=>r.device_id))
  const eligible=new Set(db.devices.filter(d=>{
    const ref=sample.get(d.id)
    return ref&&!covered.has(d.id)&&ref.code===d.code&&ref.name===d.name&&ref.group_id===d.group_id&&
      (!d.retired||ref.retired)&&fixture.inspections.every(r=>r.device_id!==d.id||r.source!==inspectionSource||r.time>=d.created)
  }).map(d=>d.id))
  const additionalChecks = new Set(fixture.alerts.filter(a=>a.fault_type).flatMap(a=>[a.inspection_id,a.recheck_id]))
  const ids={inspections:new Map(),alerts:new Map()}
  function remap(r){
    const row={...r}
    for(const key of ['inspection_id','recheck_id'])if(row[key]){
      row[key]=ids.inspections.get(row[key])
      if(!row[key])throw Error('巡检关联缺失')
    }
    return row
  }
  for(const table of ['inspections','alerts']){
    for(const r of fixture[table]){
      if(r.source!==inspectionSource||!eligible.has(r.device_id))continue
      if(table==='inspections'?additionalChecks.has(r.id):r.kind!=='巡检告警'||r.fault_type)continue
      const id=db[table].length+1
      ids[table].set(r.id,id)
      db[table].push({...remap(r),id})
    }
  }
  for(const e of fixture.history){
    if(e.snapshot?.source!==inspectionSource||!eligible.has(e.device_id))continue
    const record_id=ids[e.category==='巡检'?'inspections':'alerts'].get(e.record_id)
    if(!['巡检','告警'].includes(e.category)||!record_id)continue
    db.history.push({...e,id:(db.eventOffset||0)+db.history.length+1,record_id,snapshot:{...remap(e.snapshot),id:record_id}})
  }
  return ids.alerts.size
}
