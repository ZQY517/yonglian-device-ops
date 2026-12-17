import {useState,useId} from 'react'
import {ArrowDownRight, ArrowUpRight, ArrowRight, ChevronRight, Gauge, Zap, Layers3, Inbox, ChartSpline, ClipboardCheck} from 'lucide-react'
import {type Alert, type State,type Ctx,look,num,dt,rate,kinds,colors,statuses} from './data'
import {reviewState,needsReview} from './model'
import {Art} from './Art'

export function Empty({text='暂无记录'}:{text?:string}){
  return <div className="empty"><Inbox size={32} strokeWidth={1.5}/>{text}</div>
}
export function Tag({value}:{value:string}){
  const color=['待处理','待检修','待排查','待复核','未巡检','待发送'].includes(value)?'orange':
  ['故障停用','异常','偏高','偏低','待返修','发送失败'].includes(value)?'red':
  ['处理中','维修中','逐台排查'].includes(value)?'blue':
  ['无待办','运行','已确认','正常','正常运行','已发送','已巡检','已完成','已处理','复核通过'].includes(value)?'green':'gray'
  return <span className={'tag '+color}><i/>{value}</span>
}
export function Kind({kind}:{kind:string}){
  const idx=kinds.indexOf(kind), Icon=[Gauge,Zap,Layers3,ChartSpline,ClipboardCheck][idx]||Zap
  return <div className="kind"><span className={'ic '+['red','orange','purple','blue','orange'][idx]}><Icon size={16}/></span>{kind}</div>
}
export function Reason({a}:{a:Alert}){
  if(a.kind==='巡检告警')return <>{a.fault_type&&<b>{a.fault_type} · </b>}{a.metric} <b className="danger">{num(a.value)} {a.unit}</b>，超出示例上限 {num(a.threshold)} {a.unit}</>
  if(a.kind===kinds[3])return <>{a.season}周用电 {num(a.value)} kWh，<b className="danger">{a.value>a.threshold?'超上限':'低于下限'} {num(Math.abs(a.value-a.threshold))} kWh</b></>
  if(a.kind===kinds[0])return <>耗损率 <b className="danger">{num(a.value)}%</b>，达到 {a.threshold}% 阈值</>
  return <>{a.device_id?'用电量':'组均值'} {num(a.value)} kWh，{a.baseline?<><span>超出基线 </span><b className="danger">{rate(a.value-a.baseline,a.baseline)}</b></>:<b className="danger">高于零基线</b>}</>
}
export function AlertTable({c,items,brief=false}:{c:Ctx,items:Alert[],brief?:boolean}){
  const {s,open}=c,{target,gl,groupDevices}=look(s)
  if(!items.length)return <Empty text="当前没有匹配的告警"/>
  return <div className="table-wrap"><table className="alerts"><thead><tr>{['告警类型','设备 / 分组','异常详情','告警时间',...brief?[]:['操作员','飞书通知'],'处理状态','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{items.map(a=><tr key={a.id} onClick={()=>open({type:'告警详情',id:a.id})}>
      <td><Kind kind={a.kind}/></td>
      <td className="target">{target(a)}{!brief&&a.device_id&&<small>{gl(a.group_id)}</small>}</td>
      <td className="reason"><Reason a={a}/></td>
      <td className="time">{dt(a.time).slice(brief?5:0)}</td>
      {!brief&&<><td>{a.operator}</td><td>{a.delivery}</td></>}
      <td><Tag value={reviewState(a)||a.status}/>{reviewState(a)&&!needsReview(a)&&<small>{a.status}</small>}</td><td><button className="link">{needsReview(a)?'复核':a.status==='待处理'?'处理':'详情'}</button>
        {!brief&&!!(a.device_id||groupDevices(a.group_id).length)&&<button className="link alert-ask" onClick={e=>{e.stopPropagation();c.go(12,String(a.id),a.device_id||groupDevices(a.group_id)[0].id)}}>AI 问诊</button>}</td>
    </tr>)}</tbody></table></div>
}

