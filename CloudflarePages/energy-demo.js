import {weekInfo,judgment,monday,shift} from './src/weekly-model.js'
import {mergeInspectionDemo} from './inspection-demo.js'
import {categories,mutate} from './engine.js'

export function mergeExperiences(db,fixture){
  for(const row of fixture.care||[]){
    if(row.event!=='自有经验')continue
    const {type,direction,feature}=row.payload
    if(db.care?.some(r=>r.event===row.event&&r.payload.type===type&&r.payload.direction===direction&&r.payload.feature===feature))continue
    mutate(db,'care',{...row,role:'管理员'},row.time)
  }
}

// For already-initialized offline demos only. Never overwrite entries made in this browser.
export function upgradeDemo(db,fixture){
  const old=mergeInspectionDemo(db,fixture)
  const refs=new Map(fixture.devices.map(d=>[d.id,d]))
  const eligible=new Set(db.devices.filter(d=>{
    const ref=refs.get(d.id)
    return ref&&ref.name===d.name&&ref.code===d.code&&ref.group_id===d.group_id&&!!ref.retired===!!d.retired
  }).map(d=>d.id))
  const changes={},batch=new Map()
  const fixtureDays=new Set(fixture.power.map(p=>p.id+'-'+p.day+'-'+p.device_id+'-'+p.value))
  const customizedWeeks=new Set(db.power.filter(p=>p.operator!=='演示补录'&&!fixtureDays.has(p.id+'-'+p.day+'-'+p.device_id+'-'+p.value)).map(p=>p.device_id+'-'+monday(p.day)))
  const faultChecks=new Set(fixture.alerts.filter(a=>a.fault_type).flatMap(a=>[a.inspection_id,a.recheck_id]))
  const imported=new Set(db.alerts.filter(a=>a.fault_type).map(a=>a.device_id))
  for(const k of ['week_rules','power','weekly','inspections','alerts']){
    const ids=changes[k]=new Map()
    const present=new Set(db[k].map(r=>k==='week_rules'?r.device_id:r.device_id+'-'+r.day))
    for(const row of fixture[k]){
      const did=row.device_id
      if(!eligible.has(did))continue
      const key=did+'-'+row.day
      const next={...row,id:db[k].length+1}
      if(k==='inspections'||k==='alerts'){
        if(imported.has(did)||(k==='alerts'?!row.fault_type:!faultChecks.has(row.id)))continue
        if(k==='alerts'){
          next.inspection_id=changes.inspections.get(row.inspection_id)?.id
          next.recheck_id=changes.inspections.get(row.recheck_id)?.id
          if(!next.inspection_id||!next.recheck_id)throw Error('缺少对应复测记录')
        }
      }else{
        if(row.operator!=='演示补录'||present.has(k==='week_rules'?did:key))continue
        if(k==='weekly'){
          const info=weekInfo(db,did,row.day)
          if(!info)continue
          if(customizedWeeks.has(key))continue
          Object.assign(next,info,{status:judgment(row.value,info)})
        }
        if(k==='power'){
          const group=did+'-'+monday(row.day)
          if(!batch.has(group))batch.set(group,[])
          batch.get(group).push(next)
        }
      }
      db[k].push(next)
      ids.set(row.id,next)
    }
  }
  const keys=Object.fromEntries(Object.keys(changes).map(k=>[categories[k],k]))
  for(const event of fixture.history){
    const k=keys[event.category]
    if(!k)continue
    const item=changes[k].get(event.record_id)
    if(!item&&k!=='power')continue
    let next=item,detail=event.detail
    if(k==='power'){
      if(event.action!=='导入日耗电明细')continue
      const list=batch.get(event.device_id+'-'+monday(event.day))
      if(!list)continue
      next=list[0]
      detail='演示补录 · '+next.day+' 起 '+list.length+' 天 · 日读数 #'+next.id+'–#'+list[list.length-1].id
    }
    if(k==='weekly')detail='演示补录 · '+next.day+' 当周 '+next.value+' kWh · '+next.status
    const snapshot={...event.snapshot,...next}
    if(k==='alerts'&&event.action==='触发告警'){
      Object.assign(snapshot,event.snapshot,{id:next.id,inspection_id:next.inspection_id})
      for(const name of ['cause','recheck_id','handler','handled_at','verified_value'])delete snapshot[name]
    }
    db.history.push({...event,id:(db.eventOffset||0)+db.history.length+1,record_id:next.id,snapshot,detail,day:k==='power'?next.day:event.day})
  }
  return old+Object.values(changes).reduce((n,ids)=>n+ids.size,0)
}
