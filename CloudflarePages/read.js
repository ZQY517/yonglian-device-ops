import {now,latest,dateMinus,analyze,categories,sorted} from './engine.js'
export function query(db,path,params,origin) {
  const time=now(),today=time.slice(0,10),day=params.get('day')||today
  const table=params.get("table")||'all'
  if(path==="state"){
    const {types,devices,groups}=db
    const all=[...latest(db).values()]
    const readings=all.filter(r=>r.day===day)
    const trend=Array.from({length:28},(_,i)=>{
      const d=dateMinus(today,27-i),rows=all.filter(r=>r.day===d)
      return {day:d,total:rows.length?Number(rows.reduce((v,r)=>v+r.value,0).toFixed(4)):null}
    })
    return {types,groups,devices,week_rules:db.week_rules,weekly:db.weekly,readings,trend,analysis:analyze(db,readings),time,today,day,origins:[origin],feishu:false,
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
