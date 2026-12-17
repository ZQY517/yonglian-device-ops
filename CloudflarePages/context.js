import {latest,analyze,now,sorted} from './engine.js'
import {ledger} from './read.js'
import {latestWeeks} from './src/weekly-model.js'

// Only these formatted, typed fields may leave the database boundary.
// Free-text notes, names, exact locations and previous conversations stay in the app.
export function deviceFacts(db,id,alertId){
  const d=db.devices.find(x=>x.id===id&&!x.retired)
  if(!d)return null
  const group=db.groups.find(g=>g.id===d.group_id)
  const name=db.types.find(t=>t.id===group.type_id)?.name
  const type=['排污泵','消防泵','电梯','变压器','高压进线柜'].includes(name)?name:'其他设备'
  const time=now(),info=ledger(db,d,time.slice(0,10))
  const related=r=>r.device_id===id||(r.device_id==null&&r.group_id===group.id)
  const scope=r=>r.device_id?'本机':'同组'
  const recent=(list,n)=>[...list].sort((a,b)=>b.day.localeCompare(a.day)).slice(0,n)
  const alerts=sorted(db.alerts.filter(related)),repairs=sorted(db.repairs.filter(related))
  const checks=sorted(db.inspections.filter(related))
  const focus=alerts.find(r=>r.id===alertId)
  if(alertId&&!focus)return null
  const all=[...latest(db).values()]
  const days=recent(all.filter(r=>r.device_id===id),7)
  const weeks=recent(latestWeeks(db,id).values(),4)
  const rows=[]
  const add=(label,detail)=>rows.push({label,detail})
  const brief=(label,list,format)=>add(label,list.map(format).join('；')||'暂无记录')
  add('运行档案',type+' · 设备 #'+id+' · 分组 #'+group.id+' · '+info.operating_state+' · 耗损率 '+(d.wear==null?'未录入':d.wear+'%')+'（阈值 70%）')
  add('健康评估',info.health_score!=null?info.assessed_at.slice(0,10)+' · '+info.health_score+' 分 · '+info.health_grade:
    info.operating_state==='运行'?'暂无评分':'当前非运行，暂停评分')
  const alert=r=>scope(r)+' #'+r.id+' '+r.kind+' · '+r.day+' · '+r.value+(r.kind==='耗损告警'?'%':' kWh')+'，阈值 '+r.threshold+' · '+r.status+(r.review_status?' / '+r.review_status:'')
  if(focus)add('关联告警',alert(focus))
  add('未结事项','本机及同组告警 '+alerts.filter(r=>r.status!=='已处理').length+' 条，未闭环工单 '+repairs.filter(r=>r.status!=='已完成').length+' 张')
  brief('最近告警',alerts.slice(0,3),alert)
  brief('维修记录',repairs.slice(0,3),r=>scope(r)+' WX-'+r.id+' · '+r.time.slice(0,10)+' · '+r.status+(r.due?' · 期限 '+r.due:''))
  brief('巡检记录',checks.slice(0,3),r=>scope(r)+' #'+r.id+' · '+r.time.slice(0,10)+' · '+r.result)
  brief('周能耗',weeks,r=>r.day+' 起 '+r.value+' kWh · '+r.season+' '+r.lower+'–'+r.upper+' · '+r.status)
  brief('日耗电量',days,r=>r.day+' · '+r.value+' kWh')
  if(days.length){
    const day=days[0].day
    const match=analyze(db,all.filter(r=>r.day===day)).find(r=>r.device_id===id)
    if(match)add('同类日对比',day+' · '+match.refs+' 台参照 · '+(match.baseline==null?'样本不足':'中位数 '+match.baseline+' kWh · 阈值 '+Number(match.threshold.toFixed(4))+' kWh · '+match.status))
  }
  return {time,rows}
}
