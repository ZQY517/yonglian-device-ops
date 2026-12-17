import {now,mutate} from "./engine.js"
import {query} from "./read.js"
import {status,validRequest,consult} from "./ai.js"
import QR from "qrcode/lib/core/qrcode.js"

const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin"}
const reply=(obj,status=200)=>Response.json(obj,{headers,status})
const error=(detail,status=400)=>reply({detail},status)
const parts=64
function qrcode(url) {
  const modules=QR.create(url,{errorCorrectionLevel:"M"}).modules
  let d=""
  for(let i=0;i<modules.size;i++)for(let j=0;j<modules.size;j++)
    if(modules.get(i,j))d+="M"+(j+4)+" "+(i+4)+"h1v1h-1Z"
  const len=modules.size+8
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 '+len+' '+len+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+d+'"/></svg>'
  return new Response(svg,{headers:{...headers,"Content-Type":"image/svg+xml"}})
}
async function load(DB,history,write,onlyHistory=false) {
  const filter=onlyHistory?" WHERE collection='history'":history?"":write?" WHERE collection!='history' OR chunk=(SELECT MAX(chunk) FROM records WHERE collection='history')":" WHERE collection!='history'"
  const [head,documents]=await DB.batch([
    DB.prepare("SELECT id,event_count FROM revisions ORDER BY id DESC LIMIT 1"),
    DB.prepare("SELECT collection,chunk,payload FROM records"+filter+" ORDER BY collection,chunk")
  ])
  const model={history:[],care:[],weekly:[],week_rules:[]},before=new Map()
  for(const row of documents.results){
    const {collection,chunk,payload}=row
    if(!model[collection])model[collection]=[]
    model[collection].push(...JSON.parse(payload))
    if(write)before.set(collection+"-"+chunk,payload)
  }
  const rev=head.results[0]
  model.eventOffset=rev.event_count-model.history.length
  return {model,rev,before}
}
async function save(DB,{model,rev,before}){
  // Unique next revision guards against interleaved edits. D1 batches are atomic.
  const statements=[DB.prepare('INSERT INTO revisions(id,event_count) VALUES(?,?)').bind(rev.id+1,model.eventOffset+model.history.length)]
  for(const [key,rows] of Object.entries(model)){
    if(!Array.isArray(rows))continue
    const offset=key==="history"?model.eventOffset:0
    // Only the final block of these append-only ledgers can have changed.
    let first=0
    if(['power','weekly','week_rules','inspections','wear','care'].includes(key)){
      while(before.has(key+"-"+(first/parts+1)))first+=parts
    }
    for(let i=first;i<rows.length;i+=parts){
      const chunk=(offset+i)/parts
      const prev=before.get(key+"-"+chunk)
      const payload=JSON.stringify(rows.slice(i,i+parts))
      if(payload!==prev&&(!prev||JSON.stringify(JSON.parse(prev))!==payload)){
        statements.push(DB.prepare("INSERT INTO records(collection,chunk,payload) VALUES (?,?,?) ON CONFLICT(collection,chunk) DO UPDATE SET payload=excluded.payload").bind(key,chunk,payload))
      }
    }
  }
  await DB.batch(statements)
}
async function readConsultation(DB,names){
  const statement='SELECT collection,payload FROM records WHERE collection IN ('+names.map(()=>'?').join(',')+') ORDER BY collection,chunk'
  const rows=await DB.prepare(statement).bind(...names).all()
  const db=Object.fromEntries(names.map(name=>[name,[]]))
  for(const {collection,payload} of rows.results)db[collection].push(...JSON.parse(payload))
  return db
}
async function api(request,env,url){
  const path=url.pathname.slice(5),params=url.searchParams
  if(request.method==="GET"){
    if(path==="ai/status")return reply(await status(env))
    if(path==="health")return reply({service:"xunwei",ok:(await env.DB.prepare("SELECT 1 AS ready FROM revisions LIMIT 1").first())?.ready===1})
    if(/^qr\/[1-9]\d{0,6}$/.test(path))return qrcode(url.origin+"/inspect/"+path.slice(3))
    if(!["state","history","export"].includes(path))return error("未找到接口",404)
    const table=params.get("table")||"all"
    if(!["all","care","cases","history","devices","types","groups","power","wear","weekly","week_rules","inspections","alerts","repairs"].includes(table))return error("无效数据类型")
    const {model}=await load(env.DB,path==='history'||(path==='export'&&["history","all"].includes(table)),false,path==='history'||(path==='export'&&table==='history'))
    const result=query(model,path,params,url.origin)
    if(path!=="export")return reply(result)
    const csv=params.get("fmt")==="csv"
    return new Response(result,{headers:{...headers,
      "Content-Type":(csv?"text/csv":"application/json")+"; charset=utf-8",
      "Content-Disposition":"attachment; filename=lianfeng-"+table+"-"+now().slice(0,10)+(csv?".csv":".json")}})
  }
  if(request.method!=="POST"||!["ai/consult","care","week_review","types","devices","power","wear","weekly","week_rules","inspections","repairs","review","close"].includes(path))return error("不支持的操作",405)
  if(request.headers.get("Origin")!==url.origin||request.headers.get("Content-Type")?.split(";")[0]!=="application/json")return error("请从本站提交",403)
  if(Number(request.headers.get("Content-Length")??"100000")>16384)return error("内容过长",413)
  const input=await request.json().catch(()=>null)
  if(!input||typeof input!=="object"||Array.isArray(input))return error("无法读取提交内容")
  if(path==="ai/consult"){
    if(!validRequest(input))return error("请确认设备编号和问题长度")
    const read=names=>readConsultation(env.DB,names)
    const meta=await read(['devices','groups','types',...(input.alert_id?['alerts']:[])])
    return consult(request,env,meta,input,headers,read)
  }
  const state=await load(env.DB,false,true)
  let result
  try{result=mutate(state.model,path,input,now())}
  catch(e){return error(e instanceof TypeError||e instanceof RangeError?"请检查提交内容":e.message)}
  try{await save(env.DB,state)}
  catch(e){if(e.message.includes("UNIQUE constraint"))return error("记录已被其他访客更新，请刷新后重试",409);throw e}
  return reply(result)
}
export default {
  async fetch(request,env){
    const url=new URL(request.url)
    try{
      if(url.pathname.startsWith("/api/"))return await api(request,env,url)
      if(/^\/inspect\/\d+$/.test(url.pathname))return env.ASSETS.fetch(new Request(url.origin+"/",request))
      return env.ASSETS.fetch(request)
    }catch(e){
      console.error("Public demo operation failed",url.pathname,e.name)
      return error("暂时无法读取平台数据，请稍后再试",503)
    }
  }
}
