import {useState,useEffect,useRef} from 'react'
import {Bot,Send,ShieldCheck,ClipboardPlus,HeartPulse,Database,LoaderCircle,BookOpen,Activity,RefreshCw,ArrowUpRight} from 'lucide-react'
import {type Ctx,type Route,look,dt} from './data'
import {interview,identify,isSymptom,reportText} from './diagnosis'
import {typeName,saveRecord,operating,currentAssessment} from './model'
import {DevicePicker} from './Advice'
import {Empty} from './Dashboard'
import {service,standalone} from './service'
import {askDevice,canRetry,modes,reasons,reportIssues,type Mode,type ModelStatus,type Turn} from './chat'
import {prompts,alertQuestion,causeLabel} from './questions'
import './consult.css'

function ModelWait({mode}:{mode:Mode}){
 const [seconds,tick]=useState(0)
 useEffect(()=>{
   const start=Date.now()
   const clock=setInterval(()=>tick(Math.floor((Date.now()-start)/1000)),1000)
   return ()=>clearInterval(clock)
 },[])
 return <>AstraFlow · {modes[mode]}中 {seconds} 秒</>
}
function Trace({turn:t,device,index}:{turn:Turn,device:string,index:number}){
 const evidence=useRef<HTMLDetailsElement>(null)
 const [selected,select]=useState<number>()
 const cite=(index:number)=>{
   const box=evidence.current
   if(!box)return
   box.open=true
   select(index)
   box.querySelectorAll('.ai-cites>div')[index-1]?.scrollIntoView({block:'center'})
 }
 const renderRefs=(line:string)=>line.split(/(\[\d+\])/).map((part,j)=>{
   const n=Number(part.slice(1,-1))
   if(/^\[\d+\]$/.test(part)&&t.facts?.rows[n-1])
     return <button key={j} className="ai-ref" title={t.facts.rows[n-1].label} onClick={()=>cite(n)}>{part}</button>
   return part
 })
 const render=(text:string)=>text.split(/\*\*([^*\n]+)\*\*/).map((part,i)=>
   i%2?<b key={i}>{renderRefs(part)}</b>:renderRefs(part))
 const pending=t.stage!=='done'
 const f=t.facts
 const cited=!!f&&f.matched!==undefined
 const count=f?.matched??f?.rows.length??0
 const seconds=t.ms==null?'':t.ms<1000?t.ms+' ms':(t.ms/1000).toFixed(1)+' 秒'
 return <div className="ai-trace" id={'diagnostic-'+index} aria-live="polite">
   <div className="ai-steps">
    <strong className="inline">{pending?<LoaderCircle className="ai-spin" size={14}/>:<Activity size={15}/>}调用过程</strong>
    {t.planned&&<span>{t.stage==='plan'?'AstraFlow 正在选择查询范围…':f?.method==='model'?'模型已选择数据源':'按问题检索'}</span>}
    {t.stage!=='plan'&&<span>{f?t.source+' · 查到 '+count+' 条':pending?'正在查询'+(t.selected?.join('、')||'设备运行库')+'…':'未能获取记录'}</span>}
    {t.stage==='records'&&<span>已读取查询结果</span>}
    {t.stage==='model'&&<span>{t.observations?'正在生成五步诊断报告 · ':''}<ModelWait mode={t.mode}/></span>}
    {t.stage==='done'&&<span>{t.model?t.reason?t.observations?'本轮未生成报告':'本轮使用本地摘要':'模型引用 '+f?.rows.length+' 条':t.planned?'未生成在线答复':'本地查询'}</span>}
    {seconds&&<span>{seconds}</span>}
   </div>
   {f&&<div className="ai-query">
    <div>{f.method==='model'?'模型查库':'按问题查询'}　{f.queried.join('、')}{(f.start||f.end)&&' · '+(f.start||'最早')+' 至 '+(f.end||'最新')}</div>
    {f.counts.length>0&&<div>{f.counts.join('，')}</div>}
    {f.missing.length>0&&<div>未查到记录　{f.missing.join('、')}</div>}
    {cited&&!f.rows.length&&<div>模型未标注有效的本轮记录编号，请人工核实。</div>}
   </div>}
   {t.facts&&t.facts.rows.length>0&&<details ref={evidence} className="ai-proof">
     <summary>{cited?'查看分析依据':'查看查询记录'} · {t.facts.rows.length} 条 <small>　{dt(t.facts.time)} · 北京时间</small></summary>
     <div className="ai-cites">{t.facts.rows.map((r,i)=><div key={r.label+'-'+i+'-'+r.detail} className={selected===i+1?'ai-active':''}><b>[{i+1}] {r.label}</b><span>{r.detail}</span></div>)}</div>
     <small>{t.facts.device}　·　查询用时 {t.queryMs} ms{cited?'　·　只列出本轮回答实际引用的记录':''}</small>
   </details>}
   {t.reason&&<small className="ai-reason">{(t.issue&&reportIssues[t.issue])||reasons[t.reason]||reasons.offline}{t.status?'（HTTP '+t.status+'）':''}。</small>}
   {t.answer&&<div className="ai-answer"><strong className="inline"><Bot size={17}/>{t.reason?'运行记录摘要 · 本地规则':modes[t.mode]+' · '+t.model}</strong>
    <div className="ai-line">{render(t.answer)}</div>
   </div>}
   {t.report&&<section className="report">
     <div className="between wrap">
      <h2 className="inline"><BookOpen size={19}/>五步诊断报告 · {device}</h2>
      <span className="ai-mode live"><i/>{t.model} · AI 生成</span>
     </div>
     <h3>01　候选原因</h3>
     <small>置信度由模型根据现场描述和本轮记录估计，未经过故障统计校准。请由专业人员复核。</small>
     {t.report.causes.map(({name,confidence,features})=><div key={name} className="cause">
      <div className="between"><b>{name}</b><strong>{confidence==null?'待核实':confidence.toFixed(2)}</strong></div>
      {confidence!=null&&<div className="prob"><i style={{width:confidence*100+'%'}}/></div>}<p>{render(features)}</p></div>)}
     <div className="safety"><h3 className="inline"><ShieldCheck size={19}/>02　安全前置要求</h3><p>{render(t.report.safe)}</p></div>
     <h3>03　排查步骤</h3><ol>{t.report.checks.map((v,i)=><li key={i}>{render(v)}</li>)}</ol>
     <h3>04　分支处理建议</h3>{t.report.causes.map(c=><p key={c.name}><b>{c.name}</b>　{render(c.action)}</p>)}
     <h3>05　闭环动作</h3><p>{render(t.report.close)}</p>
   </section>}
   {t.observations&&t.reason&&<small className="ai-reason">这轮未生成五步诊断报告。{t.reason==='static'||t.reason==='disabled'?'请在已接入模型的在线版生成报告。':'现场描述已保留，可重新生成。'}</small>}
 </div>
}
export function Consult({c,route}:{c:Ctx,route:Route}){
 const {s,go}=c
 const [batch,rotate]=useState(0)
 const [alertId,link]=useState(route.filter?Number(route.filter):undefined)
 const focus=alertId?s.alerts.find(a=>a.id===alertId):undefined
 const d=s.devices.find(x=>x.id===route.id)||(!route.id?s.devices.find(x=>!x.retired):undefined)
 const related=d&&focus&&(focus.device_id===d.id||(!focus.device_id&&focus.group_id===d.group_id))
 const [turns,set]=useState<Turn[]>([]),[message,input]=useState(''),[busy,lock]=useState(false),[warning,warn]=useState('')
 const [online,update]=useState<ModelStatus>()
 const bottom=useRef<HTMLDivElement>(null),controller=useRef<AbortController|null>(null)
 const last=turns[turns.length-1]
 const pending=!!last&&last.stage!=='done'
 const disabled=busy||pending
 useEffect(()=>{
   let active=true
   if(!standalone)service<ModelStatus>('ai/status').then(q=>{if(active)update(q)}).catch(()=>{})
   return ()=>{active=false;controller.current?.abort()}
 },[])
 useEffect(()=>{
   if(last?.report)document.getElementById('diagnostic-'+(turns.length-1))?.scrollIntoView({block:'start'})
   else if(turns.length)bottom.current?.scrollIntoView({block:'nearest'})
 },[turns.length,pending,last?.report])
 // Only an explicit alert action sets route.filter. Reloading the URL won't resubmit.
 useEffect(()=>{
   if(!related||!focus||!d)return
   const timer=window.setTimeout(()=>send(alertQuestion(focus,typeName(s,d),!!d.retired)),0)
   return ()=>clearTimeout(timer)
 },[])
 if(!d||alertId&&!related)return <Empty text="告警与当前设备不匹配，请返回告警中心重新选择"/>
 const name=typeName(s,d),thread=turns.map(t=>t.question)
 const first=thread.findIndex(isSymptom)
 const symptoms=first<0?[]:thread.slice(first)
 const ask=interview(name,symptoms[0]||'')
 const result=last?.report
 const requested=turns.findIndex(t=>t.observations)
 const q=requested>=0?undefined:ask.questions[symptoms.length-1]
 const localPrompts=turns.map((t,i)=>t.stage==='done'&&(!t.model||t.reason)&&first>=0&&i>=first&&(requested<0||i<requested)
   ?ask.questions[i-first]?.[0]:undefined)
 const send=async(v:string,retry=false,sourceId=alertId)=>{
   v=v.trim()
   if(!v||disabled||controller.current)return
   const detected=identify(name,v)
   if(detected.type!==name){warn('描述中是'+detected.type+'，请先切换到相应设备，避免误写档案。');return}
   if(/(?:sk-|Bearer\s+)\S{15,}|[A-Za-z0-9_-]{32,}/i.test(v)){warn('请移除疑似密钥或长标识后重新提交。');return}
   const prev=retry?turns.slice(0,-1):turns
   const selectedMode:Mode=retry?'quick':'deep'
   if(!retry)input('')
   link(sourceId)
   warn('');set([...prev,{question:v,mode:selectedMode,stage:'query'}])
   const abort=new AbortController()
   controller.current=abort
   try{
     await askDevice(d.id,sourceId,prev,v,selectedMode,abort.signal,turn=>{
       set([...prev,turn])
     })
   }finally{controller.current=null}
 }
 const start=()=>{link(undefined);set([]);input('');warn('');rotate(0)}
 const archive=async()=>{
   if(!last?.answer||disabled||!last.facts||(!last.facts.rows.length&&!result))return
   lock(true)
   try{
     const engine=last.reason?'本地规则':last.model
     const summary=[engine+' · '+dt(last.facts?.time),'本轮问题　'+last.question,last.answer,result?reportText(result):''].filter(Boolean).join('\n')
     const questions=result?turns.slice(first,requested).flatMap((t,i)=>{
       const local=localPrompts[first+i]
       return local?[local]:t.answer?.match(/[^。！？?\n]+[？?]/g)?.map(v=>v.trim())||[]
     }):undefined
     const payload={dialogue:last.observations||thread.slice(-3),questions,symptom:result?ask.symptom:undefined,category:ask.category,
       report:summary,engine,mode:last.mode,fallback:last.reason,alert_id:alertId,source:last.source,evidence:last.facts,elapsed_ms:last.ms}
     const saved=await saveRecord(c,'问诊归档',d.id,name+' · '+(result?ask.symptom+' · '+result.causes[0].name:'运行记录分析'),payload)
     if(saved)go(11,'',d.id)
     else warn('归档失败，请稍后重试。')
   }finally{lock(false)}
 }
 const assessment=currentAssessment(s,d)
 const followUps=q?q.slice(1):['还有哪些未结工单？','最近四周能耗怎样？','下一步要核对什么？']
 const suggestions=!turns.length&&!focus?prompts(s.alerts,d.id,batch):null
 return <>
 <section className="panel care-bar"><DevicePicker c={c} page={12} id={d.id} retired={!!d.retired}/>
 <div className="inline wrap"><button className="btn" onClick={()=>go(11,'',d.id)}><HeartPulse size={16}/>健康档案</button><button disabled={disabled} className="btn soft" onClick={start}>重新问诊</button></div></section>
 <div className="consult-grid">
 <section className="panel care-pad chat">
  <div className="between"><h2 className="inline"><Bot size={21}/>工程问诊助手</h2>
    <span className={'ai-mode'+(online?.enabled?' live':'')}><i/>{standalone?'本机数据':online?.enabled?'AstraFlow · '+online.model:online?'本地规则':'设备运行库'}</span>
  </div>
  {focus&&<small>来自告警 #{focus.id}　·　{look(s).target(focus)}{!focus.device_id&&' · 按分组分析，所选设备仅为组内参考'}</small>}
  {!!d.retired&&<small>设备已退役 · 仅供历史复盘</small>}
  {!turns.length&&<div className="ai-start">
    <b>想了解这台{name}的什么情况？</b>
    <p>可以询问用电趋势、未结告警和维修进度，也可以描述现场现象，逐步排查故障。</p>
    <div className="inline"><Database size={15}/>每次提问都会查询当前设备的运行记录</div>
  </div>}
  {turns.map((t,i)=><div className="exchange" key={i}><div className="speech person">{t.question}</div>
    {i===first&&<div className="classify">{ask.category}　/　{ask.type}　·　{ask.symptom}</div>}
    <Trace turn={t} device={name} index={i}/>
    {i===turns.length-1&&canRetry(t.reason)&&!standalone&&<div className="ai-retry">
     <button className="btn soft" disabled={disabled} onClick={()=>send(t.question,true)}>快速重试</button>
     <small>保留原问题和已补充的描述，重新读取设备记录。</small>
    </div>}
    {localPrompts[i]&&<div className="speech">{localPrompts[i]}</div>}
  </div>)}
  <div className="ai-compose">
   {suggestions&&(suggestions.items.length?<div className="alert-prompts">
     <div className="between"><b>根据告警提问</b>
       {suggestions.canRotate&&<button className="link inline" onClick={()=>rotate(v=>v+1)}><RefreshCw size={14}/>换一组</button>}
     </div>
     <div className="alert-choices" aria-live="polite">
       {suggestions.items.map(a=><button key={a.id} className="suggest" title={'告警 #'+a.id+' · '+a.status}
         onClick={()=>send(alertQuestion(a,name,!!d.retired,dt(a.time)),false,a.id)}>
         <span className="alert-device">{d.name} · {d.code}</span>
         <time dateTime={a.time}>{dt(a.time)}</time>
         <span className="alert-cause"><span>{causeLabel(a)}</span><ArrowUpRight size={16}/></span>
       </button>)}
     </div>
   </div>:<small>这台设备暂无告警，可直接输入问题。</small>)}
   {!!turns.length&&!pending&&<div className="inline wrap">{followUps.map(v=><button disabled={disabled} className="suggest" key={v} onClick={()=>send(v)}>{v}</button>)}</div>}
   {online?.enabled&&first>=0&&!disabled&&requested<0&&<div><button className="btn soft" onClick={()=>send('根据现有描述生成五步诊断报告')}><BookOpen size={15}/>生成五步诊断报告</button></div>}
   <form className="ask-form" onSubmit={e=>{e.preventDefault();send(message)}}><input aria-label="描述现象" placeholder={pending?'正在查询和分析…':turns.length?'补充现场信息，或继续提问…':'输入问题或描述现场现象…'} value={message} onChange={e=>input(e.target.value)}/>{pending?<button type="button" className="btn" onClick={()=>controller.current?.abort()}>停止等待</button>:<button type="submit" className="btn primary" disabled={disabled||!message.trim()}><Send size={15}/>发送</button>}</form>
   <small>{standalone?'本机查询，问诊数据保留在此浏览器。':'在线问答向 AstraFlow 发送问题、最近 3 轮对话和设备摘要。报告使用本次问诊的现场描述和设备记录。请勿输入隐私或密钥。'}回写后档案可公开查看。</small>
   {warning&&<p className="risk" role="alert">{warning}</p>}
  </div>
  <div ref={bottom}/>
  {!d.retired&&last?.answer&&(!!last.facts?.rows.length||!!result)&&!pending&&!q&&(!last.observations||!!result)&&<div className="inline wrap"><button className="btn primary" disabled={disabled} onClick={archive}><ClipboardPlus size={17}/>回写健康档案</button>
     <button className="btn" disabled={disabled} onClick={()=>c.open({type:'登记维修',id:d.id})}>登记维修</button></div>}
 </section>
 <section className="panel care-pad chat-side">
  <h2 className="inline"><Database size={18}/>设备运行库</h2>
  <div className="ai-metrics">
   <div><span>运行状态</span><b>{operating(s,d)}</b></div><div><span>耗损率</span><b>{d.wear==null?'未录入':d.wear+'%'}</b></div>
   <div><span>健康分</span><b>{assessment?.payload.score??'暂无'}</b></div><div><span>本机未结告警</span><b>{s.alerts.filter(a=>a.device_id===d.id&&a.status!=='已处理').length} 条</b></div>
  </div>
  {online?.enabled&&<small>在线问诊已开放，模型按实际用量计费。</small>}
 </section>
 </div></>
}
