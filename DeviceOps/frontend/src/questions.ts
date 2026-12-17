import {type Alert} from './data'
import {reviewState} from './model'

const batchSize=3
export function prompts(alerts:Alert[],deviceId:number,batch:number){
  const own=alerts.filter(a=>a.device_id===deviceId)
    .sort((a,b)=>b.time.localeCompare(a.time)||b.id-a.id)
  // Wrap only after visiting all records. Never duplicate an alert within a batch.
  const items=Array.from({length:Math.min(batchSize,own.length)},(_,i)=>own[(batch*batchSize+i)%own.length])
  return {items,canRotate:own.length>batchSize}
}

export function causeLabel(a:Alert){
  if(a.fault_type)return a.fault_type+'，是什么原因？'
  const value=a.value+' '+(a.unit||'kWh')
  if(a.kind==='耗损告警')return '耗损率达到 '+a.value+'%，是什么原因？'
  if(a.kind==='周能耗预警')return '周用电量 '+value+'，为什么'+(a.value<a.threshold?'低于下限':'超过上限')+'？'
  if(a.kind==='设备功耗')return '日用电量 '+value+'，为什么高于同类基线？'
  if(a.metric)return a.metric+'达到 '+a.value+(a.unit?' '+a.unit:'')+'，为什么超限？'
  return a.kind+'是什么原因引起的？'
}

export function alertQuestion(a:Alert,type:string,retired:boolean,causeTime?:string){
  if(!['排污泵','变压器','消防泵','电梯','高压进线柜'].includes(type))type='其他设备'
  const unit=a.unit||(a.kind==='耗损告警'?'%':'kWh')
  const scope=a.device_id?type+'设备 #'+a.device_id:type+'分组 #'+a.group_id+'（组均值）'
  const subject=[a.kind,a.fault_type,a.metric].filter(Boolean).join(' · ')
  const value=a.value+' '+unit
  const limit=a.kind==='周能耗预警'&&a.lower!=null?'周基准范围 '+a.lower+'–'+a.upper+' kWh':
    '阈值 '+Number(a.threshold.toFixed(4))+' '+unit
  const review=reviewState(a)
  const state=a.status+(review?' · '+review:'')
  const context=(a.source==='演示补录'?'演示补录 · ':'')+scope+'，'+(causeTime||a.day)+'，'+subject+'，'+value+'，'+limit+'，'+state
  const intro='请分析告警 #'+a.id+'（'+context+'）。'+(retired?'该设备已退役，仅复盘历史处理。':'')
  if(causeTime)return intro+'这次告警是什么原因引起的？请结合关联记录说明依据，区分已确认的原因和待核实的推测。'
  return intro+(a.status==='已处理'?'这类问题怎么处理？请结合这次的处置和复测记录，说明如何防止复发。':'这个问题怎么处理？请结合关联记录说明风险、排查要点和复核方法。')
}
