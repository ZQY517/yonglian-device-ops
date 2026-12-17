import type {State,Device,Alert,Ctx} from './data'
import {shift} from './weekly-model.js'

export type Payload=Record<string,any>
export type RecordItem={id:number,device_id:number|null,group_id:number|null,event:string,operator:string,time:string,detail:string,payload:Payload}
export const careEvents=['运行状态','健康评估','健康联动','大修报废评估','评估结论','站内通知','问诊归档','引用建议','自有经验']
export const history=(s:State,id:number,event?:string)=>(s.care||[]).filter(r=>r.device_id===id&&(!event||r.event===event)).reverse()
export const typeName=(s:State,d:Device)=>s.types.find(t=>s.groups.find(g=>g.id===d.group_id)?.type_id===t.id)?.name||'通用设备'
export const reviewState=(a:Alert)=>a.review_status||(a.kind==='周能耗预警'&&a.status==='待处理'?'待复核':'')
export const needsReview=(a:Alert)=>reviewState(a)==='待复核'
export const states=['运行','备用','停机','维修中','故障停用','报废/封存']
export const evidence=['人工核实电流、转速或流量等运行参数','通电待命，设备尚未启动','计划停用或季节性停机','登记维修工单，复核完成后恢复运行','故障导致非计划停运，记录故障现象','管理员登记已完成的报废或封存审批']
export function operating(s:State,d:Device):string{
  if(d.retired)return states[5]
  if(s.repairs.some(r=>r.device_id===d.id&&r.status!=='已完成'))return states[3]
  if(d.fault)return states[4]
  return history(s,d.id,'运行状态')[0]?.payload.state||states[0]
}
export const currentAssessment=(s:State,d:Device)=>operating(s,d)==='运行'?history(s,d.id,'健康评估')[0]:undefined
export const assessmentTasks=(s:State)=>s.care.filter(r=>r.event==='大修报废评估'&&!s.care.some(t=>t.event==='评估结论'&&t.payload.task_id===r.id))
export const saveRecord=(c:Ctx,event:string,device_id:number|null,detail:string,payload:Payload)=>
  c.save('care',{event,device_id,detail,payload},event+'已保存')
