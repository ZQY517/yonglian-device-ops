import {type Alert,dt,num,rate} from './data'
import {reviewState} from './model'

const batchSize=3
export function prompts(alerts:Alert[],deviceId:number,batch:number){
  const own=alerts.filter(a=>a.device_id===deviceId)
    .sort((a,b)=>b.time.localeCompare(a.time)||b.id-a.id)
  // Wrap only after visiting all records. Never duplicate an alert within a batch.
  const items=Array.from({length:Math.min(batchSize,own.length)},(_,i)=>own[(batch*batchSize+i)%own.length])
  return {items,canRotate:own.length>batchSize}
}

// Keep the displayed emphasis and the plain text sent to the assistant in sync.
export function alertDetail(a:Alert):[fault:string,label:string,highlight:string,tail:string]{
  const value=num(a.value)
  if(a.kind==='巡检告警'){
    const unit=a.unit?' '+a.unit:''
    return [a.fault_type?a.fault_type+' · ':'',a.metric?a.metric+' ':'',value+unit,'，超出示例上限 '+num(a.threshold)+unit]
  }
  if(a.kind==='周能耗预警'){
    const diff=a.value-a.threshold
    return ['',(a.season||'')+'周用电 '+value+' kWh，',(diff>0?'超上限 ':'低于下限 ')+num(Math.abs(diff))+' kWh','']
  }
  if(a.kind==='耗损告警')return ['','耗损率 ',value+'%','，达到 '+a.threshold+'% 阈值']
  const label=(a.device_id?'用电量':'组均值')+' '+value+' kWh，'
  return a.baseline?['',label+'超出基线 ',rate(a.value-a.baseline,a.baseline),'']:['',label,'高于零基线','']
}

export function alertQuestion(a:Alert,type:string,retired:boolean){
  if(!['排污泵','变压器','消防泵','电梯','高压进线柜'].includes(type))type='其他设备'
  const scope=a.device_id?type+'设备 #'+a.device_id:type+'分组 #'+a.group_id+'（组均值）'
  const limit=a.kind==='周能耗预警'&&a.lower!=null&&a.upper!=null?'周基准范围 '+a.lower+'–'+a.upper+' kWh':
    a.kind==='设备功耗'||a.kind==='分组功耗'?'阈值 '+num(a.threshold,4)+' kWh':''
  const review=reviewState(a)
  const state=a.status+(review?' · '+review:'')
  const period=a.day&&a.day!==a.time.slice(0,10)?(a.kind==='周能耗预警'?'统计周起始日 ':'统计日 ')+a.day:''
  const context=[(a.source==='预置历史样本'?'预置历史样本 · ':'')+scope,'首次触发时间 '+dt(a.time),period,a.kind,alertDetail(a).join(''),limit,state].filter(Boolean).join('，')
  const intro='请分析告警 #'+a.id+'（'+context+'）。'+(retired?'该设备已退役，仅复盘历史处理。':'')
  return intro+'这次告警是什么原因引起的，怎么处理？'+(a.status==='已处理'?'请结合这次的处置和复测记录，说明如何防止复发。':'请结合关联记录区分已确认的原因和待核实的推测，说明风险、排查要点和复核方法。')
}
