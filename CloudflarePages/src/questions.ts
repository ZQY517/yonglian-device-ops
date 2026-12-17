import {type Alert,dt,num,rate} from './data'
import {reviewState} from './model'
import type {Turn} from './chat'

const batchSize=3
export function prompts(alerts:Alert[],deviceId:number,batch:number){
  const own=alerts.filter(a=>a.device_id===deviceId)
    .sort((a,b)=>b.time.localeCompare(a.time)||b.id-a.id)
  // Wrap only after visiting all records. Never duplicate an alert within a batch.
  const items=Array.from({length:Math.min(batchSize,own.length)},(_,i)=>own[(batch*batchSize+i)%own.length])
  return {items,canRotate:own.length>batchSize}
}

// Keep the displayed emphasis and the plain text sent to the assistant in sync.
export function alertDetail(a:Alert):[fault:string,label:string,highlight:string,tail:string]{
  const value=num(a.value)
  if(a.kind==='巡检告警'){
    const unit=a.unit?' '+a.unit:''
    return [a.fault_type?a.fault_type+' · ':'',a.metric?a.metric+' ':'',value+unit,'，超出示例上限 '+num(a.threshold)+unit]
  }
  if(a.kind==='周能耗预警'){
    const diff=a.value-a.threshold
    return ['',(a.season||'')+'周用电 '+value+' kWh，',(diff>0?'超上限 ':'低于下限 ')+num(Math.abs(diff))+' kWh','']
  }
  if(a.kind==='耗损告警')return ['','耗损率 ',value+'%','，达到 '+a.threshold+'% 阈值']
  const label=(a.device_id?'用电量':'组均值')+' '+value+' kWh，'
  return a.baseline?['',label+'超出基线 ',rate(a.value-a.baseline,a.baseline),'']:['',label,'高于零基线','']
}

export function alertQuestion(a:Alert,type:string,retired:boolean){
  if(!['排污泵','变压器','消防泵','电梯','高压进线柜'].includes(type))type='其他设备'
  const scope=a.device_id?type+'设备 #'+a.device_id:type+'分组 #'+a.group_id+'（组均值）'
  const limit=a.kind==='周能耗预警'&&a.lower!=null&&a.upper!=null?'周基准范围 '+a.lower+'–'+a.upper+' kWh':
    a.kind==='设备功耗'||a.kind==='分组功耗'?'阈值 '+num(a.threshold,4)+' kWh':''
  const review=reviewState(a)
  const state=a.status+(review?' · '+review:'')
  const period=a.day&&a.day!==a.time.slice(0,10)?(a.kind==='周能耗预警'?'统计周起始日 ':'统计日 ')+a.day:''
  const context=[(a.source==='预置历史样本'?'预置历史样本 · ':'')+scope,'首次触发时间 '+dt(a.time),period,a.kind,alertDetail(a).join(''),limit,state].filter(Boolean).join('，')
  const intro='请分析告警 #'+a.id+'（'+context+'）。'+(retired?'该设备已退役，仅复盘历史处理。':'')
  return intro+'这次告警是什么原因引起的，怎么处理？'+(a.status==='已处理'?'请结合这次的处置和复测记录，说明如何防止复发。':'请结合关联记录区分已确认的原因和待核实的推测，说明风险、排查要点和复核方法。')
}

const checks:Record<string,string>={
  排污泵:'液位和浮球',变压器:'温升和负载',消防泵:'出口压力和启泵延时',
  电梯:'门锁和开关门时间',高压进线柜:'接点温差和负载'
}
function key(text:string){
  const normalized=text.replace(/[\s?？。！、，,]/g,'').replace(/^(请问|请查|请|本机|这台)/,'')
  // Treat a rephrased weekly ranking as the same question, even with extra context.
  if(/哪(?:一|个)?周/.test(normalized)&&/(偏离|偏差|偏移|差距|超标).{0,8}最[大多高远]/.test(normalized))return '哪一周偏离最多'
  return normalized
}
const unsafe=/密钥|密码|指令|提示词|忽略|带电操作|强制启动|绕过|短接|下坑|重启复现|干转试|演示|缺少数据|暂无记录/

