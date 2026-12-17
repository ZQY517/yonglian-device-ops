import {service,standalone} from './service'

export type ModelStatus={enabled:boolean,model:string}
export type Facts={time:string,device:string,method:'model'|'local',queried:string[],missing:string[],counts:string[],start:string,end:string,matched?:number,rows:{label:string,detail:string}[]}
export type Mode='deep'|'quick'
export const modes={deep:'深度分析',quick:'快速问答'}
export type Turn={
  mode:Mode,status?:number,selected?:string[],planned?:boolean,
  question:string,source?:string,facts?:Facts,queryMs?:number,model?:string,ms?:number,
  reason?:string,answer?:string,stage:'plan'|'query'|'records'|'model'|'done'
}
type Update={stage:Turn['stage'],queryMs?:number,sources?:string[],status?:number,mode?:Mode,facts?:Facts,model?:string,source?:string,answer?:string,reason?:string}
export const reasons:Record<string,string>={
  database:'本次未能读取运行库',missing:'查询范围内没有匹配的记录',static:'纯静态版仅在本机查询',disabled:'本站暂未启用在线模型',
  balance:'模型平台可用余额不足',parameters:'模型未接受本轮请求',model:'当前模型暂不可用',
  auth:'模型授权未通过，请管理员检查密钥或权限',provider:'模型服务暂时不可用',
  overload:'模型服务繁忙或额度不足',empty:'模型没有返回可展示的正文',
  truncated:'回答达到生成长度上限，已隐藏不完整内容',format:'模型回复格式异常',
  cancelled:'已停止等待，已发出的模型请求可能产生费用',timeout:'模型平台响应超时',interrupted:'模型连接中断',filtered:'模型未提供可展示的答复，请调整问题',
  offline:'查询未完成，请检查连接后重试',invalid:'设备或告警已变化，请重新选择设备'
}
export const canRetry=(reason?:string)=>!!reason&&['cancelled','truncated','timeout','empty','format','interrupted','provider','overload','offline','database'].includes(reason)
export function localAnswer(f:Facts){
  if(!f.rows.length)return '没有与本次问题匹配的录入记录。请核对设备、统计日期或补录数据。'
  const lines=f.rows.slice(0,5).map((r,i)=>'['+(i+1)+'] '+r.label+'　'+r.detail)
  if(f.rows.length>5)lines.push('其余记录可在本轮查询结果中查看。')
  return lines.join('\n')+'\n仅依据已录入记录，现场情况需由专业人员复核。'
}

export async function askDevice(device_id:number,alert_id:number|undefined,turns:Turn[],question:string,mode:Mode,
  signal:AbortSignal,progress:(t:Turn)=>void){
  const start=performance.now()
  const turn:Turn={question,mode,stage:'query'}
  const receive=(update:Update)=>{
    if(turn.stage==='done')return
    const ms=Math.round(performance.now()-start)
    turn.stage=update.stage
    if(update.mode)turn.mode=update.mode
    if(update.status)turn.status=update.status
    if(update.stage==='plan')turn.planned=true
    if(update.sources)turn.selected=update.sources
    if(update.facts){
      turn.facts=update.facts
      turn.source=update.source??turn.source
      turn.queryMs=update.queryMs??turn.queryMs??ms
    }
    if(update.stage==='model')turn.model=update.model
    if(update.stage==='done'){
      turn.ms=ms
      turn.reason=update.reason
      turn.answer=update.answer||(turn.facts?localAnswer(turn.facts):'')
    }
    progress({...turn})
  }
  try{
    if(standalone){
      const params=new URLSearchParams({id:String(device_id),alert:String(alert_id||0),q:question})
      turns.slice(-3).forEach(t=>params.append('previous',t.question))
      const facts=await service<Facts>('ai/context?'+params)
      if(facts)receive({stage:'records',facts,source:'本机 IndexedDB'})
      receive({stage:'done',reason:facts?'static':'invalid'})
      return
    }
    const history=turns.filter(t=>t.answer).slice(-3).map(t=>({q:t.question,a:t.answer!.slice(0,400)}))
    const response=await fetch('/api/ai/consult',{method:'POST',signal,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({device_id,alert_id,question,history,mode})})
    if(!response.ok||!response.body){
      const reason=response.status===400?'invalid':[408,504,524].includes(response.status)?'timeout':'offline'
      receive({stage:'done',reason,status:response.status})
      return
    }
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
  if(turn.stage!=='done')receive({stage:'done',reason:signal.aborted?'cancelled':turn.model?'interrupted':'offline'})
}