export const gradeNames=['健康','关注','预警','高危']
export const config={
  thresholds:[85,70,50],redCap:49,version:'LF-1.0',window:90,majorWear:90,
  dimensions:['运行参数','故障与可靠性','维保执行','巡检与隐患','役龄与寿命'],
  templates:{
    '给排水 / 供配电':[30,25,20,15,10],'电梯':[35,20,25,10,10],'消防':[15,20,30,25,10],
    '通用（无在线监测）':[0,35,30,25,10],'弱电智能化':[25,30,20,15,10]
  },
  parameters:[[60,85,.30],[1.8,4.5,.30],[70,105,.20],[5,20,.20]],
  reliability:{weights:[.4,.3,.3],limits:[4,3000,5],repeat:10,cap:30},
  maintenance:{weights:[.4,.3,.3],targets:[98,95,100]},
  inspection:{weights:[.6,.4],hazards:[2,5,20]},
  life:{free:.5,overhaul:5,cap:15},decay:{late:.2,overdue:.5,cap:10},
  extra:{wearFree:30,wear:.15,energy:.2,hourFree:.5,hours:20,caps:[10,10,10],alerts:[.5,2,5],alertCap:10},
  actions:['按常规周期巡检','加密巡检，下次维保重点检查','自动生成检修工单，7 天内处理','通知责任人和主管，评估停用并发起大修或报废评估']
}
export const groupsOfInputs=[
  ['实际耗损率 %','周能耗越界幅度 %','累计运行小时','设计运行小时','一般告警次数','较大告警次数','重大告警次数'],
  ['轴承温度 °C','振动烈度 mm/s','电流占额定 %','出口压力偏差 %'],
  ['年故障次数','MTBF 小时','故障停机率 %','90 天重复故障次数'],
  ['保养完成率 %','按期完成率 %','整改率 %'],
  ['巡检执行率 %','隐患闭环率 %','一般隐患数','较大隐患数','重大隐患数'],
  ['已用年限','设计寿命（年）','大修次数','保养超期天数','隐患逾期条次']
]
export const sampleInputs=[26,0,18000,60000,0,0,0,68,4.3,78,6.7,2,2000,.35,0,100,95,100,98,100,2,0,0,8,15,0,15,0]
export const redFlags=['未触发','特种设备检验不合格或超期','重大隐患未按期整改','重大安全事件未完成整改','消防设备故障、屏蔽或停用','带病运行超过 24 小时']
type WeightTemplate=keyof typeof config.templates
function templateFor(type:string):WeightTemplate{
  // 消防泵优先使用消防权重，避免被通用泵类规则匹配。
  if(/消防/.test(type))return '消防'
  if(/电梯/.test(type))return '电梯'
  if(/弱电/.test(type))return '弱电智能化'
  if(/泵|给排水|供配电|变压器|进线柜/.test(type))return '给排水 / 供配电'
  return '通用（无在线监测）'
}
export function initial(s:State,d:Device){
  const template=templateFor(typeName(s,d))
  const week=(s.weekly||[]).filter(w=>w.device_id===d.id).sort((a,b)=>b.day.localeCompare(a.day)||b.id-a.id)[0]
  const excess=week?Math.max(0,week.value-week.upper,week.lower-week.value):0
  const bound=week?(week.value>week.upper?week.upper:week.lower):1
  const alerts=s.alerts.filter(a=>a.device_id===d.id&&a.time.slice(0,10)>=shift(s.today,1-config.window)&&a.review_status!=='已忽略')
  const counts=[0,0,0]
  for(const a of alerts)counts[a.kind==='耗损告警'?a.value>=config.majorWear?2:1:0]++
  const prior=history(s,d.id,'健康评估')[0]?.payload
  const values:number[]=Array.isArray(prior?.values)&&prior.values.length===sampleInputs.length?prior.values.slice():sampleInputs.slice()
  values.splice(0,7,d.wear??values[0],week?Number((100*excess/(bound||1)).toFixed(2)):values[1],values[2],values[3],...counts)
  return {values,template,red:prior?.red||redFlags[0],week}
}
export function score(v:number[],template:WeightTemplate,red:string){
  const c=config, w=c.templates[template],x=c.extra
  const floor=(n:number)=>Math.max(0,n)
  const ratio=(n:number)=>100*Math.min(1,floor(n))
  const sum=(a:number[],b:number[])=>a.reduce((n,z,i)=>n+z*b[i],0)
  const d1=c.parameters.reduce((n,[base,limit,weight],i)=>{
    const delta=floor((v[7+i]-base)/(limit-base))
    return n+weight*floor(100-70*Math.min(1,delta)-30*floor(delta-1))
  },0)
  const r=c.reliability,m=c.maintenance,h=c.inspection,l=c.life
  const d2=floor(sum(r.weights,[ratio(1-v[11]/r.limits[0]),ratio(v[12]/r.limits[1]),ratio(1-v[13]/r.limits[2])])-Math.min(r.cap,r.repeat*v[14]))
  const d3=sum(m.weights,m.targets.map((t,i)=>ratio(v[15+i]/t)))
  const d4=floor(sum(h.weights,[v[18],v[19]])-sum(h.hazards,v.slice(20,23)))
  const d5=floor(ratio((1-v[23]/v[24])/(1-l.free))-Math.min(l.cap,v[25]*l.overhaul))
  const dimensions=[d1,d2,d3,d4,d5]
  const base=sum(w,dimensions)/100
  const deductions=[Math.min(c.decay.cap,v[26]*c.decay.late),Math.min(c.decay.cap,v[27]*c.decay.overdue),
    Math.min(x.caps[0],floor(v[0]-x.wearFree)*x.wear), Math.min(x.caps[1],v[1]*x.energy),
    Math.min(x.caps[2],floor(v[2]/v[3]-x.hourFree)*x.hours),Math.min(x.alertCap,sum(x.alerts,v.slice(4,7)))]
  const total=deductions.reduce((a,b)=>a+b,0)
  const value=Math.round(Math.min(red===redFlags[0]?100:c.redCap,floor(base-total))*10)/10
  const tier=c.thresholds.filter(t=>value<t).length
  return {score:value,grade:gradeNames[tier],action:c.actions[tier],values:v,template,red,dimensions,weights:w,base,deductions,total,version:c.version}
}
