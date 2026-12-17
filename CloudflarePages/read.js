import {now,latest,dateMinus,analyze,categories,sorted} from './engine.js'
import cases from './src/cases.json' with {type:'json'}
import {monday,ruleAt} from './src/weekly-model.js'

export function ledger(db,d,today){
  const records=(db.care||[]).filter(r=>r.device_id===d.id).reverse()
  const last=records.find(r=>r.event==="运行状态")
  const running=d.retired?"报废/封存":db.repairs.some(r=>r.device_id===d.id&&r.status!=="已完成")?"维修中":
    d.fault?"故障停用":last?.payload.state||"运行"
  const result=running==="运行"?records.find(r=>r.event==="健康评估"):null
  return {...d,operating_state:running,state_time:last?.time||d.created,state_operator:last?.operator||null,
    week_rule:ruleAt(db,d.id,monday(today))||null,health_score:result?.payload.score??null,
    health_grade:result?.payload.grade||null,assessed_at:result?.time||null}
}

export function query(db,path,params,origin) {
  const time=now(),today=time.slice(0,10),day=params.get('day')||today
  const table=params.get("table")||'all'
  if(path==="state"){
    const {types,devices,groups}=db
    const daily={},totals={},selected=new Map()
    for(const r of db.power){
      const dates=daily[r.device_id]??={}
      totals[r.day]=(totals[r.day]||0)+r.value-(dates[r.day]||0)
      dates[r.day]=r.value
      if(r.day===day)selected.set(r.device_id,r)
    }
    const readings=[...selected.values()]
    const trend=Array.from({length:28},(_,i)=>{
      const d=dateMinus(today,27-i)
      return {day:d,total:totals[d]==null?null:Number(totals[d].toFixed(4))}
    })
    return {types,groups,devices,care:db.care||[],week_rules:db.week_rules,weekly:db.weekly,daily,readings,trend,analysis:analyze(db,readings),time,today,day,origins:[origin],feishu:false,
      ...Object.fromEntries(['inspections','alerts','wear','repairs'].map(k=>[k,sorted(db[k])]))}
  }
  const events=()=>sorted(db.history.filter(row=>{
    const v=k=>params.get(k)
    return (!v("start")||v("start")<=row.day)&&(!v("end")||v("end")>=row.day)&&
      (!v("operator")||row.operator.includes(v("operator")))&&
      ["device_id","group_id","kind","category"].every(k=>!v(k)||v(k)===String(row[k]))
  }))
  if(path==="history"){
    const all=events(),offset=20*(Number(params.get("page")||1)-1)
    return {items:all.slice(offset,offset+20),total:all.length}
  }
  if(path!=="export")throw Error("未找到接口")
  const data={}
  for(const k of Object.keys(categories))if(table===k||table==='all')data[k]=db[k]
  if(table==='cases'||table==='all')data.cases=cases
  if(data.devices)data.devices=data.devices.map(d=>ledger(db,d,today))
  if(data.alerts)data.alerts=data.alerts.map(a=>a.kind==='周能耗预警'&&a.status==='待处理'&&!a.review_status?{...a,review_status:'待复核'}:a)
  if(data.power){const last=latest(db);data.power=data.power.map(r=>({...r,is_latest:Number(last.get(r.day+'-'+r.device_id).id===r.id)}))}
  if(table==='history'||table==='all')data.history=events()
  if(params.get('fmt')!=='csv')return JSON.stringify(data,null,2)
  const rows=Object.entries(data).flatMap(([table,list])=>list.map(r=>({table,...r})))
  const fields=[...new Set(rows.flatMap(r=>Object.keys(r)))]
  function cell(v){
    let text=(typeof v==='object'&&v!==null?JSON.stringify(v):String(v??""))
    if(typeof v==='string'&&/^[\s]*[=+@-]/.test(text))text="'"+text
    return '"'+text.replaceAll('"','""')+'"'
  }
  return '\uFEFF'+fields.join(",")+"\r\n"+rows.map(r=>fields.map(k=>cell(r[k])).join(",")).join("\r\n")
}