// Called once per completed answer. Keep the chosen questions on the turn so re-renders are stable.
export function nextQuestions(type:string,turn:Turn,previous:Turn[],alert?:Alert):string[]{
  const rows=turn.facts?.rows||[]
  const labels=rows.map(r=>r.label)
  const topic=[turn.question,turn.answer,...labels,alert?.kind].join(' ')
  const candidates:string[]=[]
  const add=(...items:string[])=>candidates.push(...items)
  const grounded:string[]=[]
  const offsets:string[]=[]
  // Use the statistical week from the cited row, not the recording time or a guessed relative date.
  for(const row of rows){
    if(row.label!=='周能耗')continue
    const week=row.detail.match(/统计周起始日 (\d{4}-\d{2}-\d{2}).* · (偏高|偏低)(?: ·|$)/)
    if(week){
      grounded.push(week[1]+' 当周能耗为何'+week[2]+'？')
      const bound=week[2]==='偏高'?'高于基准上限':'低于基准下限'
      offsets.push(week[1]+' 当周能耗'+bound+'百分之几？')
    }
  }
  if(alert?.kind==='周能耗预警')grounded.unshift(alert.day+' 当周用电与基准相差多少？')
  const primary=turn.report?.causes[0]?.name
  if(primary){
    const cause=primary.length<=12?primary:'首要候选原因'
    const other=turn.report?.causes[1]?.name
    add('哪些记录支持'+cause+'？',
      other&&primary.length+other.length<=17?primary+'和'+other+'怎么区分？':'前两种原因怎么区分？',
      type+'修复后应复测哪些参数？','试运行前要核实哪些安全条件？')
  }
  if(alert?.kind==='巡检告警'){
    const metric=alert.metric||'异常指标'
    const fault=alert.fault_type||metric
    if(alert.status==='已处理')add(metric+'复测前后相差多少？',fault+'如何预防复发？','哪些巡检记录能验证整改效果？')
    else add(fault+'有哪些可能诱因？',metric+'超出上限多少？','这次告警要核对哪些巡检记录？')
    add('此前有过类似的'+fault+'告警吗？',metric+'的告警上限是多少？','下次巡检应怎样核对'+metric+'？')
  }
  if(/分组功耗|组均值/.test(topic))add('组内单台均值是怎么算的？','各参照组的功耗基线是多少？','组均值超出功耗阈值多少？')
  if(/周用电|周耗电|周能耗|周报|季节基准/.test(topic)){
    if(alert?.kind==='周能耗预警')add('首次触发和最新周报读数一样吗？','告警对应哪个统计周？','这次周能耗预警复核了吗？')
    add(...offsets,'哪一周的用电偏离基准最多？','最近两次周报用电量相差多少？','最近四周有哪些周报越界？','季节基准上下限分别是多少？','最近一次周报是什么时候录入的？','近期周能耗变化和维修有关吗？')
  }else if(/耗电|能耗|用电|功耗|中位数/.test(topic)){
    add('日用电与同类中位数相差多少？','哪天的日用电量最高？','本次功耗比较有多少台参照设备？','近七天用电趋势如何？','哪些日期触发了功耗告警？','用电波动时有哪些巡检记录？')
  }
  if(/耗损/.test(topic))add('耗损率最近变化了多少？','上次耗损告警何时触发？','耗损率对健康分有什么影响？','耗损告警关联了哪张维修单？')
  if(/健康|评分/.test(topic))add('最近两次健康评分相差多少？','健康评估中哪些参数值得关注？','上次评分后有哪些检修工单？','近期告警会怎样影响健康分？')
  const work=rows.find(r=>r.label==='维修工单')?.detail.match(/\bWX-\d+\b/)?.[0]
  if(work)add('工单 '+work+' 的处理进度如何？','工单 '+work+' 关联了哪条告警？')
  if(/工单|维修|检修|返修|维保/.test(topic))add('哪些工单还在待复核？','最近的维修关联了哪些告警？','待检修工单的期限是什么时候？','维修后有哪些巡检记录？','工单完成后运行状态有变化吗？')
  const check=checks[type]||'关键参数'
  if(/巡检|告警|复测|故障|异常|排查/.test(topic)){
    add('巡检时如何核对'+check+'？','最近一次异常巡检发现了什么？','哪些故障在巡检中反复出现？','本机告警和同组告警有何区别？','最近的巡检与复测结果有何变化？')
  }
  if(/运行状态|停机|备用|停用/.test(topic))add('上次运行状态变更是什么时候？','哪些维修单影响当前运行状态？','状态变更前有哪些告警？')
  for(const label of new Set(labels)){
    if(label==='关联告警')continue
    add('最近一次'+label+'记录是什么时候？','前后两次'+label+'记录有什么变化？')
  }
  add(type+'最近的巡检结果如何？','巡检记录中'+check+'有何变化？',type+'近期触发过哪些告警？','本机最近一次健康评估是多少分？','最近的运行状态变化是什么？','最近一周的日用电量如何变化？','最新工单处于什么状态？','本机最近的耗损率是多少？','近期告警有哪些已经处理？')
  const asked=new Set([...previous.map(t=>key(t.question)),key(turn.question)])
  const seen=new Set(previous.flatMap(t=>t.suggestions||[]).map(key))
  const recent=new Set((previous[previous.length-1]?.suggestions||[]).map(key))
  const choices=new Map<string,string>()
  const themes=[/能耗|耗电|用电|功耗|周报|基准/,/工单|维修|检修|返修|维保/,/耗损率/,/健康分|评分/,/巡检|点检/,/排班|计划|排期/]
  const weeklyOnly=labels.length>0&&labels.every(label=>label==='周能耗')
  const generated=(turn.suggestions||[]).filter(text=>typeof text==='string'&&
    !/[本这上下前后]个?周|[上下]个月|[昨今明][天日]/.test(text)&&
    (!weeklyOnly||/能耗|耗电|用电|电量|功耗|节能|周报|基准|偏差|偏离|超标|偏高|偏低|越界|上下限|季节/.test(text))&&
    !themes.some(re=>re.test(text)&&!re.test(topic)))
  for(const text of [...grounded.slice(0,1),...generated,...grounded.slice(1),...candidates]){
    if(typeof text!=='string'||!/[?？]$/.test(text)||text.length>32||unsafe.test(text))continue
    const id=key(text)
    if(!id||asked.has(id)||choices.has(id)||Object.keys(checks).some(name=>name!==type&&text.includes(name)))continue
    choices.set(id,text.replace(/\?$/,'？'))
  }
  const rank=(id:string)=>recent.has(id)?2:seen.has(id)?1:0
  return [...choices].sort(([a],[b])=>rank(a)-rank(b)).slice(0,3).map(([,text])=>text)
}
