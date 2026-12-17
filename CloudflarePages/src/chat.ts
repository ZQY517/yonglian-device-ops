import {service,standalone} from './service'

export type Quota={enabled:boolean,model:string,day:string,daily:number,minute:number,used:number}
export type Facts={time:string,rows:{label:string,detail:string}[]}
export type Turn={
  question:string,source?:string,facts?:Facts,queryMs?:number,model?:string,ms?:number,
  reason?:string,answer?:string,stage:'query'|'records'|'model'|'done'
}
type Update={stage:Turn['stage'],facts?:Facts,quota?:Quota,source?:string,answer?:string,reason?:string}
export const reasons:Record<string,string>={
  static:'纯静态版仅在本机查询',disabled:'本站暂未启用在线模型',
  daily:'今日全站额度已用完，北京时间零点恢复',minute:'当前网络提问较频繁，请稍后再试',
  balance:'模型平台可用余额不足',parameters:'模型未接受本轮请求',model:'当前模型暂不可用',
  auth:'模型授权未通过，请管理员检查密钥或权限',provider:'模型服务暂时不可用',
  overload:'模型服务繁忙或额度不足',empty:'模型未返回完整答复',quota:'额度校验失败，已暂停调用',
  offline:'查询未完成，请检查连接后重试',invalid:'设备或告警已变化，请重新选择设备'
}
export function localAnswer(f:Facts,question:string){
  let topics=['运行档案','健康评估','未结事项']
  if(/用电|基准|能耗|功耗|耗电/.test(question))topics=['周能耗','日耗电量','同类日对比']
  else if(/工单|告警|维修|复核|巡检/.test(question))topics=['关联告警','未结事项','最近告警','维修记录','巡检记录']
  else if(/异响|声音|撞击|振动|刮擦|电流|流量|水位|跳闸|温升/.test(question))topics=['运行档案','最近告警','巡检记录']
  const evidence=f.rows.flatMap(({label,detail},i)=>topics.includes(label)?
    ['['+(i+1)+'] '+label+'　'+detail.split('；').slice(0,label==='周能耗'?4:1).join('；')]:[])
  return evidence.join('\n')+'\n仅依据已录入记录，现场情况需由专业人员复核。'
}

export async function askDevice(device_id:number,alert_id:number|undefined,turns:Turn[],question:string,
  signal:AbortSignal,progress:(t:Turn,quota?:Quota)=>void){
  const start=performance.now()
  const turn:Turn={question,stage:'query'}
  const receive=(update:Update)=>{
    if(turn.stage==='done')return
    const ms=Math.round(performance.now()-start)
    turn.stage=update.stage
    if(update.facts)Object.assign(turn,{facts:update.facts,source:update.source,queryMs:ms})
    if(update.stage==='model')turn.model=update.quota?.model
    if(update.stage==='done'){
      turn.ms=ms
      turn.reason=update.reason
      turn.answer=update.answer||(turn.facts?localAnswer(turn.facts,question):'')
    }
    progress({...turn},update.quota)
  }
  try{
    if(standalone){
      const facts=await service<Facts>('ai/context?id='+device_id+'&alert='+(alert_id||0))
      if(facts)receive({stage:'records',facts,source:'本机 IndexedDB'})
      receive({stage:'done',reason:facts?'static':'invalid'})
      return
    }
    const history=turns.filter(t=>t.answer).slice(-3).map(t=>({q:t.question,a:t.answer!.slice(0,400)}))
    const response=await fetch('/api/ai/consult',{method:'POST',signal,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({device_id,alert_id,question,history})})
    if(!response.ok||!response.body){receive({stage:'done',reason:response.status===400?'invalid':'offline'});return}
    const reader=response.body.getReader(),decoder=new TextDecoder()
    let buffer=''
    while(true){
      const {value,done}=await reader.read()
      buffer+=decoder.decode(value,{stream:!done})
      const lines=buffer.split('\n')
      buffer=lines.pop()!
      for(const line of lines)if(line.trim())receive(JSON.parse(line))
      if(done)break
    }
    if(buffer.trim())receive(JSON.parse(buffer))
  }catch{ /* Keep any facts already received if the provider connection drops. */ }
  if(turn.stage!=='done')receive({stage:'done',reason:turn.model?'provider':'offline'})
}
