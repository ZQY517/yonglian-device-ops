import {latest,analyze,now,sorted,dateMinus} from './engine.js'
import {ledger} from './read.js'
import {latestWeeks,monday} from './src/weekly-model.js'

export const labels={"weekly":"周能耗","power":"日耗电量","repairs":"维修工单","alerts":"告警","inspections":"巡检","wear":"耗损","health":"健康评估","state":"运行状态"}
const defaults={weekly:4,power:7,health:1,state:1,wear:3,inspections:6,alerts:6}
// All recorded timestamps are stored in China Standard Time, independent of the browser.
const stampCST=time=>time?.slice(0,19).replace('T',' ')
const origin=r=>r.source==='演示补录'||r.delivery==='演示数据'||['演示数据','演示补录'].includes(r.operator)?' · 预置历史样本':''
const topicPatterns={
  weekly:/周能|周用|周耗|每周|季节|基准|周.*(?:耗电|用电|电量|能耗)/,power:/日耗|日用|同类|每天|每日|功耗|今天.*电|昨天.*电|度电/,
  repairs:/工单|维修|检修|返修|修理|维保|保养/,alerts:/告警|预警|报警|未结事项/,
  inspections:/巡检|排查|检查记录/,wear:/耗损|损耗|磨损/,health:/健康|评分|温度|振动|电流|运行时长/,
  state:/状态|停机|停运|在运|备用|运行情况/
}
function topics(q){
  const keys=Object.keys(labels).filter(k=>topicPatterns[k].test(q))
  if(!keys.includes('weekly')&&/能耗|用电|耗电|电量/.test(q)&&!keys.includes('power'))keys.push('power','weekly')
  if(/异响|异声|碎石声|气蚀|汽蚀|噪声|刮擦|撞击|啸叫|故障|过热|跳闸|流量下降/.test(q))keys.push('inspections','alerts','repairs','health','state')
  return [...new Set(keys)]
}
const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().startsWith(v)?v:''
export function queryPlan(input,tool,today=now().slice(0,10)){
  const q=input.question,previous=(input.history||[]).map(h=>h.q).reverse()
  const model=Array.isArray(tool?.sources)&&tool.sources.length&&tool.sources.every(k=>typeof k==='string'&&Object.hasOwn(labels,k))
  let sources=model?[...new Set(tool.sources)]:topics(q)
  for(const old of previous)if(!sources.length)sources=topics(old)
  if(!sources.length)sources=['state','health','alerts','repairs']
  // Include requested sources even when tool selection omits them.
  for(const k of ['inspections','alerts'])if((topicPatterns[k].test(q)||/异响|碎石声|故障排查|五步诊断/.test(q))&&!sources.includes(k))sources.push(k)
  const dates=(q.match(/\d{4}-\d{2}-\d{2}/g)||[]).filter(date)
  const relative=/昨天|昨日/.test(q)?dateMinus(today,1):/今天|今日/.test(q)?today:''
  const exact=dates[0]||relative
  let start=exact||date(model&&tool.start),end=dates[1]||exact||date(model&&tool.end)
  if(start&&end&&start>end)[start,end]=[end,start]
  const count=q.match(/(?:近|前|最近|过去)\s*(\d+|[一二三四五六七八九十两])\s*(?:个)?(?:天|日|周|次|条|张)/)?.[1]
  const n=Number(count)||(count==='两'?2:'一二三四五六七八九十'.indexOf(count)+1)
  const limit=n?Math.min(n,14):model&&Number.isInteger(tool.limit)?Math.min(14,Math.max(tool.limit,1)):0
  return {sources,limit,start,end,question:q,ownOnly:/本机|这台|单机|逐台/.test(q)&&!/同组|整组/.test(q),open_only:/未结|未完|待处理|待修|未闭环|待检修/.test(q)||!!(model&&tool.open_only===true),method:model?'model':'local'}
}

