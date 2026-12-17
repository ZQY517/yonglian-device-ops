import {useState} from 'react'
import {Activity,HeartPulse,ChevronRight,ClipboardCheck,BellRing,Stethoscope} from 'lucide-react'
import {type Ctx,type Device,type Route,dt,look,num} from './data'
import {Tag,Empty} from './Dashboard'
import {config,sampleInputs,score,states,operating,initial,redFlags,groupsOfInputs,saveRecord,evidence,history,assessmentTasks,typeName,currentAssessment,gradeNames} from './model'
import {ruleAt,monday} from './weekly-model.js'
import {DevicePicker} from './Advice'

export function StateForm({c,d}:{c:Ctx,d:Device}){
  const {s,u,open}=c,now=operating(s,d)
  const [next,set]=useState(now),[reason,why]=useState(''),[approval,approve]=useState(''),[ok,tick]=useState(false)
  const special=next===states[5]||!!d.retired
  const pending=s.repairs.find(r=>r.device_id===d.id&&r.status!=='已完成')
  return <><h3>{d.name} · {d.code}</h3>
   {pending?<><p>尚有未闭环维修单，复核通过后可更改运行状态。</p><button type="button" className="btn primary" onClick={()=>open({type:'维修详情',rid:pending.id})}>查看维修单 WX-{pending.id}</button></>:<>
    <label>运行状态<select value={next} onChange={e=>{set(e.target.value);why('')}}>{states.map(st=><option key={st}>{st}</option>)}</select></label>
    <div className="notice">{evidence[states.indexOf(next)]}</div>
    <label>人工核实依据<textarea rows={2} value={reason} maxLength={240} onChange={e=>why(e.target.value)} placeholder="记录现场情况和变更原因"/></label>
    {special&&(u.role==='管理员'?<><label>审批单号<input value={approval} onChange={e=>approve(e.target.value)} maxLength={60}/></label><label className="checkbox"><input type="checkbox" checked={ok} onChange={e=>tick(e.target.checked)}/>已核实报废、封存或恢复审批通过</label></>:<p>请由管理员核实审批。</p>)}
    <p>操作员　{u.operator}　·　中国标准时间</p>
    <button type="button" className="btn primary" disabled={!reason.trim()||special&&(!ok||!approval.trim()||u.role!=='管理员')} onClick={()=>saveRecord(c,'运行状态',d.id,now+' → '+next+' · '+reason,{state:next,previous:now,reason,approval,approved:ok})}>保存状态</button>
   </>}
  </>
}
export function Properties({c,d}:{c:Ctx,d:Device}){
  const {s,open,go}=c
  const rule=ruleAt(s,d.id,monday(s.today))
  const a=currentAssessment(s,d)
  return <div className="care-props">
    <div className="between"><b>运行状态　<Tag value={operating(s,d)}/></b><button type="button" className="link" onClick={()=>open({type:'变更运行状态',id:d.id})}>变更状态</button></div>
    <div className="between"><b>健康档案　{a?a.payload.score+' 分 · '+a.payload.grade:operating(s,d)==='运行'?'待评估':'暂停评分'}</b><button type="button" className="link" onClick={()=>go(11,'',d.id)}>打开档案</button></div>
    <div className="between"><b>周能耗基准范围</b>{!d.retired&&c.u.role==='管理员'&&<button type="button" className="link" onClick={()=>open({type:'设置能耗基准',id:d.id})}>编辑基准</button>}</div>
    <p>{rule?'冬季 '+rule.winter_min+'–'+rule.winter_max+'　夏季 '+rule.summer_min+'–'+rule.summer_max+(rule.transition_months?.length?'　过渡季 '+rule.transition_min+'–'+rule.transition_max:'')+' kWh/周':'尚未设置'}</p>
    {!d.retired&&<button type="button" className="btn soft" onClick={()=>go(12,'',d.id)}><Stethoscope size={16}/>AI 问诊</button>}
  </div>
}
function Evaluation({c,d}:{c:Ctx,d:Device}){
  const def=initial(c.s,d)
  const [template,setTemplate]=useState<string>(def.template),[red,setRed]=useState<string>(def.red)
  const [values,update]=useState<string[]>(()=>def.values.map(String)),[busy,lock]=useState(false)
  const [memo,note]=useState(''),[err,error]=useState('')
  const v=values.map(Number)
  const result=score(v,template,red)
  const {grade,base,action,total,dimensions,weights}=result
  const valid=values.every((x,i)=>x!==''&&v[i]<=1e9&&(![4,5,6,11,14,20,21,22,25,26,27].includes(i)||Number.isInteger(v[i]))&&Number.isFinite(v[i])&&v[i]>=0&&(![3,24].includes(i)||v[i]>0)&&(![0,13,15,16,17,18,19].includes(i)||v[i]<=100))
  const params=groupsOfInputs.flat()
  function demo(i:number){
    const next=sampleInputs.slice()
    if(i===0){next.splice(7,8,58,1.6,65,4,0,3200,0,0);next[26]=0}
    if(i===2){next[0]=95;next[1]=35;next[4]=10}
    if(i===3)next[0]=95
    update(next.map(String));setRed(redFlags[i===3?1:0]);setTemplate(Object.keys(config.templates)[0])
    note('演示试算 · '+gradeNames[i]+'，参数为模拟值')
  }
  const details=['保养超期','隐患逾期','耗损','能耗','时长','告警']
  async function submit(){
    if(!valid||busy)return
    lock(true)
    try{
      const ok=await saveRecord(c,'健康评估',d.id,d.name+' · '+result.score.toFixed(1)+' 分 · '+grade+' · '+action,{...result,memo,inputs:params,energyDay:def.week?.day})
      if(ok)c.go(11,undefined,d.id)
      else error('保存失败，请刷新确认设备仍在运行。')
    }finally{lock(false)}
  }
  return <div className="care-grid">
    <section className="panel care-pad">
      <div className="between"><h2>人工健康评估</h2><button className="link" onClick={()=>c.go(11,'',d.id)}>返回档案</button></div>
      <p>已带入台账耗损、最近一周越界幅度和近 {config.window} 天告警。其余显示上次填报或演示值，请人工核实。修改仅用于本次评分。</p>
      <div className="preset"><small>示例试算</small>{gradeNames.map((n,i)=><button key={n} type="button" onClick={()=>demo(i)}>{n}示例</button>)}</div>
      <div className="fields"><label>权重模板<select value={template} onChange={e=>setTemplate(e.target.value)}>{Object.keys(config.templates).map(k=><option key={k}>{k}</option>)}</select></label>
      <label>安全红线<select value={red} onChange={e=>setRed(e.target.value)}>{redFlags.map(t=><option key={t}>{t}</option>)}</select></label></div>
      {red!==redFlags[0]&&<p className="risk">红线触发，最终分封顶 {config.redCap}。需由专业人员现场确认风险及处置。</p>}
      {groupsOfInputs.map((group,j)=><details key={j} open={j===0} className="evaluations">
        <summary>{j?'D'+j+'　'+config.dimensions[j-1]:'现场数据与告警'} <small>{j?weights[j-1]+'%':'可手动校正'}</small></summary>
        <div className="fields">{group.map(k=>{
          const i=params.indexOf(k)
          return <label key={k}>{k}<input type="number" aria-label={k} min={0} step="any" value={values[i]} onChange={e=>{const next=values.slice();next[i]=e.target.value;update(next)}}/></label>
        })}</div>
        {j===0&&<p>能耗取{def.week?def.week.day+' 当周':'手工估值'}。告警按耗损 ≥{config.majorWear}% 为重大、其余耗损为较大、能耗为一般预填。缺少数据时请在备注中说明估算依据。</p>}
        {j===1&&<p>参数按泵类示例整定。其他类型需由专业人员核定参数，或使用通用模板跳过本项。</p>}
      </details>)}
      <label>评估备注<textarea rows={2} value={memo} maxLength={400} placeholder="记录人工核实或估算依据" onChange={e=>note(e.target.value)}/></label>
    </section>
    <section className="panel care-pad scorebox">
      <div className="between"><h2>评分预览</h2><small>{config.version}</small></div>
      {valid?<><div className={'dial grade'+gradeNames.indexOf(grade)} style={{background:'conic-gradient(currentColor '+result.score+'%, #edf1f8 0)'}}><div><b>{result.score.toFixed(1)}</b>{grade}</div></div>
      {dimensions.map((n,i)=><div className="dimension" key={i}><span>{config.dimensions[i]} <small>{weights[i]}%</small></span><progress value={n} max={100}/><b>{num(n,1)}</b></div>)}
      <details><summary>基础分 {num(base,1)}　扣分 {num(total,1)}</summary>{result.deductions.map((a,i)=><p key={i}>{details[i]}　−{num(a,2)} 分</p>)}</details>
      <div className="notice"><ClipboardCheck size={18}/>{action}</div></>:<p className="risk">请补齐非负数据。计数须为整数，完成率和耗损率须在 0–100% 范围，设计寿命和设计运行小时须大于 0。</p>}
      <button className="btn primary full" disabled={busy||!valid} onClick={submit}>{busy?'保存中…':'保存评估并执行联动'}</button>
      <small>评估人　{c.u.operator}　·　仅供管理决策参考</small>
      {err&&<p role="alert">{err}</p>}
    </section>
  </div>
}
function Task({c,id,did}:{c:Ctx,id:number,did:number}){
 const [text,set]=useState('')
 return <div className="risk"><b>待评估 · 停用、大修或报废</b><p>由专业人员核实后填写结论。实际封存仍需完成审批。</p>
 <div className="inline"><input placeholder="专业评估结论" maxLength={300} value={text} onChange={e=>set(e.target.value)}/><button className="btn" disabled={!text.trim()} onClick={()=>saveRecord(c,'评估结论',did,text,{task_id:id,conclusion:text})}>登记结论</button></div></div>
}
export function Health({c,route}:{c:Ctx,route:Route}){
  const {s,go,open}=c
  const d=s.devices.find(x=>x.id===route.id)||s.devices[0]
  if(!d)return <Empty text="请先新增设备"/>
  const archive=history(s,d.id),now=operating(s,d),latest=archive.find(r=>r.event==='健康评估')
  const a=currentAssessment(s,d)?.payload, tasks=assessmentTasks(s)
  const alerts=s.care.filter(r=>r.event==='站内通知').reverse()
  const order=s.repairs.find(r=>r.device_id===d.id&&r.status!=='已完成')
  const launch=()=>go(11,'评估',d.id)
  return <>
    <section className="panel care-bar">
      <DevicePicker c={c} id={d.id} page={11} retired/>
      <div className="inline wrap"><Tag value={now}/><button className="btn" onClick={()=>open({type:'变更运行状态',id:d.id})}>变更状态</button>
      {now==='运行'&&route.filter!=='评估'&&<button className="btn primary" onClick={launch}><HeartPulse size={17}/>健康评估</button>}</div>
    </section>
    {route.filter==='评估'&&now==='运行'?<Evaluation c={c} d={d}/>:<>
    <div className="care-grid">
      <section className="panel care-pad">
        <div className="between"><h2>{d.name} · 健康档案</h2><button className="link" onClick={()=>go(12,'',d.id)}><Stethoscope size={16}/>AI 问诊</button></div>
        <div className="health-band"><Activity size={26}/><div><h2>{a?a.score.toFixed(1)+' 分 · '+a.grade:now==='运行'?'等待首次评估':'暂停评分 · '+now}</h2>
          <p>{a?a.action+' · '+dt(latest?.time):now==='运行'?'录入人工检查数据，计算五维健康分。':'仅运行设备启用评分，历史评估保留在下方。'}</p></div></div>
        <div className="between"><span>{typeName(s,d)} · {look(s).gn(d.group_id)}</span><span>耗损率 {num(d.wear)}%</span></div>
        {order&&<button className="btn soft" onClick={()=>open({type:'维修详情',rid:order.id})}>检修单 WX-{order.id}　{order.due?'截止 '+order.due:order.status}<ChevronRight size={15}/></button>}
        {tasks.filter(r=>r.device_id===d.id).map(r=><Task key={r.id} c={c} id={r.id} did={d.id}/>)}
        <h3>档案记录 · {archive.length}</h3>
        {!archive.length&&<p>状态变更、评估结果、节能引用和问诊结论会按时间显示在这里。</p>}
        {archive.map(r=><details key={r.id} className="record"><summary>{r.event}　<small>{dt(r.time)} · {r.operator}</small><p>{r.detail}</p></summary>
          {r.event==='问诊归档'&&<>
            <div className="saved-report">{String(r.payload.report||'')}</div>
            {Array.isArray(r.payload.evidence?.rows)&&<details><summary>归档时的分析依据</summary>
              <small>{String(r.payload.source||'')} · {String(r.payload.evidence.time||'').slice(0,19).replace('T',' ')} · 北京时间</small>
              {r.payload.evidence.rows.map((row:{label:string,detail:string},i:number)=><p key={i}>[{i+1}] {String(row?.label||'')}　{String(row?.detail||'')}</p>)}
            </details>}
          </>}
          {r.event==='健康评估'&&<>{config.dimensions.map((k,i)=><p key={k}>{k}　{num(r.payload.dimensions[i],1)} 分</p>)}<p>{r.payload.action}　{r.payload.memo}</p></>}
          <details><summary>完整快照</summary><pre>{JSON.stringify(r.payload,null,2)}</pre></details>
        </details>)}
      </section>
      <section className="panel care-pad">
        <h2 className="inline"><BellRing size={18}/>风险与通知</h2>
        <p>全平台 · {tasks.length} 项待评估　{alerts.length} 条站内模拟通知</p>
        {tasks.map(t=><button className="link" key={t.id} onClick={()=>go(11,'',t.device_id!)}>{look(s).label(t.device_id)} · 查看评估任务</button>)}
        {alerts.slice(0,6).map(r=><p className="risk" key={r.id}>{r.detail}<br/><small>{dt(r.time)} · 站内模拟</small></p>)}
        <h3>健康分级与联动</h3>
        {gradeNames.map((n,i)=><div key={n}><b className={'grade'+i}>{n}　{i===0?'≥ '+config.thresholds[0]:i===3?'< '+config.thresholds[2]:config.thresholds[i]+' 至 < '+config.thresholds[i-1]}</b><p>{config.actions[i]}</p></div>)}
        <button className="link" onClick={()=>go(6,'健康评估')}>查看全部评估记录<ChevronRight size={15}/></button>
      </section>
    </div></>}
  </>
}
