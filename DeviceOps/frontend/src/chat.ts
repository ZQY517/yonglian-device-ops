import {service,standalone} from './service'
import {type Report,reportInputs} from './diagnosis'

export type ModelStatus={enabled:boolean,model:string}
export type Facts={time:string,device:string,method:'model'|'local',queried:string[],missing:string[],counts:string[],start:string,end:string,matched?:number,rows:{label:string,detail:string}[]}
export type Mode='deep'|'quick'
export const modes={deep:'智能分析',quick:'快速问答'}
export type Turn={
  suggestions?:string[],followUp?:boolean,
  mode:Mode,issue?:string,report?:Report,observations?:string[],status?:number,selected?:string[],planned?:boolean,
  question:string,source?:string,facts?:Facts,queryMs?:number,model?:string,ms?:number,
  reason?:string,answer?:string,stage:'plan'|'query'|'records'|'model'|'done'
}
type Update={suggestions?:string[],issue?:string,report?:Report,stage:Turn['stage'],queryMs?:number,sources?:string[],status?:number,mode?:Mode,facts?:Facts,model?:string,source?:string,answer?:string,reason?:string}
export const reportIssues:Record<string,string>={
  json:'模型返回的报告格式不完整',shape:'报告部分字段缺失或格式异常',causes:'候选原因不足或重复',confidence:'候选原因的置信度格式异常',
  dryRun:'报告中存在泵类干转风险，已拦截，请由专业人员核实',safety:'缺少完整的断电隔离和验电要求',confined:'有限空间作业的安全要求不完整',steps:'排查步骤不完整',closure:'试运行、工单或健康档案的闭环要求不完整'
}
export const reasons:Record<string,string>={
  recordsOnly:'本轮直接展示设备记录，请结合现场情况复核',
  report:'模型报告未通过完整性或安全检查，未展示不完整的诊断',database:'本次未能读取运行库',static:'纯静态版仅在本机查询',disabled:'本站暂未启用在线模型',
  balance:'模型平台可用余额不足',parameters:'模型未接受本轮请求',model:'当前模型暂不可用',
  auth:'模型授权未通过，请管理员检查密钥或权限',provider:'模型服务暂时不可用',
  overload:'模型服务繁忙或额度不足',empty:'模型没有返回可展示的正文',
  truncated:'回答达到生成长度上限，已隐藏不完整内容',format:'模型回复格式异常',
  cancelled:'已停止等待，已发出的模型请求可能产生费用',timeout:'模型平台响应超时',interrupted:'模型连接中断',filtered:'模型未提供可展示的答复，请调整问题',
  offline:'查询未完成，请检查连接后重试',invalid:'设备或告警已变化，请重新选择设备'
}
export const canRetry=(reason?:string)=>!!reason&&['recordsOnly','report','cancelled','truncated','timeout','empty','format','interrupted','provider','overload','offline','database'].includes(reason)
export function localAnswer(f:Facts){
  if(!f.rows.length)return '请确认要查询的设备和日期，或补充一个现场现象。'
  const lines=f.rows.slice(0,5).map((r,i)=>'['+(i+1)+'] '+r.label+'　'+r.detail)
  if(f.rows.length>5)lines.push('其余记录可在本轮查询结果中查看。')
  return lines.join('\n')
}

export async function askDevice(device_id:number,alert_id:number|undefined,turns:Turn[],question:string,mode:Mode,
  signal:AbortSignal,progress:(t:Turn)=>void){
  const start=performance.now()
  const priorReport=turns.slice().reverse().find(t=>t.observations)?.observations
  // A suggested question about a symptom is not a new on-site observation.
  const followUp=turns[turns.length-1]?.suggestions?.includes(question)
  const observations=followUp?undefined:reportInputs(turns.filter(t=>!t.followUp).map(t=>t.question),question,priorReport)
  const turn:Turn={question,mode,stage:'query',observations,followUp}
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
      turn.report=update.report
      turn.suggestions=Array.isArray(update.suggestions)?update.suggestions:undefined
      turn.reason=update.reason
      turn.issue=update.issue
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
      headers:{'Content-Type':'application/json'},body:JSON.stringify({device_id,alert_id,question,history,mode,observations})})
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