// All collection names are server-owned. Device and group scope never come from a tool.
export function collections(plan,alertId){
  const names=new Set(['devices','types','groups'])
  for(const key of plan.sources){
    if(key==='state'||key==='health'){names.add('care');names.add('repairs')}
    else names.add(key)
  }
  if(alertId)names.add('alerts')
  return [...names]
}
export function deviceMeta(db,id,alertId){
  const d=db.devices.find(x=>x.id===id)
  if(!d)return null
  const group=db.groups.find(g=>g.id===d.group_id)
  const name=db.types.find(t=>t.id===group.type_id)?.name
  const type=['排污泵','消防泵','电梯','变压器','高压进线柜'].includes(name)?name:'其他设备'
  const related=r=>r.device_id===id||(r.device_id==null&&r.group_id===d.group_id)
  const focus=alertId&&db.alerts.find(a=>a.id===alertId&&related(a))
  if(alertId&&!focus)return null
  return {d,related,focus,device:type+' · 设备 #'+id+' · 分组 #'+d.group_id+(d.retired?' · 已退役，仅复盘历史':'')}
}
export function deviceFacts(db,id,alertId,plan=queryPlan({question:'运行情况'})){
  const meta=deviceMeta(db,id,alertId)
  if(!meta)return null
  const {d,related,focus,device}=meta,time=now()
  const {sources,limit,start,end,open_only,method}=plan
  const scope=r=>r.device_id?'本机':'同组'
  const inPeriod=day=>(!start||day>=start)&&(!end||day<=end)
  const rows=[],missing=[],queried=[],counts=[]
  const add=(label,detail)=>rows.push({label,detail})
  const alert=(r,changes='')=>{
    const unit=r.unit|| (r.kind==='耗损告警'?'%':'kWh')
    const week=r.kind==='周能耗预警'
    const sign=r.kind==='耗损告警'?'≥':week&&r.value<r.threshold?'<':'>'
    const review=r.review_status||(week&&r.status==='待处理'?'待复核':'')
    const period=(week?'统计周起始日 ':'统计日 ')+r.day
    const range=week&&r.lower!=null&&r.upper!=null?'，'+(r.season||'')+'基准范围 '+r.lower+'–'+r.upper+' kWh':''
    const base=scope(r)+' #'+r.id+' '+r.kind+' · '+period+(r.time?' · 首次触发时间 '+stampCST(r.time):'')+changes+
      ' · '+(r.metric||'告警中心当前显示值')+' '+r.value+' '+unit+'，基线 '+r.baseline+' '+unit+range+
      '，触发条件 '+sign+' '+r.threshold+' '+unit+' · '+r.status+(review?' / '+review:'')
    if(r.source==='演示补录'&&r.kind==='巡检告警')return base+origin(r)+' · '+(r.fault_type||'')+' · 异常巡检 #'+r.inspection_id+
      ' · 历史原因 '+r.cause+' · '+r.resolution+' · 复测 #'+r.recheck_id+' '+r.handled_at.slice(0,16).replace('T',' ')
    return base+origin(r)+(r.handled_at?' · 处理时间 '+r.handled_at.slice(0,16).replace('T',' '):'')
  }
  if(focus){
    let changes=''
    // Revisions update the alert value but preserve its original trigger timestamp.
    if(focus.kind==='周能耗预警'&&focus.time){
      const readings=(db.weekly||[]).filter(w=>w.device_id===focus.device_id&&w.day===focus.day)
      const initial=readings.filter(w=>w.time===focus.time)
      if(initial.length===1){
        changes='，首次触发读数 '+initial[0].value+' kWh（周报 #'+initial[0].id+'）'
        const changed=readings.filter(w=>w.id>initial[0].id&&w.value!==initial[0].value).sort((a,b)=>a.id-b.id)[0]
        if(changed?.time)changes+=' · 首次修正时间 '+stampCST(changed.time)+'，修正后读数 '+changed.value+' kWh（周报 #'+changed.id+'）'
      }
    }
    add('关联告警',alert(focus,changes));queried.push('关联告警')
  }
  for(const key of sources){
    const label=labels[key]
    queried.push(label)
    const before=rows.length
    const n=limit||defaults[key]||4
    if(key==='weekly'){
      const weeks=[...latestWeeks(db,id).values()].filter(r=>(!start||r.day>=monday(start))&&(!end||r.day<=end))
      for(const r of weeks.sort((a,b)=>b.day.localeCompare(a.day)).slice(0,n))
        add(label,'#'+r.id+' · 统计周起始日 '+r.day+(r.time?' · 最新记录时间 '+stampCST(r.time):'')+' · '+r.value+' kWh · '+r.season+' '+r.lower+'–'+r.upper+' kWh · '+r.status+origin(r))
    }else if(key==='power'){
      const all=[...latest(db).values()]
      const days=all.filter(r=>r.device_id===id&&inPeriod(r.day)).sort((a,b)=>b.day.localeCompare(a.day))
      for(const r of days.slice(0,n)){
        const match=analyze(db,all.filter(x=>x.day===r.day)).find(x=>x.device_id===id)
        const comparison=match?.baseline==null?'':' · '+match.refs+' 台同类中位数 '+match.baseline+' kWh，阈值 '+Number(match.threshold.toFixed(4))+' kWh · '+match.status
        add(label,'#'+r.id+' · '+r.day+' · '+r.value+' kWh'+comparison+origin(r))
      }
    }else if(key==='state'||key==='health'){
      const state=key==='state'
      const records=sorted((db.care||[]).filter(r=>r.device_id===id&&r.event===label&&inPeriod(r.time.slice(0,10))))
      if(state&&!start&&!end)add(label,device+' · 当前'+ledger(db,d,time.slice(0,10)).operating_state)
      for(const r of records.slice(0,n)){
        const p=r.payload
        const values=p.values
        let detail=state?p.state:p.score+' 分 · '+p.grade
        if(!state&&Array.isArray(values)){
          for(const [index,name,unit] of [[2,'累计',' h'],[7,'轴承温度',' °C'],[8,'振动',' mm/s'],[9,'额定电流占比','%']]){
            if(values[index]!=null&&String(values[index]).trim())detail+=' · '+name+' '+values[index]+unit
          }
        }
        add(label,'档案 #'+r.id+' · '+r.time.slice(0,16).replace('T',' ')+' · '+detail)
      }
    }else{
      const byPeriod=key==='alerts'&&/统计日|统计周/.test(plan.question)&&!plan.question.includes('触发时间')
      const matches=sorted((db[key]||[]).filter(r=>(key==='wear'||plan.ownOnly?r.device_id===id:related(r))&&inPeriod(byPeriod?r.day:r.time.slice(0,10))&&
        (!open_only||!(key==='repairs'||key==='alerts')||r.status!==(key==='alerts'?'已处理':'已完成'))))
      if(['inspections','alerts','repairs'].includes(key)){
        const own=matches.filter(r=>r.device_id===id).length
        const totals=[own&&'本机 '+own+' 条',matches.length>own&&'同组 '+(matches.length-own)+' 条'].filter(Boolean)
        if(totals.length)counts.push((open_only&&key!=='inspections'?'未结':'')+label+' '+totals.join('，'))
        // Group checks cannot replace machine-specific observations.
        if(key==='inspections'||key==='alerts'){
          const rank=r=>!r.device_id?2:[r.metric,r.fault_type].some(v=>v&&plan.question?.includes(v))?0:1
          matches.sort((a,b)=>rank(a)-rank(b))
        }
      }
      for(const r of matches.filter(r=>key!=='alerts'||r.id!==focus?.id).slice(0,n)){
        const stamp=r.time.slice(0,16).replace('T',' ')
        if(key==='alerts')add(label,alert(r))
        if(key==='repairs')add(label,scope(r)+' WX-'+r.id+' · '+stamp+' · '+r.status+(r.due?' · 期限 '+r.due:'')+(r.alert_id?' · 告警 #'+r.alert_id:''))
        if(key==='inspections'){
          const info=r.source==='演示补录'?origin(r)+' · '+r.phase+' · '+r.note:
            r.result==='异常'?' · '+(r.note?.match(/轴承异响|低水位|异响|振动|跳闸|过热|温升|漏水|漏油|流量下降|渗漏/g)?.join('、')||'详见巡检原单'):''
          add(label,scope(r)+' #'+r.id+' · '+stamp+' · '+r.result+info)
        }
        if(key==='wear')add(label,'#'+r.id+' · '+stamp+' · '+r.value+'% · 阈值 70%')
      }
      if(key==='wear'&&!matches.length&&!start&&!end&&d.wear!=null)add(label,device+' · 当前耗损率 '+d.wear+'% · 阈值 70%')
      if(key==='alerts'&&focus&&matches.includes(focus))continue
    }
    if(rows.length===before)missing.push(label)
  }
  return {time,device,method,queried,missing,counts,start,end,rows}
}
