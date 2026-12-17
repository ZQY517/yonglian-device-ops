import {useState,type ReactNode} from 'react'
import {BookOpen,Lightbulb,Plus} from 'lucide-react'
import {type Ctx,type Route,type State,look,dt} from './data'
import {saveRecord,typeName} from './model'
import preset from './cases.json'
import {type Weekly} from './weekly-model.js'
export function DevicePicker({c,id,page,filter='',retired=false}:{c:Ctx,id:number,page:number,filter?:string,retired?:boolean}){
  const {s,go}=c
  return <label className="inline">设备<select aria-label="选择设备" value={id} onChange={e=>go(page,filter,+e.target.value)}>{s.devices.filter(d=>retired||!d.retired).map(d=><option key={d.id} value={d.id}>{look(s).label(d.id)} · {look(s).gl(d.group_id)}</option>)}</select></label>
}
type Advice={id:string,type:string,direction:string,feature:string,advice:string,source:string,author:string}
function library(s:State):Advice[]{
 const owned=s.care.filter(r=>r.event==='自有经验').reverse().map(r=>({id:'EXP-'+r.id,type:r.payload.type,direction:r.payload.direction,feature:r.payload.feature,advice:r.payload.advice,source:'自有经验',author:r.operator+' · '+dt(r.time)}))
 return [...owned,...preset]
}
function CiteSuggestion({c,item,id,week}:{c:Ctx,item:Advice,id:number,week:Weekly}){
  const [busy,set]=useState(false)
  const done=c.s.care.some(r=>r.event==='引用建议'&&r.device_id===id&&r.payload.id===item.id&&r.payload.week===week.day)
  if(done)return null
  const cite=async()=>{
    set(true)
    try{await saveRecord(c,'引用建议',id,item.type+' · '+item.feature,{...item,week:week.day,reading_id:week.id})}finally{set(false)}
  }
  return <button type="button" disabled={busy} onClick={cite} className="link">引用至档案</button>
}
function Card({item,children}:{item:Advice,children?:ReactNode}){
  return <div className="advice-card">
    <div className="inline wrap"><span className={'source '+(item.source==='自有经验'?'mine':'')}>{item.source}</span><b>{item.type} · {item.direction} · {item.feature}</b></div>
    <p>{item.advice}</p>
    <div className="between"><small>{item.id}　{item.author}</small>{children}</div>
  </div>
}
export function Suggestions({c,id,readings}:{c:Ctx,id:number,readings:Weekly[]}){
  const [choice,pick]=useState(0)
  const row=readings.find(r=>r.id===choice)||readings[0]
  const type=typeName(c.s,look(c.s).dev(id)!)
  const items=library(c.s).filter(item=>item.type===type&&item.direction===row?.status)
  if(!items.length&&row)items.push({id:'CASE-G-'+row.status,type,direction:row.status,feature:'用能核查',source:'行业案例',author:'通用示例',advice:row.status==='偏高'?'对照排班、负荷与用电记录，核实空载运行和重复抄录。':'核实停用、漏报和负荷变化。确认设备功能正常后再评价节能效果。'})
  return <section className="panel care-pad advice"><div className="between wrap">
    <h2 className="inline"><Lightbulb size={19}/>AI 节能建议</h2>
    <div className="inline wrap">{row&&<select aria-label="选择异常周" value={row.id} onChange={e=>pick(+e.target.value)}>{readings.map(w=><option key={w.id} value={w.id}>{w.day} · {w.status} · {w.value} kWh</option>)}</select>}
    <button className="link" onClick={()=>c.go(13,'',id)}><BookOpen size={16}/>知识库</button></div></div>
    {row?<><small>按设备类型和异常方向匹配本地规则，引用后保存至所选设备档案。</small>{items.map(a=><Card key={a.id} item={a}><CiteSuggestion c={c} id={id} item={a} week={row}/></Card>)}</>:<p>当前周期暂无异常。可在知识库查看地库公共照明等行业案例。</p>}
  </section>
}
export function Knowledge({c,route}:{c:Ctx,route:Route}){
  const [text,set]=useState(''),[source,filter]=useState('全部来源')
  const d=c.s.devices.find(d=>d.id===route.id&&!d.retired)||c.s.devices.find(d=>!d.retired)
  const items=library(c.s).filter(a=>(source==='全部来源'||a.source===source)&&[a.feature,a.type,a.advice,a.direction,a.id].join(' ').includes(text.trim()))
  return <>
   <section className="panel care-bar">{d&&<DevicePicker c={c} id={d.id} page={13}/>}
    {c.u.role==='管理员'&&<button className="btn primary" onClick={()=>c.open({type:'新增节能经验',id:d?.id})}><Plus size={16}/>新增经验</button>}
   </section>
   <section className="panel care-pad">
    <div className="inline wrap"><input className="kb-search" aria-label="搜索设备、异常特征或建议" placeholder="搜索设备、特征或建议" value={text} onChange={e=>set(e.target.value)}/>
    <select aria-label="来源" value={source} onChange={e=>filter(e.target.value)}>{['全部来源','自有经验','行业案例'].map(k=><option key={k}>{k}</option>)}</select><small>{items.length} 条</small></div>
    {items.map(item=><Card key={item.id} item={item}/>)}
    {!items.length&&<p>没有匹配的案例。</p>}
   </section>
  </>
}
export function Experience({c,id}:{c:Ctx,id:number}){
 const d=look(c.s).dev(id)
 return <><label>设备类型<select name="type" defaultValue={d?typeName(c.s,d):''}>{[...new Set([...c.s.types.map(t=>t.name),'地库公共照明'])].map(t=><option key={t}>{t}</option>)}</select></label>
 <label>异常方向<select name="direction"><option>偏高</option><option>偏低</option></select></label>
 <label>异常特征<input required maxLength={80} name="feature" placeholder="如启停频繁，夜间耗电偏高"/></label>
 <label>处置建议<textarea name="advice" required maxLength={500} rows={4} placeholder="填写核查要点及节能方向"/></label>
 <p>保存后将匹配相同设备类型与异常方向，来源标记为自有经验。</p></>
}
