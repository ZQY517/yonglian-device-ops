import {useState,type CSSProperties} from 'react'
import {CalendarDays,ChevronLeft,ChevronRight,Plus,SlidersHorizontal,Sun,Snowflake,Lightbulb,Activity} from 'lucide-react'
import {look,num,dt,kinds,type State,type Ctx,type Route} from './data'
import {monday,shift,ruleAt,weekInfo,judgment,latestWeeks,type Weekly,type WeekInfo,type WeekRule} from './weekly-model.js'
import {Suggestions} from './Advice'
import {reviewState} from './model'
import {Tag,Empty} from './Dashboard'
import {series,windowFor,aggregate,type View,type EnergyPoint} from './energy-series.js'
import './weekly.css'

const short=(s:string)=>s.slice(5).replace('-','/')
const period=(day:string)=>short(day)+' – '+short(shift(day,6))
const monthText=(start:number,end:number)=>start+' 月至 '+(end===1?12:end-1)+' 月'
const months=Array.from({length:12},(_,i)=>i+1)
const units=(v:number)=>num(v,3)+' kWh'
type Point={day:string,row?:Weekly,info:WeekInfo|null}
const abnormal=(p:Point)=>!!p.row&&p.row.status!=='正常'

function EnergyPlot({points,view}:{points:EnergyPoint[],view:View|'周汇总'}){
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
      {v.row&&<button className={'wk-dot '+(v.row.status.startsWith("偏")?'out':'')} style={{top:y(v.row.value)/2.2+'%'}}
        onFocus={()=>show(i)} onClick={()=>show(i)} onBlur={()=>show(null)}
        aria-label={v.day+' '+units(v.row.value)+' '+v.row.status}/>}
      {(count<=14||i%5===0)&&<span className={count>7&&i%2===1?'skip':''}>{v.label}{view==='周'&&<small>{'一二三四五六日'[i]}</small>}</span>}
    </div>)}
    {selected&&hover!=null&&<div className="week-tip" style={{left:x(hover)/10+'%',transform:hover<count/2?'translateX(8px)':'translateX(calc(-100% - 8px))'}}>
      <b>{selected.day===selected.end?selected.day:short(selected.day)+' – '+short(selected.end)}{selected.row&&view!=='周汇总'&&' · '+selected.days+' 天'}</b>
      <div>用电　{selected.row?units(selected.row.value):'未录入'}</div>
      {selected.info&&<><div>范围　{num(selected.info.lower)} – {units(selected.info.upper)}</div><div>基线　{units(selected.info.baseline)}</div></>}
      {selected.row&&<div>{selected.row.status}{selected.row.operator&&' · '+selected.row.operator}</div>}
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
  const devices=s.devices
  const d=devices.find(v=>v.id===route.id)||devices.find(v=>!v.retired&&s.week_rules?.some(rule=>rule.device_id===v.id))||devices[0]
  const lastDay=Object.keys(s.daily?.[d?.id]||{}).sort().pop()
  const [n,setN]=useState(12)
  const [cursor,selectDate]=useState(route.filter||(d?.retired&&lastDay?lastDay:s.today))
  const [view,setView]=useState<View| '周汇总'>(route.filter?'周汇总':'周')
  const [only,setOnly]=useState(false)
  const [tab,setTab]=useState('每周明细')
  const [term,search]=useState('')
  if(!s.week_rules||!s.daily)return <Empty text="请启动新版服务后刷新能耗页面"/>
  if(!d)return <Empty text="请先在设备台账添加设备"/>
  const id=d.id,admin=u.role==='管理员'&&!d.retired
  const end=monday(cursor)
  const setEnd=(day:string)=>selectDate(day>s.today?s.today:day)
  const rules=ruleAt(s,id,end)
  const readings=latestWeeks(s,id)
  const points:Point[]=Array.from({length:n},(_,i)=>{
    const day=shift(end,(i+1-n)*7)
    return {day,row:readings.get(day),info:weekInfo(s,id,day,readings)}
  })
  const latest=points[n-1],baseline=latest.info
  const filled=points.filter(v=>v.row),out=filled.filter(abnormal)
  const rows=points.slice().reverse().filter(p=>!only||abnormal(p))
  const setting=()=>open({type:'设置能耗基准',id})
  const enter=(day=end)=>open({type:'录入周能耗',id,mode:day})
  const enterDay=(day=cursor)=>open({type:'录入日能耗',id,mode:day})
  const report=view==='周汇总'
  const trend=series(s,id,cursor,view==='周汇总'?'周':view)
  const chart:EnergyPoint[]=report?points.map(p=>({...p,label:short(p.day),end:shift(p.day,6),days:7})):trend.points
  const entered=chart.filter(p=>p.row)
  const high=entered.filter(p=>p.row!.status==='偏高').length
  const low=entered.filter(p=>p.row!.status==='偏低').length
  const unit=report?'周':view==='周'?'天':view==='季度'?'周':'月'
  const actual=report?(entered.length?entered.reduce((sum,p)=>sum+p.row!.value,0):null):trend.value
  const count=report?entered.length:trend.days
  const first=report?points[0].day:trend.start
  const last=report?shift(end,6):trend.end
  const move=(forward:boolean)=>{
    const date=report?shift(end,(forward?7:-7)*n):forward?trend.next:trend.prev
    setEnd(forward&&date>s.today?s.today:date)
  }
  const windowLabel=report?first+' 至 '+last:trend.title
  const activeDay=windowFor(cursor,'周')
  const explanation=report?'按独立上报的整周合计判断。高于上限需复核，低于下限仅标记异常。':
    (view==='周'?'每日参考范围为周基准的 1/7。':(view==='季度'?'按自然周分段，首尾仅计本季度。':'按自然月汇总。')+'基准按有读数的日期折算。')+
    (view==='周'?'':'共 '+trend.days+' 天有读数。')+'仅累计已录入日用电，不叠加周报。'+(high||low?'高于参考 '+high+' '+unit+'，低于参考 '+low+' '+unit+'。':'')+
    (view==='周'&&latest.row?'另报周合计 '+units(latest.row.value)+'（'+latest.row.status+'）。':'')
  const deviceList=devices.filter(v=>(label(v.id)+gl(v.group_id)).toLowerCase().includes(term.trim().toLowerCase()))
  return <>
    <section className="panel week-bar">
      <label>分析设备<select aria-label="分析设备" value={id} onChange={e=>go(10,undefined,+e.target.value)}>{devices.map(v=>
        <option key={v.id} value={v.id}>{label(v.id)} ／ {gl(v.group_id)}{v.retired?' · 已退役':!ruleAt(s,v.id,current)?' · 未设基准':''}</option>)}</select></label>
      <div className="actions">
        {admin&&<button className="btn" onClick={()=>open({type:'批量设置基准',id})}>批量基准</button>}
        {admin&&<button className="btn" onClick={setting}><SlidersHorizontal size={16}/>设置基准</button>}
        {d.retired?<small>已退役 · 仅查看历史用电</small>:<>
          <button className="btn" onClick={()=>enter()} disabled={!rules}>录入周能耗</button>
          <button className="btn primary" onClick={()=>{setView('周');enterDay()}}><Plus size={17}/>录入日能耗</button></>}
      </div>
    </section>
    <div className="week-layout">
      <section className="panel week-chart">
        <div className="panelhead energy-head"><h2>{report?'周报趋势':view+'能耗趋势'}</h2><div className="segments">
          {(['周','季度','年度','周汇总'] as const).map(i=><button key={i} aria-pressed={i===view} className={i===view?'on':''} onClick={()=>setView(i)}>{i}</button>)}</div></div>
        <div className="wk-tools period-tools">
          <button className="iconbtn" aria-label="上一个时段" disabled={first<='1900-01-01'} onClick={()=>move(false)}><ChevronLeft size={16}/></button>
          <label className="wk-date"><CalendarDays size={15}/>{windowLabel}<input type="date" aria-label="选择趋势日期" value={cursor} min="1900-01-01" max={s.today} onChange={e=>{if(e.target.value&&e.target.validity.valid)setEnd(e.target.value)}}/></label>
          <button className="iconbtn" aria-label="下一个时段" disabled={last>=s.today} onClick={()=>move(true)}><ChevronRight size={16}/></button>
          {last<s.today&&<button className="link" onClick={()=>setEnd(s.today)}>回到当前</button>}
          {report&&<select aria-label="周报跨度" value={n} onChange={e=>setN(+e.target.value)}><option value={12}>12 周</option><option value={26}>26 周</option></select>}
        </div>
        <div className="wk-summary">
          <div><span>{report?'周报合计':view==='周'?'当周累计':view==='季度'?'季度累计':'年度累计'}</span><strong>{num(actual)}</strong> kWh</div>
          <div><span>{report?'周均用电':'日均用电'}</span><strong>{num(actual==null?null:actual/count)}</strong> kWh</div>
          <div><span>{report?'异常 / 已报':'偏离 / 有数据'}</span><strong className={high+low?'danger':''}>{high+low}</strong> / {entered.length} {unit}</div>
        </div>
        <div className="wk-key"><span><i/>{report?'周报用电':'实际用电'}</span><span><i/>动态基线</span><span><i/>{report?'正常范围':'参考范围'}</span><span><i/>{report?'越界异常':'偏离参考'}</span></div>
        <EnergyPlot key={cursor+view+n+id} points={chart} view={view}/>
        <div className="wk-note"><Lightbulb size={16}/>{entered.length?explanation:'所选时段暂无读数，请切换时段或核对录入记录。'}</div>
      </section>
      <section className="panel week-side">
        <div className="panelhead"><h2>季节基准</h2>{rules&&<span>{short(end)} 起</span>}</div>
        {rules&&baseline?<><RangeSummary rule={rules} season={baseline.season}/>
          {!!rules.transition_months?.length&&<p>过渡季优先 · {rules.transition_months.join('、')} 月　{rules.transition_min}–{rules.transition_max} kWh/周 {baseline.season==='过渡季'?'（当周）':''}</p>}
          <div className="wk-current"><Activity size={16}/>当周动态基线<b>{units(baseline.baseline)}</b></div>
          <p>按周一月份选季节。取前 4 周同一基准下、同季且正常的周报中位数，无样本时取区间中点。周报偏高预警，偏低标记异常。</p>
          <small>设置人　{rules.operator}　 ·　{dt(rules.time).slice(0,10)}</small>
        </>:<><Empty text="尚未设置冬夏季基准"/>{admin?<button className="btn soft" onClick={setting}>设置此设备基准</button>:null}</>}
      </section>
    </div>
    {!d.retired&&<Suggestions c={c} id={id} readings={out.slice().reverse().map(p=>p.row!)}/>}
    <section className="panel week-table">
      <div className="panelhead">
        <div className="segments">{['每周明细','每日明细','全部设备'].map(v=><button key={v} className={v===tab?'on':''} onClick={()=>setTab(v)}>{v}</button>)}</div>
        {tab==='全部设备'?<div className="wk-tools"><small>共 {deviceList.length} 台 · 按日读数累计</small><input aria-label="查找用能设备" placeholder="设备、编号或分组" value={term} onChange={e=>search(e.target.value)}/></div>:tab==='每日明细'?<div className="wk-tools"><span>{activeDay.title}</span><button className="link" onClick={()=>go(6,'功耗',id)}>历史记录</button></div>:
        <div className="wk-tools">
          <label className="checkbox"><input type="checkbox" checked={only} onChange={e=>setOnly(e.target.checked)}/>仅看异常</label>
          <button className="iconbtn" aria-label="上一周期" onClick={()=>setEnd(shift(end,-7*n))}><ChevronLeft size={16}/></button>
          <label className="wk-date"><CalendarDays size={15}/>{points[0].day} 至 {shift(end,6)}<input type="date" aria-label="选择结束周" value={end} min="1900-01-01" max={s.today} onChange={e=>{if(e.target.value&&e.target.validity.valid)setEnd(e.target.value)}}/></label>
          <button className="iconbtn" aria-label="下一周期" disabled={end===current} onClick={()=>setEnd(shift(end,7*n))}><ChevronRight size={16}/></button>
          {end!==current&&<button className="link" onClick={()=>setEnd(s.today)}>回到本周</button>}
          <button className="link" onClick={()=>go(6,'周能耗',id)}>历史记录</button>
        </div>}
      </div>
      {tab==='全部设备'?<div className="table-wrap"><table><thead><tr>{['设备 / 分组',...(['周','季度','年度'] as View[]).map(v=>windowFor(cursor,v).title+' (kWh)'),'最近用电日','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{deviceList.map(v=>{
          const days=s.daily[v.id]||{}
          return <tr key={v.id}><td>{label(v.id)}<small>{gl(v.group_id)}{v.retired?' · 已退役':''}</small></td>
            {(['周','季度','年度'] as View[]).map(view=>{
              const total=aggregate(days,windowFor(cursor,view),s.today)
              return <td key={view}><b>{num(total.value)}</b><small>{total.days?total.days+' 天有读数':'无记录'}</small></td>
            })}<td>{Object.keys(days).sort().pop()||'—'}</td><td><button className="link" onClick={()=>{go(10,undefined,v.id);setTab('每周明细')}}>查看明细</button></td></tr>
        })}</tbody></table>{!deviceList.length&&<Empty text="无匹配设备"/>}</div>:tab==='每日明细'?<div className="table-wrap"><table>
        <thead><tr>{['统计日','日用电 (kWh)','参考范围 (kWh)','参考判断','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{series(s,id,cursor,'周').points.map(p=><tr key={p.day}><td>{p.day}</td><td><b>{num(p.row?.value,4)}</b></td><td>{p.info?num(p.info.lower)+' – '+num(p.info.upper):'—'}</td><td><Tag value={p.row?.status||(p.day>s.today?'未到日期':'未录入')}/></td>
        <td>{!d.retired&&p.day<=s.today&&<button className="link" onClick={()=>{setView('周');enterDay(p.day)}}>{p.row?'修正':'录入'}</button>}</td></tr>)}</tbody>
      </table></div>:!rows.length?<Empty text="所选时段无越界读数"/>:<div className="table-wrap"><table><thead><tr>{['统计周','季节','实际用电 (kWh)','基准范围 (kWh)','动态基线','判断','操作员','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead>
        <tbody>{rows.map(p=>{
          const {row:r,info:l,day}=p
          const sum=aggregate(s.daily[id],{start:day,end:shift(day,6)},s.today)
          const alert=s.alerts.find(a=>a.kind===kinds[3]&&a.device_id===id&&a.day===day&&a.is_above)
          return <tr key={day}>
            <td>{period(day)}{day===current&&<small>本周</small>}</td><td>{l?.season||'—'}</td>
            <td><b className={abnormal(p)?'danger':''}>{num(r?.value??sum.value)}</b>
              {sum.days>0&&(!r||Math.abs(r.value-sum.value!)>.005)&&<small>{!r?'日累计 · '+sum.days+' 天':'日累计 '+num(sum.value)+' · '+sum.days+' 天'}</small>}</td>
            <td>{l?num(l.lower)+' – '+num(l.upper):'未设基准'}</td>
            <td>{num(l?.baseline,3)}</td><td><Tag value={r?.status||(sum.days?'未报周合计':'未录入')}/></td><td>{r?.operator||'—'}</td>
            <td><div className="inline">{alert&&<button className="link" onClick={()=>open({type:'告警详情',id:alert.id})}>{reviewState(alert)||'预警'}</button>}
            {d.retired?'—':l?<button className="link" onClick={()=>enter(day)}>{r?'修正':'录入'}</button>:admin&&<button className="link" onClick={setting}>设置基准</button>}</div></td>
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
  const [start]=useState(monday(day||s.today)),prev=readings.get(start),info=weekInfo(s,id,start,readings)
  const [raw,input]=useState('')
  const status=raw!==''&&info?judgment(+raw,info):null
  return <>
    <h3>{look(s).label(id)}</h3>
    <label>统计周内日期<input type="date" name="day" value={day} min={start} max={shift(start,6)<s.today?shift(start,6):s.today} required onChange={e=>{setDay(e.target.value);input('')}}/></label>
    <div className="wk-preview"><b>{start} 至 {shift(start,6)}</b><span>{info?.season} · 正常范围 {num(info?.lower)} – {num(info?.upper)} kWh</span>
      {prev&&<span>原读数 {units(prev.value)} · 保存后保留修正记录</span>}</div>
    <small>仅可填写所选周。如需其他周，请回到趋势图选择日期。</small>
    <label>整周用电量（kWh）<input type="number" step="0.01" min="0" max="1000000000" name="value" placeholder="输入周一至周日的合计值" required value={raw} onChange={e=>input(e.target.value)}/></label>
    {status&&info&&+raw>=0?<div className={'wk-check '+(status==='正常'?'green':'red')}>
      {status==='正常'?'正常，位于基准范围内':(status==='偏高'?'高于上限 '+units(+raw-info.upper):'低于下限 '+units(info.lower-+raw))+(status==='偏高'?'，保存后待复核':'，仅标记异常')}
    </div>:<p>按整周合计值判断。恰好等于上下限均正常，未录入的周不参与比较。</p>}
  </>
}
