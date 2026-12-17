import {type Alert,type State,type Device} from './data'
import {reviewState,typeName} from './model'

const scenarios:Record<string,string[]>={
  排污泵:['排污泵运行异响','液位高却不出水怎么排查？','频繁启停与止回阀有关吗？','如何区分汽蚀和轴承磨损？','泵体振动偏大先查什么？','排空用时延长有哪些原因？'],
  变压器:['绕组温度持续升高怎么处理？','三相负荷不平衡如何排查？','风机停转有哪些风险？','异常嗡鸣与谐波有关吗？','怎样排查温度探头漂移？','母排接点过热如何处置？'],
  消防泵:['试泵建压缓慢怎么排查？','主备切换延迟如何处理？','稳压泵频繁启动是什么原因？','试泵振动变大如何处理？','压力表与远端读数不一致怎么办？','联动试验需要哪些记录？'],
  电梯:['平层偏差增大怎么办？','轿门反复开关是什么原因？','轿厢运行晃动如何处理？','门锁反馈异常如何处置？','光幕频繁误报怎么判断？','出现困人情况应如何应急响应？'],
  高压进线柜:['柜内湿度偏高如何处理？','接点温差过大有何风险？','保护通信中断怎么排查？','储能超时可能是什么原因？','局放异常需要核对哪些记录？','直流纹波超限有什么风险？']
}
export function prompts(s:State,d:Device,page:number){
  const pool=scenarios[typeName(s,d)]||['设备启动异常如何排查？','如何安排预防性维护？','运行参数偏离基准怎么办？','哪些情况需要停止使用？','检修后怎样复核？','现场应记录哪些数据？']
  const own=s.alerts.filter(a=>a.device_id===d.id)
  const recent=own.find(a=>a.fault_type)
  const question=recent?'上次'+recent.fault_type+'告警如何处理的？':'最近巡检发现哪些异常？'
  const open=own.filter(a=>a.status!=='已处理').length
  const related=open?'本机 '+open+' 条未结告警如何安排处理？':'概括本机健康和维修情况'
  return [[pool[0],pool[1],question,related],[pool[2],pool[3],'最近四周能耗有异常吗？','最近巡检及复测结果如何？'],
    [pool[4],pool[5],'哪些维修工单还未闭环？','本机上次耗损率是多少？']][page%3]
}
export function alertQuestion(a:Alert,type:string,retired:boolean){
  if(!Object.hasOwnProperty.call(scenarios,type))type='其他设备'
  const unit=a.unit||(a.kind==='耗损告警'?'%':'kWh')
  const scope=a.device_id?type+'设备 #'+a.device_id:type+'分组 #'+a.group_id+'（组均值）'
  const subject=[a.kind,a.fault_type,a.metric].filter(Boolean).join(' · ')
  const value=a.value+' '+unit
  const limit=a.kind==='周能耗预警'&&a.lower!=null?'周基准范围 '+a.lower+'–'+a.upper+' kWh':
    '阈值 '+Number(a.threshold.toFixed(4))+' '+unit
  const review=reviewState(a)
  const state=a.status+(review?' · '+review:'')
  const context=(a.source==='演示补录'?'演示补录 · ':'')+scope+'，'+a.day+'，'+subject+'，'+value+'，'+limit+'，'+state
  return '请分析告警 #'+a.id+'（'+context+'）。'+(retired?'该设备已退役，仅复盘历史处理。':'')+
    (a.status==='已处理'?'这类问题怎么处理？请结合这次的处置和复测记录，说明如何防止复发。':'这个问题怎么处理？请结合关联记录说明风险、排查要点和复核方法。')
}
