import {monday,shift,latestWeeks,weekInfo,judgment} from './src/weekly-model.js'
export const now = () => new Date(Date.now()+28800000).toISOString().slice(0,19)+"+08:00"
const dateOf=t=>t.slice(0,10)
const dateMinus=(day,n)=>new Date(Date.parse(day)-n*86400000).toISOString().slice(0,10)
const sorted=a=>a.slice().sort((a,b)=>b.time.localeCompare(a.time)||b.id-a.id)
const categories={care:"健康与诊断",devices:"设备",groups:"分组",types:"设备类型",wear:"耗损",power:"功耗",weekly:"周能耗",week_rules:"能耗基准",alerts:"告警",repairs:"维修",inspections:"巡检"}
const check=(ok,msg="请检查录入内容")=>{if(!ok)throw new Error(msg)}
const get=(db,table,id)=>{const row=db[table].find(r=>r.id===id);check(row,"找不到记录，请刷新");return row}
const short=(s,max=80,optional=false)=>{check(typeof s==='string'&&(s.trim()||optional)&&s.length<=max);return s.trim()}
const median=a=>{a.sort((x,y)=>x-y);const n=a.length;return n%2?a[n>>1]:(a[n/2-1]+a[n/2])/2}
const latest=db=>new Map(db.power.map(r=>[r.day+'-'+r.device_id,r]))
function analyze(db,readings){
  const output=[]
  for(const t of db.types){
    const groups=db.groups.filter(g=>g.type_id===t.id).map(g=>{
      const list=readings.filter(r=>r.group_id===g.id)
      return {...g,list,mean:list.reduce((sum,r)=>sum+Math.round(r.value*1e4),0)/(list.length*1e4)}
    }).filter(g=>g.list.length)
    const all=groups.flatMap(g=>g.list)
    for(const g of groups){
      function compare(device_id,value,others){
        const baseline=others.length>=(device_id?3:2)?median(others):null
        const threshold=baseline==null?null:baseline*1.2
        const status=threshold==null?"样本不足":value-threshold>Number.EPSILON*4*Math.max(value,threshold)?"异常":"正常"
        output.push({type_id:t.id,device_id,group_id:g.id,size:g.list.length,refs:others.length,value,baseline,threshold,status})
      }
      g.list.forEach(r=>compare(r.device_id,r.value,all.filter(x=>x.device_id!==r.device_id).map(x=>x.value)))
      compare(null,g.mean,groups.filter(x=>x!==g).map(x=>x.mean))
    }
  }
  return output
}
export function mutate(db,action,x,time){
  const operator=short(x.operator,30),today=dateOf(time)
  const active=id=>{const d=get(db,"devices",id);check(!d.retired,"设备已退役");return d}
  const note=(optional=false)=>short(x.note||"",500,optional)
  const admin=()=>check(x.role==="管理员","请切换到管理员身份")
  if((action==='power'||action==='weekly')&&x.week_start!==undefined){
    check(typeof x.day==='string'&&monday(x.day)===x.week_start,'日期必须在所选自然周内')
  }
  function log(table,r,action,detail){
    const device_id=(table==="devices"?r.id:r.device_id)??null
    const group_id=(table==="groups"?r.id:r.group_id)??null
    const snapshot={...r}
    if(device_id){const d=get(db,"devices",device_id);Object.assign(snapshot,{device_name:d.name,device_code:d.code})}
    if(group_id){const g=get(db,"groups",group_id);Object.assign(snapshot,{group_name:g.name,type_name:get(db,"types",g.type_id).name})}
    const kind=r.kind||(r.alert_id?get(db,"alerts",r.alert_id).kind:null)
    db.history.push({id:db.eventOffset+db.history.length+1,operator,time,action,detail,category:table==="care"?r.event:categories[table],record_id:r.id,kind,day:['power','weekly'].includes(table)?r.day:today,device_id,group_id,snapshot})
  }
  function add(k,data,action,detail){
    const row={id:db[k].length+1,...data}
    db[k].push(row);log(k,row,action,detail);return row
  }
  function handle(a,status,resolution){
    Object.assign(a,{status,resolution,handler:operator,handled_at:time});log("alerts",a,status,resolution)
  }
  function evaluate(r,kind,day){
    const {device_id,group_id,value,baseline,threshold,refs}=r
    const wear=kind==="耗损告警"
    const a=db.alerts.find(a=>a.is_above&&a.kind===kind&&a.device_id===device_id&&(wear||a.day===day&&a.group_id===group_id))
    const weekly=kind==="周能耗预警"
    const details={value,baseline,threshold,refs}
    if(weekly) Object.assign(details,{lower:r.lower,upper:r.upper,season:r.season,rule_id:r.rule_id})
    if(a){
      if(r.status!=="异常"){
        a.is_above=0
        if(a.status==="待处理"){
          if(weekly&&a.review_status!=="已确认")a.review_status="已解除"
          handle(a,"已处理","读数已恢复，自动关闭")
        }
        else log("alerts",a,"解除异常","已恢复正常")
      }else if(Object.keys(details).some(k=>a[k]!==details[k])){
        if(weekly&&a.status==="待处理")Object.assign(a,{review_status:"待复核",reviewer:null,review_note:null,reviewed_at:null})
        Object.assign(a,details);log("alerts",a,"更新读数",kind+' · '+value)
      }
    }else if(r.status==="异常"){
      const desc = weekly ? day+" 当周 "+value+" kWh，"+r.season+"范围 "+r.lower+"–"+r.upper+" kWh，"+judgment(value,r) :
        wear?"耗损率 "+value+"%，请安排维修或评估退役":kind+" "+value+" kWh，超出比较基线 20%"
      add("alerts",{...details,...(weekly?{review_status:"待复核"}:{}),device_id,group_id,kind,day,is_above:1,operator,time,delivery:"未配置",status:"待处理",resolution:"",handler:null,handled_at:null},"触发告警",desc)
    }
  }
  const standard={operator,time}
  const energy=v=>Number.isFinite(v)&&v>=0&&v<=1e9&&Number(v.toFixed(2))===v
  function saveWeek(d,day,value,settingChange=false){
    const readings=latestWeeks(db,d.id)
    const limits=weekInfo(db,d.id,day,readings)
    check(limits,"请管理员先设置该设备的冬夏季基准")
    const status=judgment(value,limits)
    const action=settingChange?"按新基准复算":readings.has(day)?"修正周能耗":"录入周能耗"
    const row=add("weekly",{device_id:d.id,group_id:d.group_id,day,value,...limits,status,...standard},
       action,day+" 至 "+shift(day,6)+" · "+value+" kWh · "+limits.season+" · "+status)
    evaluate({...row,threshold:limits.upper,status:status==="偏高"?"异常":"正常"},"周能耗预警",day)
    return row
  }
  db.care ||= []
  const append=(event,d,detail,payload={})=>add("care",{event,device_id:d?.id??null,group_id:d?.group_id??null,detail,payload,...standard},event,detail)
  const state=(d,name,reason)=>append("运行状态",d,name+" · "+reason,{state:name,reason})
  const pending=id=>db.repairs.some(r=>r.device_id===id&&r.status!=="已完成")
  const operating=d=>d.retired?"报废/封存":pending(d.id)?"维修中":d.fault?"故障停用":
    [...db.care].reverse().find(r=>r.device_id===d.id&&r.event==="运行状态")?.payload.state||"运行"
  const unreviewed=a=>a.kind==="周能耗预警"&&a.status==="待处理"&&(!a.review_status||a.review_status==="待复核")
  switch(action){
    case "week_review":{
      const a=get(db,"alerts",x.id)
      check(unreviewed(a),"该预警已复核或已解除")
      check(["已确认","已忽略"].includes(x.decision))
      check(x.value===a.value&&x.rule_id===a.rule_id,"读数或基准已变更，请刷新后再复核")
      Object.assign(a,{review_status:x.decision,reviewer:operator,reviewed_at:time,review_note:note()})
      if(x.decision==="已忽略")Object.assign(a,{status:"已处理",resolution:note(),handler:operator,handled_at:time})
      log("alerts",a,"预警复核 · "+x.decision,note())
      break
    }
    case "care":{
      const {event,payload:p}=x
      check(p&&typeof p==="object"&&!Array.isArray(p)&&JSON.stringify(p).length<=8500)
      const detail=short(x.detail,500)
      if(event==="自有经验"){
        admin()
        append(event,null,detail,{type:short(p.type),feature:short(p.feature),direction:short(p.direction),advice:short(p.advice,500),source:"自有经验"})
        break
      }
      const d=get(db,"devices",x.device_id)
      if(event==="运行状态"){
        const name=p.state,reason=short(p.reason,300)
        check(["运行","备用","停机","维修中","故障停用","报废/封存"].includes(name))
        check(!pending(d.id),"请先复核未闭环维修工单")
        if(d.retired||name==="报废/封存"){admin();check(p.approved===true&&short(p.approval),"请登记审批结果")}
        d.retired=Number(name==="报废/封存")
        d.fault=Number(name==="故障停用")
        if(name==="维修中"){
          add("repairs",{device_id:d.id,group_id:d.group_id,alert_id:null,status:"待复核",note:reason,...standard},"登记维修",reason)
        }
        append(event,d,detail,{...p,reason})
      }else if(event==="健康评估"){
        check(operating(d)==="运行","仅运行设备可评分")
        check(Number.isFinite(p.score)&&p.score>=0&&p.score<=100&&Array.isArray(p.dimensions)&&p.dimensions.length===5)
        check(["健康","关注","预警","高危"].includes(p.grade)&&typeof p.action==="string"&&typeof p.memo==="string")
        check(Array.isArray(p.values)&&p.values.length===28&&p.values.every(v=>Number.isFinite(v)&&v>=0))
        check(typeof p.template==="string"&&typeof p.red==="string"&&p.dimensions.every(n=>Number.isFinite(n)&&n>=0&&n<=100.001))
        const assessment=append(event,d,detail,p)
        if(p.grade==="预警"){
          const due=shift(today,7),msg="健康预警 · "+p.score+" 分，请于 "+due+" 前完成检修及试运行"
          const r=add("repairs",{device_id:d.id,group_id:d.group_id,alert_id:null,status:"待检修",note:msg,due,...standard},"自动生成检修工单",msg)
          state(d,"维修中","健康预警工单 WX-"+r.id)
          append("健康联动",d,msg,{assessment_id:assessment.id,repair_id:r.id,due})
        }else if(p.grade==="高危"){
          for(const recipient of ["责任人","主管"])append("站内通知",d,recipient+" · "+detail,{assessment_id:assessment.id,recipient,channel:"站内模拟"})
          if(!db.care.some(r=>r.device_id===d.id&&r.event==="大修报废评估"&&!db.care.some(q=>q.event==="评估结论"&&q.payload.task_id===r.id)))
            append("大修报废评估",d,"待专业人员评估停用、大修或报废",{assessment_id:assessment.id})
        }
      }else if(["问诊归档","引用建议","评估结论"].includes(event)){
        if(event==="评估结论"){
          const task=get(db,"care",p.task_id)
          check(task.device_id===d.id&&task.event==="大修报废评估"&&!db.care.some(q=>q.event===event&&q.payload.task_id===task.id))
        }
        append(event,d,detail,p)
      }else throw Error("未知档案类型")
      break
    }
    case "week_rules":{
      if(Array.isArray(x.device_ids)){
        const ids=[...new Set(x.device_ids)]
        check(ids.length>=1&&ids.length<=100)
        for(const id of ids)mutate(db,action,{...x,device_id:id,device_ids:undefined},time)
        break
      }
      admin()
      const d=active(x.device_id),day=monday(today)
      const {winter_from,summer_from,winter_min,winter_max,summer_min,summer_max}=x
      check([winter_from,summer_from].every(m=>Number.isInteger(m)&&m>=1&&m<=12)&&winter_from!==summer_from,"两个季节的起始月份须不同")
      check([winter_min,winter_max,summer_min,summer_max].every(energy)&&winter_max>winter_min&&summer_max>summer_min,"上下限须为非负数，且上限应大于下限")
      const transition_months=x.transition_months||[]
      check(Array.isArray(transition_months)&&transition_months.length<=10&&transition_months.every(m=>Number.isInteger(m)&&m>=1&&m<=12))
      const transition=transition_months.length?{transition_months,transition_min:x.transition_min,transition_max:x.transition_max}:{}
      if(transition_months.length)check(energy(x.transition_min)&&energy(x.transition_max)&&x.transition_max>x.transition_min,"请检查过渡季范围")
      add("week_rules",{...transition,device_id:d.id,group_id:d.group_id,day,winter_from,summer_from,winter_min,winter_max,summer_min,summer_max,...standard},
        "设置能耗基准","冬季 "+winter_min+"–"+winter_max+"，夏季 "+summer_min+"–"+summer_max+" kWh/周")
      const current=latestWeeks(db,d.id).get(day)
      if(current)saveWeek(d,day,current.value,true)
      break
    }
    case "weekly":{
      const d=active(x.device_id)
      check(typeof x.day==="string"&&/^\d{4}-\d\d-\d\d$/.test(x.day)&&x.day>="1900-01-01"&&x.day<=today&&shift(x.day,0)===x.day,"请填写有效日期，不能晚于今天")
      check(energy(x.value),"周用电量须为非负数，最多两位小数")
      return saveWeek(d,monday(x.day),x.value)
    }
    case "types":{
      admin();const name=short(x.name);check(!db.types.some(t=>t.name===name&&t.id!==x.id),"类型名称重复")
      if(x.id){const r=get(db,"types",x.id);r.name=name;log("types",r,"修改类型",name)}
      else add("types",{name},"新增类型",name)
      break
    }
    case "devices":{
      admin();const t=get(db,"types",x.type_id),d=x.id?get(db,"devices",x.id):null
      const info={code:short(x.code),name:short(x.name),model:short(x.model||'',80,true),location:short(x.location),retired:x.retired?1:0}
      check(!db.devices.some(r=>r.code===info.code&&r.id!==x.id),"设备编号重复")
      let g=d&&get(db,"groups",d.group_id)
      if(!g||g.type_id!==t.id){
        check(!d||!db.power.some(p=>p.device_id===d.id),"已有功耗记录，不可更换设备类型")
        g=db.groups.find(g=>g.type_id===t.id&&db.devices.filter(r=>r.group_id===g.id).length<10)
        if(!g){const name=String(db.groups.length+1).padStart(2,"0")+" 组";g=add("groups",{name,type_id:t.id},"创建分组",name)}
      }
      info.group_id=g.id
      check(d||!info.retired,"新增设备请先建档，再登记审批")
      if(d){check(info.retired===d.retired,"请通过运行状态登记报废或恢复审批");Object.assign(d,info);log("devices",d,"修改设备",info.name)}
      else add("devices",{...info,created:time,fault:0,wear:null},"新增设备",info.name)
      break
    }
    case "wear":{
      admin();const d=active(x.device_id),value=x.value
      check(Number.isFinite(value)&&value>=0&&value<=100)
      const r=add("wear",{device_id:d.id,group_id:d.group_id,previous:d.wear,value,...standard},"录入耗损",(d.wear==null?"未录入":d.wear+"%")+" → "+value+"%")
      d.wear=value;evaluate({...r,baseline:70,threshold:70,refs:null,status:value>=70?"异常":"正常"},"耗损告警",today)
      break
    }
    case "power":{
      const day=x.day
      check(/^\d\d\d\d-\d\d-\d\d$/.test(day)&&day<=today&&day>"1900-01-01"&&dateMinus(day,0)===day)
      const list=Object.entries(x.values);check(list.length&&list.length<=200)
      const prev=latest(db)
      for(const [key,value] of list){
        const d=active(Number(key));check(Number.isFinite(value)&&value>=0&&value<=1e9&&Math.abs(Math.round(value*1e4)-value*1e4)<.002)
        add("power",{day,value,device_id:d.id,group_id:d.group_id,...standard},prev.has(day+"-"+d.id)?"修正功耗":"录入功耗",day+" · "+value+" kWh")
      }
      const readings=[...latest(db).values()].filter(r=>r.day===day)
      for(const r of analyze(db,readings))evaluate(r,r.device_id?"设备功耗":"分组功耗",day)
      break
    }
    case "inspections":{
      const g=get(db,"groups",x.group_id),device_id=x.device_id??null
      check(["正常","异常"].includes(x.result));const text=note(x.result==="正常")
      if(device_id){const d=active(device_id);check(d.group_id===g.id);const was=d.fault;d.fault=Number(x.result==="异常")
        if(!pending(d.id)&&(d.fault||was))state(d,d.fault?"故障停用":"运行","逐台排查 · "+x.result)}
      add("inspections",{device_id,group_id:g.id,result:x.result,note:text,...standard},device_id?"逐台排查":"分组巡检",x.result+' '+text)
      break
    }
    case "repairs":{
      const a=x.alert_id?get(db,"alerts",x.alert_id):null
      check(!a||a.status==="待处理"&&!unreviewed(a),"告警已处理，请刷新")
      const d=a||active(x.device_id)
      const rec=add("repairs",{alert_id:a?.id||null,device_id:a?a.device_id:d.id,group_id:d.group_id,note:note(),status:"待复核",reviewer:null,reviewed_at:null,review:null,...standard},"登记维修",note())
      if(rec.device_id)state(get(db,"devices",rec.device_id),"维修中","维修单 WX-"+rec.id)
      if(a)handle(a,"处理中","关联维修单 WX-"+String(rec.id).padStart(3,"0"))
      break
    }
    case "review":{
      const r=get(db,"repairs",x.id);check(r.status!=="已完成"&&typeof x.passed==="boolean")
      Object.assign(r,{status:x.passed?"已完成":"待返修",review:note(),reviewer:operator,reviewed_at:time})
      log("repairs",r,x.passed?"复核通过":"复核未通过",note())
      if(x.passed&&r.alert_id)handle(get(db,"alerts",r.alert_id),"已处理",note())
      if(x.passed&&r.device_id&&!pending(r.device_id)){
        const d=get(db,"devices",r.device_id);d.fault=0
        state(d,"运行","维修复核通过 · "+note())
      }
      break
    }
    case "close":{
      const a=get(db,"alerts",x.id);check(a.status==="待处理"&&!unreviewed(a),"请先复核周能耗预警")
      handle(a,"已处理",note());break
    }
    default: throw Error("无效操作")
  }
  return {ok:true}
}

export {latest,dateMinus,analyze,categories,sorted}
