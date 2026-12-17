import {useState, type ReactNode, type FormEvent} from 'react'
import {X,Search,Copy,Download,ChevronRight,ExternalLink} from 'lucide-react'
import {type Ctx,type Modal,type User,dt,num,look,kinds,statuses,deliveryLabel} from './data'
import {Kind,Tag,Empty,Reason} from './Dashboard'
import {StateForm,Properties} from './Health'
import {Experience} from './Advice'
import {InspectionStandards} from './InspectionStandards'
import {needsReview,reviewState} from './model'
import {groupQR,groupURL,standalone} from './service'
import {RuleFields,WeekFields} from './Weekly'
import {monday,shift,weekInfo,judgment} from './weekly-model.js'
import {Select,Tabs} from './Pages'
import {displaySnapshot} from './display'

export function Dialog({c,m,busy,error}:{c:Ctx,m:Modal,busy:boolean,error:string}){
  const {open,u,go,save,s,toast}=c
  const {dev,group,groups,inspected,gl,gn,label,groupDevices,type,status,target}=look(s)
  const title=m.type
  const [recordView,selectView]=useState(m.mode==='checks'?1:m.mode==='alerts'?2:0)
  const [gid,groupSet]=useState(String(m.gid||dev(m.id)?.group_id||groups[0]?.id||''))
  const [did,devSet]=useState(String(m.id||0))
  const [base,setBase]=useState(s.origins[0]),[term,setTerm]=useState(''),[flag,setFlag]=useState('正常')
  const [role,setRole]=useState<string>(u.role),[op,person]=useState(u.operator==='巡检员'?'':u.operator)
  const [mode,setMode]=useState(m.mode||''),[note,desc]=useState(''),[date,day]=useState(m.mode==='today'?s.today:s.day)
  const [week,pickWeek]=useState(m.mode||monday(s.today))
  const weekStart=monday((title==='录入日能耗'||title==='录入周能耗')&&m.mode?m.mode:s.today)
  const weekEnd=shift(weekStart,6)<s.today?shift(weekStart,6):s.today
  const [values,read]=useState<Record<number,string>>({})
  const [warn,warning]=useState('')
  const [tid,choose]=useState(0)
  const [ids,setIds]=useState<number[]>(m.id?[m.id]:[])
  const [decision,decide]=useState('已确认')
  const [aid,selectAlert]=useState(m.mode==='alert'?String(m.id):'')
  const d=dev(+did),a=s.alerts.find(a=>a.id===m.id),r=s.repairs.find(r=>r.id===m.rid)
  const qr=title==='巡检二维码'?groupQR(base,gid):''
  const url=groupURL(base,gid)
  const groupChoice=<label>设备分组<Select list={groups.map(g=>[String(g.id),gn(g.id)])} value={gid} set={v=>{groupSet(v);devSet('0')}}/></label>
  const available=s.devices.filter(v=>!v.retired)
  const deviceChoice=<label>选择设备<Select all="请选择设备" list={available.map(v=>[String(v.id),label(v.id)+' / '+gl(v.group_id)])} value={did==='0'?'':did} set={devSet}/></label>
  const input=(label:string,name:string,init='',required=true)=><label>{label}<input name={name} required={required} defaultValue={init} maxLength={80}/></label>
  const notes=(label:string,required=true)=><label>{label}<textarea rows={3} placeholder="填写现场情况或处理说明" maxLength={500} required={required} value={note} onChange={e=>desc(e.target.value)}/></label>
  const result=<label>检查结果<Tabs items={['正常','异常']} now={flag} set={setFlag}/></label>
  const info=(pairs:[string,ReactNode][])=> <dl>{pairs.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v??'—'}</dd></div>)}</dl>
  const opField=<label>操作员姓名<input required aria-label="操作员姓名" list="staff" placeholder="输入姓名" value={op} maxLength={30} onChange={e=>person(e.target.value)}/><datalist id="staff">{['陈明','周宁','林晓','王磊'].map(n=><option key={n}>{n}</option>)}</datalist></label>
  const submit=(name='保存',withOp=true)=><>
    {withOp&&opField}
    <div className="footer"><button type="button" onClick={()=>open(null)} className="btn">取消</button><button type="submit" disabled={busy} className="btn primary">{busy?'保存中…':name}</button></div>
  </>
  const button=(name:string,f:()=>void,primary=false)=><button type="button" className={'btn '+(primary?'primary':'')} onClick={f}>{name}</button>
  async function form(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    warning('')
    const body=Object.fromEntries(new FormData(e.currentTarget).entries())
    const operator=op.trim()
    if(!operator)return warning('请填写操作员姓名')
    async function write(path:string,params:object,msg:string){
      const ok=await save(path,{...params,operator},msg)
      if(ok&&operator!==u.operator)c.changeUser({...u,operator})
      return ok
    }
    switch(title){
      case '新增节能经验':
        await write('care',{event:'自有经验',device_id:null,detail:body.type+' · '+body.feature,payload:body},'经验已加入知识库')
        break
      case '批量设置基准':case '设置能耗基准':{
        if(!ids.length)return warning('至少选择一台设备')
        const transition_months=String(body.transition_months||'').split(',').filter(Boolean).map(Number)
        if(transition_months.length>10||transition_months.length&&Number(body.transition_min)>=Number(body.transition_max))return warning('请检查过渡季月份和上下限')
        delete body.transition_months
        const rule=Object.fromEntries(Object.entries(body).map(([k,v])=>[k,Number(v)]))
        if(rule.winter_from===rule.summer_from)return warning('冬夏季的起始月份不能相同')
        if(rule.winter_min>=rule.winter_max||rule.summer_min>=rule.summer_max)return warning('上限须大于下限')
        if(await write('week_rules',{...rule,transition_months,device_id:ids[0],device_ids:ids},'已保存 '+ids.length+' 台设备的能耗基准'))go(10,undefined,ids[0])
        break
      }
      case '录入日能耗':{
        if(!m.id||!week||week<weekStart||week>weekEnd)return warning('日期必须在所选自然周内，且不得晚于今天')
        await write('power',{day:week,week_start:weekStart,values:{[m.id]:Number(body.value)}},'已保存日用电量并重新分析')
        break
      }
      case '录入周能耗':{
        if(!week||week<weekStart||week>weekEnd)return warning('日期必须在所选自然周内，且不得晚于今天')
        const start=monday(week),value=Number(body.value),limits=weekInfo(s,m.id!,start)
        if(!limits)return warning('请先设置该设备的基准')
        const outcome=judgment(value,limits)
        if(await write('weekly',{day:week,week_start:weekStart,value,device_id:m.id},'已保存周能耗 · '+outcome+(outcome==='偏高'?' · 待复核':outcome==='偏低'?' · 仅标记异常':'')))go(10,start,m.id)
        break
      }
      case '切换操作员':c.changeUser({operator,role:role as User['role']});open(null);toast('已切换为 '+operator);break
      case '新增设备':case '编辑设备':
        if(!body.type_id)return warning('请先新增设备类型')
        await write('devices',{...body,id:m.id,type_id:Number(body.type_id),retired:!!d?.retired},'设备信息已保存');break
      case '设备类型':
        if(await write('types',{id:tid||undefined,name:term},'设备类型已保存'))open({type:'设备类型',mode:String(Date.now())})
        break
      case '录入耗损率':
        if(!d)return warning('请选择设备')
        await write('wear',{device_id:d.id,value:Number(body.value)},Number(body.value)>=70?'已保存，耗损已达阈值':'已保存耗损记录');break
      case '录入用电量':{
        const pairs=Object.entries(values).filter(([,v])=>v!=='').map(([k,v])=>[k,Number(v)])
        if(!pairs.length)return warning('请至少填写一台设备的日耗电量')
        if(await write('power',{day:date,values:Object.fromEntries(pairs)},'已保存 '+pairs.length+' 条读数并重新分析')){
          if(!m.gid)go(3,'',Date.now())
        }
        break
      }
      case '逐台排查':case '分组巡检':
        if(!gid)return warning('没有在用分组')
        if(await write('inspections',{device_id:m.id,group_id:+gid,note,result:flag},'已提交'+title)&&!m.id&&flag==='异常')go(9,'',+gid)
        break
      case '登记维修':
        if(!aid&&!d)return warning('请指定设备或关联告警')
        await write('repairs',{device_id:aid?null:d?.id,alert_id:aid?+aid:null,note},'已登记维修，等待复核');break
      case '维修详情':
        await write('review',{id:m.rid,passed:flag==='正常',note},flag==='正常'?'复核完成':'已标记待返修');break
      case '告警详情':
        if(a&&needsReview(a)){
          await write('week_review',{id:a.id,decision,value:a.value,rule_id:a.rule_id,note},'预警'+decision)
          break
        }
        await write('close',{id:m.id,note},'告警已处理');break
    }
  }
  function contents(){
    if(title==='变更运行状态'&&d)return <StateForm c={c} d={d}/>
    if(title==='新增节能经验')return <><Experience c={c} id={m.id!}/>{submit('保存经验')}</>
    if(title==='批量设置基准')return <>
      <div className="between"><h3>已选择 {ids.length} 台</h3>
        <button type="button" className="link" onClick={()=>setIds(available.filter(v=>group(v.group_id)?.type_id===group(d?.group_id)?.type_id).map(v=>v.id))}>选择同类型</button>
        <button type="button" className="link" onClick={()=>setIds(available.map(v=>v.id))}>全选</button>
        <button type="button" className="link" onClick={()=>setIds([])}>清空</button></div>
      <div className="batch-list">{available.map(v=><label className="checkbox" key={v.id}><input type="checkbox" checked={ids.includes(v.id)} onChange={e=>setIds(e.target.checked?[...ids,v.id]:ids.filter(z=>z!==v.id))}/>{label(v.id)}</label>)}</div>
      <p>以下面的设备为模板，将统一范围应用于已选设备。</p>
      <RuleFields s={s} id={m.id!}/>{submit('应用到 '+ids.length+' 台设备')}</>
    if(title==='设置能耗基准')return <><RuleFields s={s} id={m.id!}/>{submit('保存基准')}</>
    if(title==='录入日能耗')return <>
      <h3>{label(m.id)}</h3>
      <div className="wk-preview"><b>{weekStart} 至 {shift(weekStart,6)}</b>只能录入此周内已到的日期。修改将保留历史，不会覆盖独立周报。</div>
      <label>用电日期<input type="date" name="day" min={weekStart} max={weekEnd} required value={week} onChange={e=>pickWeek(e.target.value)}/></label>
      {s.daily[m.id!]?.[week]!=null&&<small>原日读数 {num(s.daily[m.id!][week],4)} kWh</small>}
      <label>日用电量（kWh）<input type="number" key={week} step=".0001" min="0" max="1000000000" name="value" required placeholder="输入当天用电量"/></label>
      {submit('保存日能耗')}</>
    if(title==='录入周能耗')return <><WeekFields s={s} id={m.id!} day={week} setDay={pickWeek}/>{submit('保存周能耗')}</>
    if(title==='切换操作员')return <>{opField}<label>操作员角色<Tabs items={['管理员','操作员']} now={role} set={setRole}/></label><p>管理员可维护设备、类型和耗损率。姓名将用于后续操作留痕。</p>{submit('确认切换',false)}</>
    if(title==='快速搜索'){
      const q=term.toLowerCase().trim()
      const hits=s.devices.filter(d=>(label(d.id)+d.location).toLowerCase().includes(q))
      const found=groups.filter(g=>gn(g.id).includes(q))
      return <><div className="query"><Search size={17}/><input autoFocus placeholder="搜索名称、编号、位置或分组" value={term} onChange={e=>setTerm(e.target.value)}/></div>
        <div className="results">{found.map(g=><button type="button" key={g.id} onClick={()=>go(9,'',g.id)}>{gn(g.id)}<small>分组巡检</small></button>)}
        {hits.map(d=><button type="button" key={d.code+'-'+d.id} onClick={()=>open({type:'设备详情',id:d.id})}>{label(d.id)}<small>{gl(d.group_id)}</small></button>)}
        {!found.length&&!hits.length&&<Empty text="未找到相关设备或分组"/>}</div></>
    }
    if(title==='设备类型')return <>
      <div className="results short">{s.types.map(t=><div className="row" key={t.id}><b>{t.name}</b><span>{s.devices.filter(v=>group(v.group_id)?.type_id===t.id).length} 台</span>{u.role==='管理员'&&<button type="button" className="link" onClick={()=>{choose(t.id);setTerm(t.name)}}>编辑</button>}</div>)}</div>
      {u.role==='管理员'&&<><label>{tid?'修改类型名称':'新增类型'}<input required value={term} maxLength={80} onChange={e=>setTerm(e.target.value)} placeholder="输入设备类型名称"/></label>{!!tid&&button('取消编辑',()=>{choose(0);setTerm('')})}{submit(tid?'保存更改':'新增类型')}</>}
    </>
    if(title==='新增设备'||title==='编辑设备')return <>
      <div className="fields">{input('设备名称','name',d?.name)}{input('设备编号','code',d?.code)}
        <label>设备类型<select required name="type_id" defaultValue={group(d?.group_id)?.type_id}>{s.types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        {input('设备型号（选填）','model',d?.model,false)}
      </div>{input('安装位置','location',d?.location)}
      {d?<p>如需报废或恢复使用，请从设备详情进入「变更状态」登记审批。</p>:<p>根据设备类型自动编组，每组最多 10 台。</p>}
      {!s.types.length&&button('新增设备类型',()=>open({type:'设备类型'}))}{submit()}
    </>
    if(title==='设备详情'&&d){
      const checks=s.inspections.filter(x=>x.device_id===d!.id),last=s.wear.find(w=>w.device_id===d!.id)
      const alerts=s.alerts.filter(x=>x.device_id===d!.id)
      const tabs=['设备信息','单机巡检 '+checks.length,'本机告警 '+alerts.length]
      const heading=<>
        <div className="between"><h2>{label(d.id)}</h2><Tag value={statuses[status(d)]}/></div>
        <div className="device-tabs"><Tabs items={tabs} now={tabs[recordView]} set={v=>selectView(tabs.indexOf(v))}/></div>
      </>
      if(recordView===1)return <>{heading}
        {!checks.length&&<Empty text="暂无单机巡检记录"/>}
        <div className="unit-log">{checks.map(x=>{
          const linked=alerts.find(a=>a.inspection_id===x.id||a.recheck_id===x.id)
          return <article key={x.id}>
            <div className="between"><b>{x.phase||'逐台排查'} · #{x.id}</b><Tag value={x.result}/></div>
            <small>{dt(x.time)}　{x.operator}{x.source&&' · '+x.source}</small>
            <p>{x.note||'未填写备注'}</p>
            {linked&&<button type="button" className="link" onClick={()=>open({type:'告警详情',id:linked.id})}>关联告警 #{linked.id} · {linked.status} <ChevronRight size={14}/></button>}
          </article>
        })}</div>
        {button('查看巡检历史',()=>go(6,'巡检',d.id))}
      </>
      if(recordView===2)return <>{heading}
        {!alerts.length&&<Empty text="暂无本机告警"/>}
        <div className="unit-log">{alerts.map(a=><button type="button" key={a.id} onClick={()=>open({type:'告警详情',id:a.id})}>
          <span className="between"><b>{a.kind} · #{a.id}</b><Tag value={reviewState(a)||a.status}/></span>
          <small>{dt(a.time)}　{a.operator}{a.source&&' · '+a.source}</small>
          <span><Reason a={a}/></span>
          {a.cause&&<span>排查原因　{a.cause}</span>}
          <span className="link">查看告警详情 <ChevronRight size={14}/></span>
        </button>)}</div>
        {button('查看告警历史',()=>go(6,'告警',d.id))}
      </>
      return <>{heading}
        {info([['所属分组',gn(d.group_id)],['型号',d.model||'—'],['安装位置',d.location],['建档时间',dt(d.created)],['当前耗损率',d.wear==null?'未录入':num(d.wear)+'%'],['最近耗损录入',last&&dt(last.time)+' · '+last.operator],['最近逐台排查',checks[0]&&dt(checks[0].time)+' · '+checks[0].result]])}
        <Properties c={c} d={d}/>
        {alerts.filter(a=>a.status!=='已处理').map(a=><button type="button" className="between alertbtn" key={a.id} onClick={()=>open({type:'告警详情',id:a.id})}><Kind kind={a.kind}/><Tag value={a.status}/><ChevronRight size={16}/></button>)}
        <div className="inline wrap">{button('操作历史',()=>go(6,'',d!.id))}{!d.retired&&button('能耗优化',()=>go(10,undefined,d!.id))}{u.role==='管理员'&&button('编辑设备',()=>open({type:'编辑设备',id:d!.id}))}{!d.retired&&button('登记维修',()=>open({type:'登记维修',id:d!.id}))}{!d.retired&&u.role==='管理员'&&button('录入耗损率',()=>open({type:'录入耗损率',id:d!.id}),true)}</div>
      </>
    }
    if(title==='录入耗损率')return <>{deviceChoice}
      {d&&<p>上次耗损率　{d.wear==null?'未录入':num(d.wear)+'%'}</p>}
      <label>新耗损率（%）<input name="value" type="number" step="0.01" min={0} max={100} required placeholder="0 – 100"/></label>
      <div className="notice">达到 70% 时提醒安排维修或评估退役。恢复到 70% 以下后，再次达到阈值才会重新通知。</div>
      {submit('保存耗损率')}</>
    if(title==='录入用电量')return <>
      <div className="fields"><label>统计日期<input required type="date" value={date} max={s.today} onChange={e=>{day(e.target.value);read({});if(e.target.value)c.refresh(e.target.value)}}/></label>{groupChoice}</div>
      <p>仅保存已填写的读数，可切换分组连续录入。输入新值可修正当天记录。切换日期将清空未提交值。</p>
      <div className="powerlist">{groupDevices(+gid).map(d=>{
        const old=s.day===date?s.readings.find(x=>x.device_id===d.id)?.value:null
        return <label className="reading" key={d.id}><span>{d.name}<small>{d.code}</small></span><input aria-label={d.code} value={values[d.id]??''} type="number" min="0" max="1000000000" step="0.0001" placeholder={old!=null?'原值 '+old:'未录入'} onChange={e=>read({...values,[d.id]:e.target.value})}/><small>kWh</small></label>
      })}</div>{submit('保存并分析 ('+Object.values(values).filter(Boolean).length+')')}</>
    if(title==='分组巡检'||title==='逐台排查')return <>
      {m.id?<h2>{label(m.id)} · {gl(+gid)}</h2>:groupChoice}
      {!m.id&&<p>在用 {groupDevices(+gid).length} 台　{inspected(+gid)?'今日已提交，可补充巡检':'今日未巡检'}</p>}
      {button('AI 问诊',()=>go(12,'',m.id||groupDevices(+gid)[0]?.id))}
      {result}{notes(flag==='异常'?'异常情况':'备注（选填）',flag==='异常')}{submit(flag==='异常'&&!m.id?'提交并逐台排查':'提交记录')}</>
    if(title==='告警详情'&&a){
      const repair=s.repairs.find(x=>x.alert_id===a!.id)
      if(a.kind==='巡检告警'){
        const inspection=s.inspections.find(x=>x.id===a.inspection_id&&x.device_id===a.device_id)
        const recheck=s.inspections.find(x=>x.id===a.recheck_id&&x.device_id===a.device_id)
        const device=dev(a.device_id)
        return <>
          <div className="between"><Kind kind={a.kind}/><Tag value={a.status}/></div>
          <h2>{target(a)}</h2>
          <div className="alertreason"><Reason a={a}/><p>{inspection?.note.replace(/^[^。]*。/,'')}</p></div>
          {info([['告警编号','#'+a.id+' · '+a.source],['所属分组',gl(a.group_id)],['触发巡检','#'+a.inspection_id+' · '+dt(a.time)],['巡检人',a.operator],[a.fault_type?'示例正常值':'上次正常读数',num(a.baseline)+' '+a.unit],['触发条件',a.metric+' > '+num(a.threshold)+' '+a.unit],['排查原因',a.cause],['处理说明',recheck?.note.replace(/^[^。]*。/,'')||a.resolution],['复测记录','#'+a.recheck_id+' · '+num(recheck?.value??a.verified_value)+' '+a.unit],['复核人',a.handler+' · '+dt(a.handled_at)]])}
          <small>现场判断请以设备说明书和项目规程为准。</small>
          <div className="inline wrap">{device&&button('查看单机巡检',()=>open({type:'设备详情',id:device.id,mode:'checks'}))}
            {device&&button('AI 问诊',()=>go(12,String(a.id),device.id),true)}</div>
        </>
      }
      const isWeek=a.kind===kinds[3],wear=a.kind===kinds[0],unit=wear?'%':' kWh'
      return <>
        <div className="between"><Kind kind={a.kind}/><Tag value={a.status}/></div>
        <h2>{target(a)}</h2>
        <div className="alertreason"><Reason a={a}/><p>{wear?'请安排维修或评估退役。':'检查负载、运行时长及设备状态。'}{!a.is_above&&' 此次异常已解除。'}</p></div>
        {info([['告警编号','#'+a.id],[isWeek?'统计周':'统计日',isWeek?a.day+' 至 '+shift(a.day,6):a.day],['所属分组',gl(a.group_id)],['当前值',num(a.value,4)+unit],[isWeek?'触发时动态基线':wear?'固定基线':'参照中位数',num(a.baseline,4)+unit],['触发条件',(isWeek&&a.value<a.threshold?'< ':wear?'≥ ':'> ')+num(a.threshold,4)+unit+(wear||isWeek?'':'（基线 +20%）')],
          ...(isWeek?[[a.season+'范围',num(a.lower)+' – '+num(a.upper)+' kWh'] as [string,string]]:!wear?[['参照数量',a.refs+(a.device_id?' 台':' 组')] as [string,string]]:[]),['触发时间',dt(a.time)],['操作员',a.operator],['飞书通知',deliveryLabel(a)],
          ...(a.resolution?[['处理说明',a.resolution],['处理人',a.handler+' · '+dt(a.handled_at)]] as [string,string][]:[])])}
        {!!(a.device_id||groupDevices(a.group_id).length)&&button('AI 问诊',()=>go(12,String(a!.id),a!.device_id||groupDevices(a!.group_id)[0]?.id))}
        {isWeek&&reviewState(a)&&<div className="notice">预警复核 · {reviewState(a)}　{a.reviewer&&a.reviewer+' · '+dt(a.reviewed_at)+' · '+a.review_note}</div>}
        {isWeek&&button('查看周能耗趋势',()=>go(10,a.day,a.device_id!))}
        {repair&&button('查看关联维修单 · '+repair.status,()=>open({type:'维修详情',rid:repair.id}),true)}
        {needsReview(a)&&<><label>人工复核<Tabs items={['已确认','已忽略']} now={decision} set={decide}/></label>
          {notes('复核意见')}<p>确认后可关联维修，忽略后关闭告警。两种操作均留痕。</p>{submit('提交复核')}</>}
        {a.status==='待处理'&&!needsReview(a)&&(mode==='close'?<>{notes('处理说明')}{submit('确认已处理')}</>:<div className="footer">{button('直接处理',()=>setMode('close'))}{button('关联维修',()=>open({type:'登记维修',id:a!.id,mode:'alert'}),true)}</div>)}
      </>
    }
    if(title==='登记维修')return <>
      <label>关联告警<Select all="不关联，直接指定设备" value={aid} set={v=>{selectAlert(v);devSet('0')}} list={s.alerts.filter(x=>x.status==='待处理'&&!needsReview(x)).map(x=>[String(x.id),'#'+x.id+' '+x.kind+' · '+target(x)])}/></label>
      {!aid&&deviceChoice}
      {notes('维修内容')}{submit('登记并等待复核')}</>
    if(title==='维修详情'&&r)return <>
      <div className="between"><h2>WX-{String(r.id).padStart(3,'0')} · {target(r)}</h2><Tag value={r.status}/></div>
      {info([['维修内容',r.note],['登记人',r.operator+' · '+dt(r.time)],['关联告警',r.alert_id?<button className="link" type="button" onClick={()=>open({type:'告警详情',id:r!.alert_id!})}>#{r.alert_id} 查看详情</button>:'无'],['复核人',r.reviewer?r.reviewer+' · '+dt(r.reviewed_at):'—'],['复核记录',r.review]])}
      {r.status!=='已完成'&&<><label>复核结果<Tabs items={['通过','未通过']} now={flag==='正常'?'通过':'未通过'} set={v=>setFlag(v==='通过'?'正常':'异常')}/></label>{notes('复核说明')}{submit('提交复核')}</>}
    </>
    if(title==='巡检二维码')return groups.length?<>{groupChoice}
      <div className="qrcode"><img src={qr} alt={gn(+gid)+' 巡检二维码'}/><b>{gn(+gid)}</b><p>手机扫码打开该组巡检页</p></div>
      <label>访问地址<input type="url" list="origins" value={base} onChange={e=>setBase(e.target.value)}/><datalist id="origins">{s.origins.map(v=><option key={v}>{v}</option>)}</datalist></label>
      <p>{/localhost|127\.0\.0\.1/.test(base)?'当前地址仅本机可用。手机扫码请用局域网模式启动，填写手机可访问的电脑地址。':'请确认手机与服务在同一网络且地址可访问。'}</p>
      <div className="inline wrap"><a className="btn" href={qr} download={'group-'+gid+'.svg'}><Download size={16}/>下载</a><button className="btn" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);toast('巡检链接已复制')}catch{warning(url)}}}><Copy size={16}/>复制链接</button><a className="btn primary" href={standalone?url:'/inspect/'+gid} target="_blank" rel="noreferrer">打开巡检页<ExternalLink size={15}/></a></div>
    </>:<Empty text="请先添加在用设备"/>
    if(title==='操作快照'&&m.event){
      const e=m.event
      return <>{info([['操作',e.action],['操作员',e.operator],['记录时间',e.time.replace('T',' ').slice(0,19)],['说明',e.detail]])}<p>操作记录</p><pre>{displaySnapshot(e.snapshot)}</pre></>
    }
    if(title==='使用帮助')return <>
      <h3>01　建档与巡检</h3><p>在设备台账维护类型与设备。使用「巡检二维码」打开对应分组，点「设备巡检标准查询」查看本组检查项目，返回后提交分组巡检。发现异常后逐台排查，请填写操作员姓名。</p>
      <h3>02　录入与比较</h3><p>在总览选择「数据录入」。管理员逐台填写耗损率，达到 70% 即告警。日用电仅与同类型、同日的其他设备或组比较，至少要有 3 台或 2 组参照。</p>
      <h3>03　能耗优化</h3><p>选设备后设置冬夏季周用电范围，每周填一次合计值。上下限均算正常，低于下限标记异常，高于上限须人工复核。</p>
      <h3>04　问诊与评估</h3><p>在「AI 问诊」描述排污泵异响并回答追问，回写健康档案。仅运行设备可在「健康档案」试算和保存评分。请勿填写隐私或密钥。</p>
      <h3>05　处理与追溯</h3><p>在告警详情中登记维修，再到维修管理复核。历史查询可按日期、设备、分组、人员和告警类型筛选与导出。</p>
      {button('查看系统设置',()=>go(8),true)}</>
  }
  const standards=title==='设备巡检标准查询'
  return <div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)open(null)}}>
    <div className={standards?'dialog standards-dialog':'dialog'} role="dialog" aria-modal="true" aria-label={title}>
      <div className="panelhead"><h2>{title}</h2><button className="iconbtn" aria-label="关闭" onClick={()=>open(null)}><X size={20}/></button></div>
      {standards?<InspectionStandards current={type(group(m.gid)?.type_id)} groupName={gl(m.gid)} close={()=>open(null)}/>:
        <form onSubmit={form}>{contents()}{(error||warn)&&<div role="alert" className="error">{error||warn}</div>}</form>}
    </div>
  </div>
}
