import {useState} from 'react'
import {ChevronDown,Search,ShieldCheck} from 'lucide-react'
import catalog from './inspection-standards.json'
import './standards.css'

type Item={title:string,normal:string,method:string,action:string,examples?:Partial<Record<string,string>>}
type Standard={type:string,safety:string,items:Item[]}
const guides:Standard[]=catalog

export function InspectionStandards({current,groupName,close}:{current:string,groupName:string,close:()=>void}){
  const [type,select]=useState(current)
  const [text,search]=useState('')
  const [expanded,expand]=useState<string[]|null>(null)
  const guide=guides.find(g=>g.type===type)
  const query=text.trim().toLowerCase()
  const results=(guide?.items||[]).filter(item=>
    [item.title,item.normal,item.method,item.action,...Object.entries(item.examples||{}).flat()]
      .join(' ').toLowerCase().includes(query))
  // Search also matches details such as a measurement or an action.
  const titles=results.map(item=>item.title)
  const visible=expanded??(query?titles:[])
  const allOpen=titles.every(title=>visible.includes(title))
  function filter(value:string){
    search(value)
    expand(null)
  }
  function toggle(title:string){
    expand(visible.includes(title)?visible.filter(t=>t!==title):[...visible,title])
  }
  return <>
    <div className="standards-tools">
      <select autoFocus aria-label="设备类型" value={type} onChange={e=>{select(e.target.value);filter('')}}>
        {!guides.some(g=>g.type===current)&&<option value={current}>{current}（本组）</option>}
        {guides.map(g=><option key={g.type} value={g.type}>{g.type}{g.type===current?'（本组）':''}</option>)}
      </select>
      <div className="query"><Search size={16}/><input aria-label="搜索巡检标准" type="search" value={text} placeholder="搜索项目、指标或现象" onChange={e=>filter(e.target.value)}/></div>
    </div>
    <div className="between standards-summary">
      <b aria-live="polite">{type} · {query?'匹配 ':''}{results.length} 项</b>
      {results.length>0&&<button type="button" className="link" onClick={()=>expand(allOpen?[]:titles)}>{allOpen?'全部收起':'全部展开'}</button>}
    </div>
    <div className="standards-list" key={type+'-'+query}>
      {!guide?<p className="notice">本组尚未配置专用巡检标准，请核对项目巡检规程。可在上方查看其他设备类型。</p>:<>
        <div className="standards-safety"><ShieldCheck size={18}/>{guide.safety}</div>
        {results.map(item=>{
          const open=visible.includes(item.title)
          const number=guide.items.indexOf(item)+1
          return <article key={item.title}>
            <button className="standard-row" type="button" aria-expanded={open} onClick={()=>toggle(item.title)}>
              <span className="standard-id">{String(number).padStart(2,'0')}</span>
              <span><b>{item.title}</b><span className="standard-normal">{item.normal}</span></span>
              <ChevronDown size={18}/>
            </button>
            {open&&<div className="standard-detail">
              <p><b>检查方法</b>{item.method}</p>
              {item.examples&&<p><b>示例上限</b>{Object.entries(item.examples).map(([metric,value])=>metric+' '+value).join('、')}</p>}
              <p><b>异常处置</b>{item.action}</p>
            </div>}
          </article>
        })}
        {!results.length&&<div className="standard-empty"><p>没有匹配的巡检项目</p><button className="link" onClick={()=>filter('')}>清空搜索</button></div>}
      </>}
    </div>
    <div className="standards-footer">
      <small>内容仅供演示参考。现场以现行规范、设备说明书和项目规程为准。</small>
      <button type="button" className="btn soft" onClick={close}>返回 {groupName}巡检</button>
    </div>
  </>
}
