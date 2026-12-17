import type {WeekRule,Weekly} from './weekly-model.js'
export type User={operator:string,role:'管理员'|'操作员'}
export type Device={id:number,group_id:number,code:string,name:string,model:string,location:string,wear:number|null,created:string,fault:number,retired:number}
export type Named={id:number,name:string}
export type Group=Named&{type_id:number}
export type RecordBase={id:number,operator:string,time:string,device_id:number|null,group_id:number}
export type Alert=RecordBase&{source?:string,fault_type?:string,metric?:string,unit?:string,cause?:string,inspection_id?:number,recheck_id?:number,verified_value?:number,rule_id?:number,review_status?:string,reviewer?:string,review_note?:string,reviewed_at?:string,kind:string,lower?:number,upper?:number,season?:string,day:string,value:number,baseline:number,threshold:number,refs:number,status:string,is_above:number,resolution:string,handler:string,handled_at:string,delivery:string}
export type Repair=RecordBase&{due?:string,alert_id:number|null,note:string,status:string,review:string,reviewer:string,reviewed_at:string}
export type Check=RecordBase&{result:string,note:string,source?:string,phase?:string,metric?:string,value?:number,unit?:string}
export type Reading=RecordBase&{day:string,value:number}
export type Analysis={type_id:number,device_id:number|null,group_id:number,size:number,refs:number,value:number,baseline:number|null,threshold:number|null,status:string}
export type EventRow=RecordBase&{action:string,detail:string,category:string,snapshot:Record<string,unknown>,kind:string,day:string,record_id:number}
export type State={
  care:import('./model').RecordItem[],
  daily:Record<number,Record<string,number>>,
  weekly:Weekly[],week_rules:WeekRule[],
  day:string,today:string,time:string,feishu:boolean,origins:string[],
  types:Named[],groups:Group[],devices:Device[],alerts:Alert[],repairs:Repair[],inspections:Check[],
  readings:Reading[],wear:(RecordBase&{value:number,previous:number|null})[],analysis:Analysis[],
  trend:{day:string,total:number|null,inspected:number,alerts:number,high:number}[]
}
export const num=(v:number|null|undefined,p=2)=>v==null?'—':v.toLocaleString('zh-CN',{maximumFractionDigits:p})
export const dt=(s?:string)=>s?s.slice(0,16).replace('T',' '):'—'
export const deliveryLabel=(a:Alert)=>a.delivery==='演示数据'||!a.delivery?'未配置':a.delivery
export const rate=(n:number,t:number)=>t?num(100*n/t,1)+'%':'—'
export const kinds=['耗损告警','设备功耗','分组功耗','周能耗预警','巡检告警']
export const statuses=['无待办','待排查','维修中','已退役']
export const colors=['#4666f6','#ffac36','#19c2a0','#dce3f0']
export const pages=['运维总览','设备台账','巡检管理','功耗分析','告警中心','维修管理','历史查询','数据导出','系统设置','分组巡检','能耗优化','健康档案','AI 问诊','知识库']
export type Route={page:number,filter?:string,id?:number}
export type Modal={type:string,id?:number,gid?:number,rid?:number,event?:EventRow,mode?:string}
export type Ctx={s:State,u:User,open:(m:Modal|null)=>void,go:(page:number,filter?:string,id?:number)=>void,save:(api:string,body:object,msg?:string)=>Promise<boolean>,changeUser:(u:User)=>void,refresh:(day?:string)=>Promise<void>,toast:(msg:string)=>void}
export function look(s:State){
  const dev=(id?:number|null)=>s.devices.find(d=>d.id===id)
  const group=(id?:number)=>s.groups.find(g=>g.id===id)
  const type=(id?:number)=>s.types.find(t=>t.id===id)?.name||'—'
  const gl=(id?:number)=>group(id)?.name||'—'
  const gn=(id?:number)=>gl(id)+' · '+type(group(id)?.type_id)
  const groupDevices=(id:number)=>s.devices.filter(d=>d.group_id===id&&!d.retired)
  const groups=s.groups.filter(g=>groupDevices(g.id).length)
  const inspected=(id:number)=>s.inspections.find(c=>!c.device_id&&c.group_id===id&&c.time.startsWith(s.today))
  const status=(d:Device)=>d.retired?3:s.repairs.some(r=>r.device_id===d.id&&r.status!=='已完成')?2:
    d.fault||s.alerts.some(a=>a.device_id===d.id&&a.status!=='已处理')?1:0
  const unresolved=s.alerts.filter(a=>a.status!=='已处理')
  const label=(id?:number|null)=>{const d=dev(id);return d?d.name+' · '+d.code:'—'}
  const target=(r:{device_id:number|null,group_id:number})=>r.device_id?label(r.device_id):gn(r.group_id)
  return {dev,group,type,gl,gn,groupDevices,groups,inspected,status,unresolved,label,target}
}
export {service as api} from './service'
