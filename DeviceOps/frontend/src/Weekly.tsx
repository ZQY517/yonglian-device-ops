import {useState,type CSSProperties} from 'react'
import {CalendarDays,ChevronLeft,ChevronRight,Plus,SlidersHorizontal,Sun,Snowflake,Lightbulb,Activity} from 'lucide-react'
import {look,num,dt,kinds,type State,type Ctx,type Route} from './data'
import {monday,shift,ruleAt,weekInfo,judgment,latestWeeks,type Weekly,type WeekInfo,type WeekRule} from './weekly-model.js'
import {Suggestions} from './Advice'
import {reviewState} from './model'
import {Tag,Empty} from './Dashboard'
import './weekly.css'

const short=(s:string)=>s.slice(5).replace('-','/')
const period=(day:string)=>short(day)+' – '+short(shift(day,6))
const monthText=(start:number,end:number)=>start+' 月至 '+(end===1?12:end-1)+' 月'
const months=Array.from({length:12},(_,i)=>i+1)
const units=(v:number)=>num(v,3)+' kWh'
type Point={day:string,row?:Weekly,info:WeekInfo|null}
const abnormal=(p:Point)=>!!p.row&&p.row.status!=='正常'

function EnergyPlot({points}:{points:Point[]}){
  const [hover,show]=useState<number|null>(null)
  const all=points.flatMap(p=>[p.row?.value,p.info?.lower,p.info?.upper]).filter((v):v is number=>v!=null)
  if(!all.length)return <Empty text="设置冬夏季基准后即可查看能耗区间"/>
  const count=points.length
  const min=Math.min(...all),max=Math.max(...all)
  const rough=Math.max(max-min,max*.12,.01)/4
  const p=10**Math.floor(Math.log10(rough))
  const step=[1,1.25,1.5,2,2.5,3,4,5,6,8,10].map(v=>v*p).find(v=>v>=rough)||p*10
  const low=Math.max(0,Math.floor((min-step*.18)/step)*step)
  const high=Math.ceil((max+step*.22)/step)*step
  const x=(i:number)=>1000*(i+.5)/count
  const y=(value:number)=>220*(high-value)/(high-low)
  const path=(k:'baseline'|'value')=>points.map((v,i)=>{
    const n=k==='baseline'?v.info?.baseline:v.row?.value
    if(n==null)return ''
    const prev=i&&((k==='baseline'&&points[i-1].info)||(k==='value'&&points[i-1].row))
    return (prev?'L':'M')+x(i)+','+y(n)
  }).join(' ')
  const selected=hover==null?null:points[hover]
  const ticks=Math.round((high-low)/step)
  return <div className="week-plot" style={{'--tick-width':(String(Math.floor(high)).length>4?70:46)+'px'} as CSSProperties}
    onPointerMove={e=>{
      const b=e.currentTarget.getBoundingClientRect()
      show(Math.min(count-1,Math.max(0,Math.floor((e.clientX-b.left)*count/b.width))))
    }} onPointerLeave={()=>show(null)}>
    {Array.from({length:ticks+1},(_,i)=><div className="gridline" key={i} style={{top:100*i/ticks+'%'}}><span>{num(high-i*step,4)}</span></div>)}
    <svg viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden>
      {points.map(({info},i)=>info&&<g key={i}>
        <rect x={1000*i/count} y={y(info.upper)} width={1000/count+.25} height={y(info.lower)-y(info.upper)} fill="#def6ee" opacity=".85"/>
        {[info.lower,info.upper].map(v=><path key={v} d={'M'+1000*i/count+','+y(v)+'h'+1000/count} stroke="#8adbc4" strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}
      </g>)}
      <path d={path('baseline')} fill="none" stroke="#139d83" strokeWidth="1.9" strokeDasharray="6 5" vectorEffect="non-scaling-stroke"/>
      <path d={path('value')} fill="none" stroke="#4365ed" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" vectorEffect="non-scaling-stroke"/>
    </svg>
    {points.map((v,i)=><div className={'wk-column '+(hover===i?'focused':'')} key={v.day} style={{left:x(i)/10+'%'}}>
      {v.row&&<button className={'wk-dot '+(abnormal(v)?'out':'')} style={{top:y(v.row.value)/2.2+'%'}}
        onFocus={()=>show(i)} onClick={()=>show(i)} onBlur={()=>show(null)}
        aria-label={v.day+' '+units(v.row.value)+' '+v.row.status}/>}
      {(count===12||i%5===0)&&<span className={count===12&&((i%2===1&&i!==count-1)||i===count-2)?'skip':''}>{short(v.day)}</span>}
    </div>)}
    {selected&&hover!=null&&<div className="week-tip" style={{left:x(hover)/10+'%',transform:hover<count/2?'translateX(8px)':'translateX(calc(-100% - 8px))'}}>
      <b>{period(selected.day)}　{selected.info?.season}</b>
      <div>实测　{selected.row?units(selected.row.value):'未录入'}</div>
      {selected.info&&<><div>范围　{num(selected.info.lower)} – {units(selected.info.upper)}</div><div>基线　{units(selected.info.baseline)}</div></>}
      {selected.row&&<div>{selected.row.status} · {selected.row.operator}</div>}
    </div>}
  </div>
}

function RangeSummary({rule,season}:{rule:WeekRule,season:string}){
  return <div className="seasons">{[true,false].map(w=>{
    const label=w?'冬季':'夏季',Icon=w?Snowflake:Sun
    return <div key={label} className={'season '+(w?'cold':'warm')}>
      <div><Icon size={18}/><b>{label}</b><small>{w?monthText(rule.winter_from,rule.summer_from):monthText(rule.summer_from,rule.winter_from)}</small>{season===label&&<em>当周</em>}</div>
      <strong>{num(w?rule.winter_min:rule.summer_min)} – {num(w?rule.winter_max:rule.summer_max)}</strong> <small>kWh / 周</small>
    </div>
  })}</div>
}

export function WeeklyPage({c,route}:{c:Ctx,route:Route}){
  const {u,s,go,open}=c,{label,gl}=look(s)
  const current=monday(s.today)
  const devices=s.devices.filter(d=>!d.retired)
  const d=devices.find(v=>v.id===route.id)||devices.find(v=>s.week_rules?.some(rule=>rule.device_id===v.id))||devices[0]
  const [n,setN]=useState(12)
  const [end,setEnd]=useState(route.filter?monday(route.filter):current)
  const [only,setOnly]=useState(false)
  if(!s.week_rules)return <Empty text="当前连接的是旧版本服务，请运行新版 start.cmd 并使用新打开的页面。"/>
  if(!d)return <Empty text="请先在设备台账添加在用设备"/>
  const id=d.id,admin=u.role==='管理员'
  const rules=ruleAt(s,id,end)
  const readings=latestWeeks(s,id)
  const points:Point[]=Array.from({length:n},(_,i)=>{
    const day=shift(end,(i+1-n)*7)
    return {day,row:readings.get(day),info:weekInfo(s,id,day,readings)}
  })
  const latest=points[n-1],baseline=latest.info
  const filled=points.filter(v=>v.row),out=filled.filter(abnormal)
  const excess=out.reduce((sum,p)=>sum+Math.max(0,p.row!.value-p.row!.upper),0)
  const prev=filled[filled.length-1]
  const rows=points.slice().reverse().filter(p=>!only||abnormal(p))
  const setting=()=>open({type:'设置能耗基准',id})
  const enter=(day=end)=>open({type:'录入周能耗',id,mode:day})
  const avg=filled.length?filled.reduce((v,p)=>v+p.row!.value,0)/filled.length:null
  const explanation=!rules?'先为设备设置冬夏季基准范围，再录入每周用电量。':!filled.length?'还没有周读数，录入后将在图中标出异常周。':excess>0?'累计超出上限 '+units(excess)+'，建议核对异常周的运行时长、负载和空转情况。':out.length?'发现低于下限的读数，请核对停机记录、缺报或抄表错误。':'已录入的各周均在设定范围内。'
  return <>
    <section className="panel week-bar">
      <label>分析设备<select aria-label="分析设备" value={id} onChange={e=>go(10,undefined,+e.target.value)}>{devices.map(v=>
        <option key={v.id} value={v.id}>{label(v.id)} ／ {gl(v.group_id)}{!ruleAt(s,v.id,current)?'  · 未设基准':''}</option>)}</select></label>
      <div className="actions">
        {admin&&<button className="btn" onClick={()=>open({type:'批量设置基准',id})}>批量基准</button>}
        {admin&&<button className="btn" onClick={setting}><SlidersHorizontal size={16}/>设置基准</button>}
        <button className="btn primary" onClick={()=>enter()} disabled={!rules}><Plus size={17}/>录入周能耗</button>
      </div>
    </section>
    <div className="week-layout">
      <section className="panel week-chart">
        <div className="panelhead"><h2>周能耗趋势</h2><div className="segments">{[12,26].map(i=><button key={i} className={i===n?'on':''} onClick={()=>setN(i)}>{i} 周</button>)}</div></div>
        <div className="wk-summary">
          <div><span>{prev?short(prev.day)+' 起一周':'最近一周'}</span><strong>{num(prev?.row?.value)}</strong> kWh</div>
          <div><span>区间周均值</span><strong>{num(avg)}</strong> kWh</div>
          <div><span>异常 / 已录入</span><strong className={out.length?'danger':''}>{out.length}</strong> / {filled.length} 周</div>
        </div>
        <div className="wk-key"><span><i/>实际用电</span><span><i/>动态基线</span><span><i/>正常范围</span><span><i/>越界异常</span></div>
        <EnergyPlot key={end+n+id} points={points}/>
        <div className="wk-note"><Lightbulb size={16}/>{explanation}</div>
      </section>
      <section className="panel week-side">
        <div className="panelhead"><h2>季节基准</h2>{rules&&<span>{short(end)} 起</span>}</div>
        {rules&&baseline?<><RangeSummary rule={rules} season={baseline.season}/>
          {!!rules.transition_months?.length&&<p>过渡季优先 · {rules.transition_months.join('、')} 月　{rules.transition_min}–{rules.transition_max} kWh/周 {baseline.season==='过渡季'?'（当周）':''}</p>}
          <div className="wk-current"><Activity size={16}/>当周动态基线<b>{units(baseline.baseline)}</b></div>
          <p>按周一月份选季节。取前 4 周同一基准下、同季且正常的读数中位数，无样本时取区间中点。偏高预警，偏低标记异常。</p>
          <small>设置人　{rules.operator}　 ·　{dt(rules.time).slice(0,10)}</small>
        </>:<><Empty text="尚未设置冬夏季基准"/>{admin?<button className="btn soft" onClick={setting}>设置此设备基准</button>:<p>请管理员设置后再录入。</p>}</>}
      </section>
    </div>
    <Suggestions c={c} id={id} readings={out.slice().reverse().map(p=>p.row!)}/>
    <section className="panel week-table">
      <div className="panelhead"><h2>每周明细</h2>
        <div className="wk-tools">
          <label className="checkbox"><input type="checkbox" checked={only} onChange={e=>setOnly(e.target.checked)}/>仅看异常</label>
          <button className="iconbtn" aria-label="上一周期" onClick={()=>setEnd(shift(end,-7*n))}><ChevronLeft size={16}/></button>
          <label className="wk-date"><CalendarDays size={15}/>{points[0].day} 至 {shift(end,6)}<input type="date" aria-label="选择结束周" value={end} min="1900-01-01" max={s.today} onChange={e=>{if(e.target.value&&e.target.value<=s.today)setEnd(monday(e.target.value))}}/></label>
          <button className="iconbtn" aria-label="下一周期" disabled={end===current} onClick={()=>setEnd(shift(end,7*n)>current?current:shift(end,7*n))}><ChevronRight size={16}/></button>
          {end!==current&&<button className="link" onClick={()=>setEnd(current)}>回到本周</button>}
          <button className="link" onClick={()=>go(6,'周能耗',id)}>历史记录</button>
        </div>
      </div>
      {!rows.length?<Empty text="所选时段无越界读数"/>:<div className="table-wrap"><table><thead><tr>{['统计周','季节','实际用电 (kWh)','基准范围 (kWh)','动态基线','判断','操作员','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead>
        <tbody>{rows.map(p=>{
          const {row:r,info:l,day}=p
          const alert=s.alerts.find(a=>a.kind===kinds[3]&&a.device_id===id&&a.day===day&&a.is_above)
          return <tr key={day}>
            <td>{period(day)}{day===current&&<small>本周</small>}</td><td>{l?.season||'—'}</td>
            <td><b className={abnormal(p)?'danger':''}>{num(r?.value)}</b></td>
            <td>{l?num(l.lower)+' – '+num(l.upper):'未设基准'}</td>
            <td>{num(l?.baseline,3)}</td><td><Tag value={r?.status||'未录入'}/></td><td>{r?.operator||'—'}</td>
            <td><div className="inline">{alert&&<button className="link" onClick={()=>open({type:'告警详情',id:alert.id})}>{reviewState(alert)||'预警'}</button>}
            {l?<button className="link" onClick={()=>enter(day)}>{r?'修正':'录入'}</button>:admin&&<button className="link" onClick={setting}>设置基准</button>}</div></td>
          </tr>
        })}</tbody></table></div>}
    </section>
  </>
}

export function RuleFields({s,id}:{s:State,id:number}){
  const current=ruleAt(s,id,monday(s.today))
  const [transition,select]=useState<number[]>(current?.transition_months||[])
  const [winter,setWinter]=useState(current?.winter_from??11)
  const [summer,setSummer]=useState(current?.summer_from??5)
  return <>
    <h3>{look(s).label(id)}</h3>
    {[true,false].map(w=>{
      const season=w?'winter':'summer',start=w?winter:summer,next=w?summer:winter
      return <div key={season} className={'rule-block '+(w?'cold':'warm')}>
        <div className="between"><h3>{w?<Snowflake size={18}/>:<Sun size={18}/>}{w?'冬季':'夏季'}</h3>
          <label>从<select name={season+'_from'} aria-label={(w?'冬季':'夏季')+'起始月'} value={start} onChange={e=>(w?setWinter:setSummer)(+e.target.value)}>
            {months.map(m=><option key={m} value={m}>{m} 月</option>)}</select>至 {next===1?12:next-1} 月</label></div>
        <div className="fields">{['min','max'].map((k,i)=><label key={k}>{i?'上限':'下限'}（kWh / 周）
          <input aria-label={(w?'冬季':'夏季')+(i?'上限':'下限')} name={season+'_'+k} required type="number" step="0.01" min="0" max="1000000000"
            defaultValue={w?(i?current?.winter_max:current?.winter_min):(i?current?.summer_max:current?.summer_min)} placeholder={i?'上限':'下限'}/></label>)}</div>
      </div>
    })}
    <div className="transition"><h3>过渡季（选填）</h3><p>选择需要单独设定的月份，优先于冬夏季范围。</p>
      <div className="inline wrap">{months.map(m=><button key={m} className={transition.includes(m)?'on':''} type="button" aria-pressed={transition.includes(m)} onClick={()=>select(transition.includes(m)?transition.filter(v=>v!==m):[...transition,m])}>{m} 月</button>)}</div>
      <input type="hidden" name="transition_months" value={transition.join(',')}/>
      {!!transition.length&&<div className="fields">{['min','max'].map((key,i)=><label key={key}>过渡季{i?'上限':'下限'}<input name={'transition_'+key} required min="0" step=".01" type="number" defaultValue={i?current?.transition_max:current?.transition_min}/></label>)}</div>}
    </div>
    <p>每周按周一所在月份归季。首次设置也用于补录历史周。修改从本周生效，自动复算本周已录入值，往周记录保持原基准。</p>
  </>
}

export function WeekFields({s,id,day,setDay}:{s:State,id:number,day:string,setDay:(v:string)=>void}){
  const readings=latestWeeks(s,id)
  const start=monday(day||s.today),prev=readings.get(start),info=weekInfo(s,id,start,readings)
  const [raw,input]=useState('')
  const status=raw!==''&&info?judgment(+raw,info):null
  return <>
    <h3>{look(s).label(id)}</h3>
    <label>统计周内任一天<input type="date" name="day" value={day} min="1900-01-01" max={s.today} required onChange={e=>{setDay(e.target.value);input('')}}/></label>
    <div className="wk-preview"><b>{start} 至 {shift(start,6)}</b><span>{info?.season} · 正常范围 {num(info?.lower)} – {num(info?.upper)} kWh</span>
      {prev&&<span>原读数 {units(prev.value)} · 保存后保留修正记录</span>}</div>
    <label>整周用电量（kWh）<input type="number" step="0.01" min="0" max="1000000000" name="value" placeholder="输入周一至周日的合计值" required value={raw} onChange={e=>input(e.target.value)}/></label>
    {status&&info&&+raw>=0?<div className={'wk-check '+(status==='正常'?'green':'red')}>
      {status==='正常'?'正常，位于基准范围内':(status==='偏高'?'高于上限 '+units(+raw-info.upper):'低于下限 '+units(info.lower-+raw))+(status==='偏高'?'，保存后待复核':'，仅标记异常')}
    </div>:<p>按整周合计值判断。恰好等于上下限均正常，未录入的周不参与比较。</p>}
  </>
}