function Trend({s}:{s:State}){
  const [n,set]=useState(7),[hover,show]=useState<number|null>(null)
  const id=useId()
  const items=s.trend.slice(-n),prev=s.trend.slice(-2*n,-n)
  const all=[...prev,...items].flatMap(d=>d.total==null?[]:[d.total])
  const max=Math.max(1,...all),min=Math.min(...all)
  const raw=Math.max((max-min)*1.14,max*0.25)/4
  const p=10**Math.floor(Math.log10(raw)),step=[1,1.5,2,2.5,3,4,5,6,8,10].map(v=>v*p).find(v=>v>=raw)||10*p
  let low=Math.max(0,Math.floor((min-step*.13)/step)*step)
  if(low+4*step<max)low=Math.max(0,Math.ceil(max/step)*step-4*step)
  if(low>min)low=min
  const high=Math.max(max,low+4*step)
  const x=(i:number)=>i*600/(n-1),y=(v:number)=>(high-v)*160/(high-low)
  function paths(data:typeof items,fill=false){
    let path=''
    data.forEach(({total:v},i)=>{
      if(v==null)return
      const before=data[i-1]?.total
      if(before==null)path+='M'+x(i)+' '+y(v)
      else{
        const mid=(x(i)+x(i-1))/2
        path+='C'+mid+' '+y(before)+' '+mid+' '+y(v)+' '+x(i)+' '+y(v)
      }
      if(fill&&data[i+1]?.total==null){
        let start=i
        while(start>0&&data[start-1].total!=null)start--
        path+='V160 H'+x(start)+' Z'
      }
    })
    return path
  }
  return <div className="panel trend">
    <div className="panelhead"><h2>用电量趋势</h2><div className="segments">{[7,14].map(i=><button className={n===i?'on':''} onClick={()=>{show(null);set(i)}} key={i}>近 {i} 天</button>)}</div></div>
    <div className="legend"><span>单位 · kWh</span><div><i/>本期<i className="dash"/>上期</div></div>
    {all.length?<div className="plot" onPointerLeave={()=>show(null)} onPointerMove={e=>{
      const r=e.currentTarget.getBoundingClientRect()
      show(Math.max(0,Math.min(n-1,Math.round((e.clientX-r.left)/r.width*(n-1)))))
    }}>
      {Array.from({length:5},(_,i)=><div className="gridline" key={i} style={{top:i*25+'%'}}><span>{num(high-i*(high-low)/4)}</span></div>)}
      <svg viewBox="0 0 600 160" preserveAspectRatio="none">
        <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="#5278ff" stopOpacity=".25"/><stop offset="1" stopColor="#6485ff" stopOpacity=".018"/></linearGradient></defs>
        <path d={paths(items,true)} fill={'url(#'+id+')'}/>
        <path d={paths(prev)} stroke="#a8b9dc" strokeDasharray="5 6" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke"/>
        <path d={paths(items)} stroke="#4667f8" strokeWidth="2.8" fill="none" vectorEffect="non-scaling-stroke"/>
      </svg>
      {items.map((v,i)=><div key={i} className={'coord '+(hover===i?'hover':'')} style={{left:x(i)/6+'%'}}>
        {v.total!=null&&<i style={{top:y(v.total)/1.6+'%'}}/>}
        <span>{v.day.slice(5).replace('-','/')}</span>
      </div>)}
      {hover!=null&&hover<n&&<div className="tooltip" style={{left:x(hover)/6+'%',transform:hover>=n/2?'translateX(calc(-100% - 10px))':'translateX(10px)'}}>
        <b>{items[hover].day}</b><div>本期　{num(items[hover].total)} kWh</div><div>上期　{num(prev[hover].total)} kWh</div>
      </div>}
    </div>:<Empty text="所选时段还没有用电数据"/>}
  </div>
}

