import {useState,useEffect, type ReactNode} from 'react'
import {QrCode,Search,ChevronRight,ClipboardCheck,Download,ChevronLeft,ArrowLeft,FileJson,FileSpreadsheet,UserRound,Send,Database,ScanLine,Building2, Zap,BookOpen} from 'lucide-react'
import {type Ctx,type Route,type EventRow,look,api,statuses,kinds,num,dt} from './data'
import {states,operating,currentAssessment,careEvents,reviewState} from './model'
import {exportClick,standalone} from './service'
import {AlertTable,Tag,Empty} from './Dashboard'
import {displayEvent,operatorFilter} from './display'

export function Select({list,value,set,all}:{list:string[][]|string[],value:string,set:(v:string)=>void,all?:string}){
  return <select aria-label={all||'选择'} value={value} onChange={e=>set(e.target.value)}>{all&&<option value="">{all}</option>}{list.map(x=><option key={typeof x==='string'?x:x[0]} value={typeof x==='string'?x:x[0]}>{typeof x==='string'?x:x[1]}</option>)}</select>
}
function Table({cols,children}:{cols:string[],children:ReactNode}){
  if(Array.isArray(children)&&!children.length)return <Empty text="没有符合条件的记录"/>
  return <div className="table-wrap"><table><thead><tr>{cols.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
function Query({q,set}:{q:string,set:(v:string)=>void}){
  return <div className="query"><Search size={16}/><input aria-label="搜索" value={q} onChange={e=>set(e.target.value)} placeholder="搜索设备名称、编号"/></div>
}
export function Tabs({items,now,set}:{items:string[],now:string,set:(v:string)=>void}){
  return <div className="segments">{items.map(x=><button type="button" key={x} className={now===x?'on':''} onClick={()=>set(x)}>{x}</button>)}</div>
}
export function Page({c,route}:{c:Ctx,route:Route}){
  const {s,u,open,go,refresh}=c,{group,type,gl,gn,label,groups,groupDevices,inspected,status,target}=look(s)
  const [q,search]=useState(''),[st,filter]=useState(route.filter||''),[gid,groupSet]=useState(''),[running,setRunning]=useState(''),[tid,typeSet]=useState(''),[kind,kindSet]=useState(''),[view,setView]=useState('设备级')
  const [fault,chooseFault]=useState('')
  const groupList=<Select all="全部分组" list={s.groups.filter(g=>route.page!==1||!tid||g.type_id===Number(tid)).map(g=>[String(g.id),gn(g.id)])} value={gid} set={groupSet}/>
  const typeList=<Select all="全部类型" list={s.types.map(t=>[String(t.id),t.name])} value={tid} set={typeSet}/>
  const match=(id:number|null,g:number)=>(!gid||Number(gid)===g)&&(!tid||Number(tid)===group(g)?.type_id)&&(!q||label(id).toLowerCase().includes(q.trim().toLowerCase()))
  if(route.page===1){
    const devices=s.devices.filter(d=>match(d.id,d.group_id)&&(!running||running===operating(s,d))&&(!st||statuses[status(d)]===st))
    const counts=new Map<number,number>()
    for(const d of s.devices){
      const key=group(d.group_id)?.type_id
      if(key)counts.set(key,(counts.get(key)||0)+1)
    }
    return <section className="panel">
      <div className="device-types" role="group" aria-label="按设备类型筛选">
        {[{id:0,name:'全部设备'},...s.types].map(t=>
          <button key={t.id} type="button" aria-pressed={Number(tid)===t.id}
            onClick={()=>{typeSet(t.id?String(t.id):'');groupSet('')}}>
            {t.name}<span>{t.id?(counts.get(t.id)||0):s.devices.length}</span>
          </button>)}
      </div>
      <div className="toolbar"><Query q={q} set={search}/>{groupList}<Select all="运行状态" list={states} value={running} set={setRunning}/><Select all="全部状态" list={statuses} value={st} set={filter}/><small>共 {devices.length} 台</small></div>
      <Table cols={['设备名称 / 编号','设备类型','分组','安装位置','耗损率','运行状态','健康评估','处置状态','操作']}>{devices.map(d=><tr key={d.id} onClick={()=>open({type:'设备详情',id:d.id})}>
        <td><b>{d.name}</b><small>{d.code}</small></td><td>{type(group(d.group_id)?.type_id)}</td><td>{gl(d.group_id)}</td><td>{d.location}</td>
        <td>{d.wear==null?'未录入':<span className={d.wear>=70?'danger':''}>{num(d.wear)}%</span>}</td>
        <td><button onClick={e=>{e.stopPropagation();open({type:'变更运行状态',id:d.id})}}><Tag value={operating(s,d)}/></button></td>
        <td><button className="link" onClick={e=>{e.stopPropagation();go(11,'',d.id)}}>{currentAssessment(s,d)?.payload.score!=null?currentAssessment(s,d)!.payload.score+' 分 · '+currentAssessment(s,d)!.payload.grade:operating(s,d)==='运行'?'待评估':'查看档案'}</button></td>
        <td><Tag value={statuses[status(d)]}/></td><td><div className="inline"><button className="link">详情</button>{u.role==='管理员'&&!d.retired&&<button className="link" onClick={e=>{e.stopPropagation();open({type:'录入耗损率',id:d.id})}}>录入耗损</button>}</div></td>
      </tr>)}</Table></section>
  }
  if(route.page===2){
    const checks=s.inspections.filter(a=>!tid||a.device_id===Number(tid))
    return <>
    <div className="notice"><ClipboardCheck size={18}/>今日已巡检 {groups.filter(g=>inspected(g.id)).length} / {groups.length} 组。扫码或选择分组，提交组巡检后可逐台排查。</div>
    <div className="groups">{groups.map(g=>{
      const r=inspected(g.id)
      return <section key={g.id} className="panel gcard"><div className="panelhead"><h2>{gn(g.id)}</h2><Tag value={!r?'未巡检':r.result==='异常'?'异常':'已巡检'}/></div>
        <p>在用设备 {groupDevices(g.id).length} 台　{r?dt(r.time)+' · '+r.operator:'今日尚未提交'}</p>
        <div className="actions"><button className="link" onClick={()=>go(12,'',groupDevices(g.id)[0]?.id)}>AI 问诊</button><button className="btn" onClick={()=>open({type:'巡检二维码',gid:g.id})}><QrCode size={16}/>二维码</button><button className="btn soft" onClick={()=>go(9,'',g.id)}>进入巡检 <ChevronRight size={15}/></button></div></section>
    })}</div>
    <section className="panel"><div className="toolbar"><h2>近期巡检</h2>
      <Select all="全部巡检对象" list={s.devices.map(d=>[String(d.id),label(d.id)])} value={tid} set={typeSet}/>
      <small>共 {checks.length} 条</small>
      <button className="link" onClick={()=>go(6,'巡检',Number(tid)||undefined)}>查看全部</button></div>
      <Table cols={['时间','分组','巡检对象','结果','备注','操作员']}>{checks.slice(0,10).map(a=><tr key={a.id}><td>{dt(a.time)}</td><td>{gl(a.group_id)}</td><td>{a.device_id?<button className="link" onClick={()=>open({type:'设备详情',id:a.device_id!,mode:'checks'})}>{label(a.device_id)}</button>:'整组'}{a.phase&&<small>{a.phase} · {a.source}</small>}</td><td><Tag value={a.result}/></td><td className="wrap">{a.note||'—'}</td><td>{a.operator}</td></tr>)}</Table>
    </section></>
  }
  if(route.page===3){
    const units=view==='设备级'
    const items=s.analysis.filter(a=>Boolean(a.device_id)===units&&match(a.device_id,a.group_id)&&(!st||a.status===st))
    return <>
      <div className="notice"><Zap size={18}/>{units?'与同日、同类型的其他设备比较，至少 3 台。':'按组内已录入设备计算每台均值，与同日、同类型的其他组比较，至少 2 组。'}基线取参照值中位数，严格超过基线的 120% 时告警。</div>
      <section className="panel"><div className="toolbar"><Tabs items={['设备级','分组级']} now={view} set={v=>{setView(v);search('')}}/>
        <input aria-label="统计日" type="date" max={s.today} value={s.day} onChange={e=>{if(e.target.value)refresh(e.target.value)}}/>{typeList}{groupList}
        <Select all="全部判断" list={['正常','异常','样本不足']} value={st} set={filter}/>
      </div>
      <Table cols={[units?'设备 / 编号':'分组',units?'所属分组':'已录入',units?'用电量 (kWh)':'单台均值 (kWh)','参照数量','中位数基线','告警阈值','判断',units?'操作员':'设备类型']}>{items.map(a=><tr key={a.device_id||'g'+a.group_id}>
        <td>{units?label(a.device_id):gn(a.group_id)}</td><td>{units?gl(a.group_id):a.size+' 台'}</td><td><b>{num(a.value,4)}</b></td><td>{a.refs} {units?'台':'组'}</td>
        <td>{num(a.baseline,4)}</td><td>{num(a.threshold,4)}</td><td><Tag value={a.status}/></td>
        <td>{units?s.readings.find(r=>r.device_id===a.device_id)?.operator:type(a.type_id)}</td>
      </tr>)}</Table><div className="footnote">仅展示所选日期已录入的数据。修正同一天的读数会保留历史版本，并按最新值重新比较。</div></section>
    </>
  }
  if(route.page===4){
    const faults=[...new Set(s.alerts.filter(a=>a.kind==='巡检告警').map(a=>a.fault_type||a.metric||'').filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'))
    const items=s.alerts.filter(a=>(match(a.device_id,a.group_id)||(!gid||Number(gid)===a.group_id)&&!!q.trim()&&[a.metric,a.fault_type,a.cause].some(t=>t?.includes(q.trim())))&&(!fault||fault===(a.fault_type||a.metric))&&(!kind||kind===a.kind)&&(!st||(st==='未结'?a.status!=='已处理':a.status===st||reviewState(a)===st)))
    return <section className="panel"><div className="toolbar"><Query q={q} set={search}/>{groupList}<Select all="全部告警类型" list={kinds} value={kind} set={v=>{kindSet(v);chooseFault('')}}/>{(!kind||kind==='巡检告警')&&<Select all="全部故障类型" list={faults} value={fault} set={chooseFault}/>}<Select all="全部状态" list={['未结','待复核','已确认','已忽略','待处理','处理中','已处理']} value={st} set={filter}/><small>共 {items.length} 条</small></div><AlertTable c={c} items={items}/></section>
  }
  if(route.page===5)return <section className="panel"><div className="toolbar"><Query q={q} set={search}/>{groupList}<Select all="全部状态" list={['待检修','待复核','待返修','已完成']} value={st} set={filter}/></div>
    <Table cols={['维修单','设备 / 分组','维修内容','关联告警','登记时间 / 人员','状态','操作']}>{s.repairs.filter(r=>match(r.device_id,r.group_id)&&(!st||r.status===st)).map(r=><tr key={r.id} onClick={()=>open({type:'维修详情',rid:r.id})}>
      <td>WX-{String(r.id).padStart(3,'0')}</td><td>{target(r)}</td><td className="wrap">{r.note}</td><td>{r.alert_id?'#'+r.alert_id+' '+s.alerts.find(a=>a.id===r.alert_id)?.kind:'—'}</td><td>{dt(r.time)}<small>{r.operator}</small></td><td><Tag value={r.status}/></td><td><button className="link">{r.status==='已完成'?'详情':'复核'}</button></td>
    </tr>)}</Table></section>
  if(route.page===6)return <HistoryPage c={c} filter={route.filter} did={route.id}/>
  if(route.page===7)return <ExportPage/>
  return <div className="config">
    <section className="panel settings"><h2><UserRound/>操作员身份</h2><p>当前为 {u.operator} · {u.role}。操作记录会保留所选姓名，系统未启用登录验证。</p><button className="btn" onClick={()=>open({type:'切换操作员'})}>切换操作员</button></section>
    <section className="panel settings"><h2><Building2/>设备类型与分组</h2><p>共 {s.types.length} 种类型，按类型分组，每组最多 10 台。设备退役后仍保留原有标识。</p><button className="btn" onClick={()=>open({type:'设备类型'})}>查看设备类型</button></section>
    <section className="panel settings"><h2><Send/>飞书群机器人 <Tag value={s.feishu?'已配置':'未配置'}/></h2><p>在服务端设置环境变量 <code>FEISHU_WEBHOOK</code> 后重启。如需签名校验，同时配置 <code>FEISHU_SECRET</code>。只推送新触发的告警，发送结果见告警详情。</p><button className="link" onClick={()=>go(4)}>前往告警中心 <ChevronRight size={16}/></button></section>
    <section className="panel settings"><h2><Database/>数据与时间</h2><p>数据保存在运行服务的电脑上。日期和操作时间统一使用中国标准时间（UTC+8），耗损与功耗均由人工录入。</p><button className="link" onClick={()=>go(7)}>导出数据 <ChevronRight size={16}/></button></section>
  </div>
}

export function GroupPage({c,id}:{c:Ctx,id:number}){
  const {s,go,open}=c,{gn,groupDevices,group,inspected,status}=look(s)
  const r=inspected(id)
  return <main className="mobilepage"><button className="link subtle" onClick={()=>go(2)}><ArrowLeft size={16}/>巡检管理</button>
    {!group(id)?<Empty text="未找到该分组"/>:<>
    <section className="panel gcard"><div className="panelhead"><h1>{gn(id)}</h1><Tag value={r?r.result:'未巡检'}/></div>
      <p>{s.today} · {groupDevices(id).length} 台在用设备</p>
      {r&&<p>{r.time.slice(11,16)}　{r.operator} · {r.note||'已完成组巡检'}</p>}
      <button className="btn primary full" onClick={()=>open({type:'分组巡检',gid:id})}><ScanLine size={18}/>提交分组巡检</button>
      <button className="btn soft full" onClick={()=>open({type:'设备巡检标准查询',gid:id})}><BookOpen size={18}/>设备巡检标准查询</button>
    </section>
    <section className="panel"><div className="panelhead"><h2>逐台排查</h2><button className="link" onClick={()=>open({type:'录入用电量',gid:id})}>录入用电量</button></div>
      {groupDevices(id).map(d=>{
        const check=s.inspections.find(a=>a.device_id===d.id&&a.time.startsWith(s.today))
        return <div className="row" key={d.id}><button className="left" onClick={()=>open({type:'设备详情',id:d.id})}><b>{d.name} · {d.code}</b><small>{statuses[status(d)]}　{check?'今日排查'+check.result:'今日未排查'}</small></button>
          <button className="link" onClick={()=>go(12,'',d.id)}>AI 问诊</button><button className="btn" onClick={()=>open({type:'逐台排查',gid:id,id:d.id})}>排查</button></div>
      })}
    </section>
    <section className="panel"><div className="panelhead"><h2>待复核维修</h2></div>
      {s.repairs.filter(a=>a.group_id===id&&a.status!=='已完成').map(a=><div key={a.id} className="row"><span>{a.note}</span><button className="link" onClick={()=>open({type:'维修详情',rid:a.id})}>复核</button></div>)}
      {!s.repairs.some(a=>a.group_id===id&&a.status!=='已完成')&&<p className="footnote">本组暂无待复核维修</p>}
    </section></>}
  </main>
}
function HistoryPage({c,filter,did}:{c:Ctx,filter?:string,did?:number}){
  const {s,open}=c,{gn,label}=look(s)
  const defaults={start:'',end:'',device_id:'',group_id:'',operator:'',kind:'',category:''}
  const [f,set]=useState({...defaults,category:filter||'',device_id:String(did||'')}),[page,turn]=useState(1)
  const [data,load]=useState<{items:EventRow[],total:number}>({items:[],total:0})
  const [failed,fail]=useState(false)
  const query=new URLSearchParams(Object.entries({...f,operator:operatorFilter(f.operator)}).filter(([,v])=>v!=='')).toString()
  useEffect(()=>{
    let ok=true
    const tid=setTimeout(()=>api<typeof data>('history?'+query+'&page='+page).then(d=>{if(ok){load({...d,items:d.items.map(displayEvent)});fail(false)}}).catch(()=>{if(ok)fail(true)}),130)
    return ()=>{ok=false;clearTimeout(tid)}
  },[page,query,s.time])
  function update(k:string,v:string){set({...f,[k]:v});turn(1)}
  return <section className="panel">
    <div className="toolbar">
      <input type="date" aria-label="起始日期" max={f.end||s.today} value={f.start} onChange={e=>update('start',e.target.value)}/>至
      <input type="date" aria-label="结束日期" min={f.start} max={s.today} value={f.end} onChange={e=>update('end',e.target.value)}/>
      <Select all="全部记录" list={['设备','分组','设备类型','耗损','功耗','周能耗','能耗基准','巡检','告警','维修',...careEvents]} value={f.category} set={v=>update('category',v)}/>
      <Select all="全部设备" list={s.devices.map(d=>[String(d.id),label(d.id)])} value={f.device_id} set={v=>update('device_id',v)}/>
      <Select all="全部分组" list={s.groups.map(g=>[String(g.id),gn(g.id)])} value={f.group_id} set={v=>update('group_id',v)}/>
      <input placeholder="操作员" value={f.operator} maxLength={30} onChange={e=>update('operator',e.target.value)}/>
      <Select all="全部告警类型" list={kinds} value={f.kind} set={v=>update('kind',v)}/>
      <button className="link" onClick={()=>{set(defaults);turn(1)}}>重置</button>
    </div>
    <div className="summary"><span>共 {data.total} 条记录</span><div className="inline">{['csv','json'].map(fmt=><a className="link" onClick={exportClick} href={'/api/export?table=history&fmt='+fmt+'&'+query} key={fmt}><Download size={14}/>{fmt.toUpperCase()}</a>)}</div></div>
    {failed?<Empty text="历史查询失败"/>:<Table cols={['操作时间','操作','设备 / 分组','记录详情','操作员','追溯']}>{data.items.map(e=><tr key={e.id} onClick={()=>open({type:'操作快照',event:e})}>
      <td>{dt(e.time)}</td><td>{e.action}</td><td>{String(e.snapshot.device_code||e.snapshot.group_name||e.snapshot.name||'—')}</td><td className="wrap">{e.detail}</td><td>{e.operator}</td><td><button className="link">查看</button></td>
    </tr>)}</Table>}
    <div className="summary"><small>周能耗按周一筛选，日用电按统计日，其余按操作日</small><div className="inline"><button className="iconbtn" disabled={page===1} onClick={()=>turn(page-1)} aria-label="上一页"><ChevronLeft size={18}/></button>{page} / {Math.max(1,Math.ceil(data.total/20))}<button className="iconbtn" disabled={page*20>=data.total} onClick={()=>turn(page+1)} aria-label="下一页"><ChevronRight size={18}/></button></div></div>
  </section>
}
function ExportPage(){
  const tables=[['all','全部数据与操作快照'],['devices','设备台账'],['types','设备类型'],['groups','设备分组'],['inspections','巡检与排查'],['wear','耗损变更'],['power','每日用电与修正记录'],['weekly','周能耗与修正记录'],['week_rules','冬夏季能耗基准'],['care','运行状态、评估、诊断与节能经验'],['cases','节能行业案例'],['alerts','告警处理与能耗复核'],['repairs','维修与复核'],['history','全部操作历史']]
  return <section className="panel"><div className="panelhead"><h2>结构化数据导出</h2></div><div className="footnote">导出当前数据库完整记录，CSV 可用 Excel 打开。按条件导出请前往历史查询。</div>
    {tables.map(([key,label])=><div className="row" key={key}><b>{label}</b><div className="inline"><a className="btn" onClick={exportClick} href={'/api/export?fmt=json&table='+key}><FileJson size={16}/>JSON</a><a className="btn" onClick={exportClick} href={'/api/export?fmt=csv&table='+key}><FileSpreadsheet size={16}/>CSV</a></div></div>)}
  </section>
}
