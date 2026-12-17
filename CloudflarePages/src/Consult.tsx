import {useState,useEffect,useRef} from 'react'
import {Bot,Send,ShieldCheck,ClipboardPlus,HeartPulse,ArrowRight} from 'lucide-react'
import {type Ctx,type Route,look} from './data'
import {interview,diagnose} from './diagnosis'
import {typeName,saveRecord} from './model'
import {DevicePicker} from './Advice'
import {Empty} from './Dashboard'
export function Consult({c,route}:{c:Ctx,route:Route}){
 const {s,go}=c
 const d=s.devices.find(x=>x.id===route.id&&!x.retired)||s.devices.find(x=>!x.retired)
 const [thread,set]=useState<string[]>([]),[message,input]=useState(''),[busy,lock]=useState(false),[warning,warn]=useState('')
 const bottom=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(thread.length)bottom.current?.scrollIntoView({block:'nearest'})},[thread.length])
 if(!d)return <Empty text="请先选择一台在用设备"/>
 const name=typeName(s,d),ask=interview(name,thread[0]||'')
 const q=ask.questions[thread.length-1]
 const result=thread.length&&!q?diagnose(name,thread):null
 const mismatch=ask.type!==name
 const send=(v:string)=>{if(!v.trim())return;set([...thread,v.trim()]);input('');warn('')}
 const start=()=>{set([]);input('');warn('')}
 const sample=s.devices.find(x=>!x.retired&&typeName(s,x)==='排污泵')
 const archive=async()=>{
   if(!result||busy||mismatch)return
   lock(true)
   try{
     const saved=await saveRecord(c,'问诊归档',d.id,ask.type+' · '+ask.symptom+' · '+result.priority,
       {dialogue:thread,questions:result.questions,symptom:ask.symptom,category:ask.category,report:result.report,engine:'本地规则 1.0',alert_id:route.filter?Number(route.filter):undefined})
     if(saved)go(11,'',d.id)
     else warn('归档失败，请稍后重试。')
   }finally{lock(false)}
 }
 return <>
 <section className="panel care-bar"><DevicePicker c={c} page={12} id={d.id}/>
 <div className="inline wrap"><button className="btn" onClick={()=>go(11,'',d.id)}><HeartPulse size={16}/>健康档案</button><button className="btn soft" onClick={start}>重新问诊</button></div></section>
 <div className="consult-grid">
 <section className="panel care-pad chat">
  <div className="between"><h2 className="inline"><Bot size={21}/>工程问诊助手</h2><small>本地规则演示</small></div>
  <p>请描述已经观察到的现象，无需重新启动设备。发生危险时先按现场应急预案处置。</p>
  {route.filter&&<small>来自告警 #{route.filter}　·　{look(s).label(d.id)}</small>}
  {thread.map((v,i)=><div className="exchange" key={i}><div className="speech person">{v}</div>
   {!i&&<div className="classify">{ask.category}　/　{ask.type}　·　{ask.symptom}</div>}
   {ask.questions[i]&&<div className="speech">{ask.questions[i][0]}</div>}</div>)}
  {mismatch&&<p className="risk">描述中是{ask.type}，当前选择了{name}。请先切换到对应设备，避免误写档案。</p>}
  {!result&&<><div className="inline wrap">{(q?q.slice(1):[name+'运行异响',name+'温升异常',name+'能耗偏高']).map(v=><button className="suggest" key={v} onClick={()=>send(v)}>{v}</button>)}</div>
   <form className="ask-form" onSubmit={e=>{e.preventDefault();send(message)}}><input aria-label="描述现象" maxLength={380} placeholder={thread.length?'补充现场信息…':'例如，排污泵异响'} value={message} onChange={e=>input(e.target.value)}/><button className="btn primary" disabled={!message.trim()}><Send size={15}/>发送</button></form></>}
   <div ref={bottom}/>
   {result&&<div className="report">
     <h3>01　候选原因</h3><small>置信度为演示规则参考值，仅供人工鉴别。</small>
     {result.causes.map(([n,v,f],i)=><div key={n} className="cause"><div className="between"><b>{n}</b><strong>{v.toFixed(2)}</strong></div><div className="prob"><i style={{width:v*100+'%',opacity:i<3?1:.45}}/></div><p>{f}</p></div>)}
     <div className="notice">{result.priority}</div>
     <div className="safety"><h3 className="inline"><ShieldCheck size={19}/>02　安全前置要求</h3><p>{result.safe}</p></div>
     <h3>03　排查步骤</h3><ol>{result.checks.map(k=><li key={k}>{k}</li>)}</ol>
     <h3>04　分支处理建议</h3>{result.causes.map(([n,,,v])=><p key={n}><b>{n}</b>　{v}</p>)}
     <h3>05　闭环动作</h3><p>{result.close}</p>
     <div className="inline wrap"><button className="btn primary" disabled={busy||mismatch} onClick={archive}><ClipboardPlus size={17}/>回写健康档案</button>
     <button className="btn" disabled={mismatch} onClick={()=>c.open({type:'登记维修',id:d.id})}>登记维修</button></div>{warning&&<p>{warning}</p>}
   </div>}
 </section>
 <section className="panel care-pad chat-side"><h2>问诊进度</h2>
 {['识别设备与症状','区分发生特征','核对伴随参数','诊断与归档'].map((t,i)=><div className={'stage '+(thread.length>=i?'reached':'')} key={t}><span>{i+1}</span>{t}</div>)}
 <h3>路演示例</h3>
 <p>排污泵出现间歇性异响，结合电流与流量变化定位可能原因。</p>
 {sample&&<button className="btn soft" onClick={()=>{if(name!=='排污泵')go(12,'',sample.id);else set(['排污泵异响']);input('')}}>{name==='排污泵'?'排污泵异响':'切换到排污泵'}<ArrowRight size={15}/></button>}
 <small>其他设备可使用通用问诊流程，结论须由专业人员复核。</small></section>
 </div></>
}