function Distribution({c}:{c:Ctx}){
  const {s,go}=c,{status}=look(s)
  const [hover,set]=useState(-1)
  const counts=statuses.map((_,i)=>s.devices.filter(d=>status(d)===i).length)
  const total=s.devices.length
  let offset=0
  const gap=counts.filter(Boolean).length>1?0.85:0
  return <div className="panel distribution">
    <div className="panelhead"><h2>设备处置状态分布</h2><button className="iconbtn" title="进入设备台账" onClick={()=>go(1)}><ChevronRight size={19}/></button></div>
    <div className="dist-body">
      <div className="donut">
        <svg viewBox="0 0 120 120">
          {!total&&<circle cx="60" cy="60" r="49" strokeWidth="14" stroke="#e7ebf2" fill="none"/>}
          {counts.map((count,i)=>{
            const length=count/total*100,start=offset
            offset+=length
            return count>0?<circle key={i} cx="60" cy="60" r="49" transform="rotate(-90 60 60)" pathLength="100" stroke={colors[i]} fill="none" strokeWidth={hover===i?17:14} strokeDasharray={Math.max(.1,length-gap)+' 100'} strokeDashoffset={-start-gap/2}
               onMouseEnter={()=>set(i)} onMouseLeave={()=>set(-1)} onClick={()=>go(1,statuses[i])}/>:null
          })}
        </svg>
        <div><strong>{hover<0?total:counts[hover]}</strong><span>{hover<0?'设备总数':statuses[hover]}</span></div>
      </div>
      <div className="dist-list">{statuses.map((name,i)=><button key={name} onMouseEnter={()=>set(i)} onMouseLeave={()=>set(-1)} onClick={()=>go(1,name)}>
        <i style={{background:colors[i]}}/><span>{name}</span><b>{counts[i]}</b><small>{rate(counts[i],total)}</small>
      </button>)}</div>
    </div>
  </div>
}

export function Dashboard({c}:{c:Ctx}){
  const {s,go}=c,{groups,inspected,unresolved}=look(s)
  const checked=groups.filter(g=>inspected(g.id)).length
  const pending=unresolved.filter(a=>a.status==='待处理').length
  const total=s.trend[s.trend.length-1]?.total,last=s.trend[s.trend.length-2]?.total
  const delta=last&&total!=null?(total-last)/last:null
  const cards=[
    {label:'设备总数',value:s.devices.length,unit:'台',sub:<>{groups.length} 个在用分组<span className="sep"/> {s.types.length} 种类型</>,page:1},
    {label:'今日巡检率',value:groups.length?num(100*checked/groups.length,1):'—',unit:'%',sub:<>已巡检 <b>{checked}</b> / {groups.length} 组</>,page:2},
    {label:'今日用电量',value:num(total,1),unit:'kWh',sub:<>较昨日 {delta==null?'—':<b className={delta>0?'danger':'success'}>{delta>0?<ArrowUpRight size={14}/>:delta<0?<ArrowDownRight size={14}/>:null}{num(Math.abs(delta)*100,1)}%</b>}</>,page:3},
    {label:'未结告警',value:unresolved.length,unit:'条',sub:<>待处理 <b>{pending}</b><span className="sep"/>处理中 <b>{unresolved.length-pending}</b></>,page:4}
  ]
  return <>
    <div className="metrics">{cards.map((v,i)=><button key={v.label} className={'panel metric m'+i} onClick={()=>go(v.page,i===3?'未结':'')}>
      <div>{v.label}</div><strong>{v.value}<small>{v.unit}</small></strong><span>{v.sub}</span><Art i={i}/>
    </button>)}</div>
    <div className="charts"><Trend s={s}/><Distribution c={c}/></div>
    <section className="panel recent">
      <div className="panelhead"><h2>最新告警</h2><button className="link subtle" onClick={()=>go(4)}>查看全部 <ArrowRight size={15}/></button></div>
      <AlertTable c={c} items={s.alerts.slice(0,6)} brief/>
    </section>
  </>
}
