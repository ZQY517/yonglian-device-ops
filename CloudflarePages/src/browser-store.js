import {mergeExperiences,upgradeDemo} from '../energy-demo.js'
import {mutate,now} from '../engine.js'
import {deviceFacts,queryPlan} from '../context.js'
import {query} from '../read.js'
import QR from 'qrcode/lib/core/qrcode.js'

let ready
function connect(){
  return ready ||= new Promise((resolve,reject)=>{
    const req=indexedDB.open('yonglian-device-ops-v1',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('model')
    req.onerror=()=>reject(req.error)
    req.onsuccess=async()=>{
      const db=req.result
      try{
        const upgraded=await new Promise((yes,no)=>{
          const get=db.transaction('model').objectStore('model').count('experience-demo-v1')
          get.onsuccess=()=>yes(get.result)
          get.onerror=()=>no(get.error)
        })
        if(!upgraded){
          const demo=await (await fetch('./demo.json')).json()
          const tx=db.transaction('model','readwrite')
          const store=tx.objectStore('model')
          const energy=store.count('energy-demo-v2')
          const current=store.get('db')
          current.onsuccess=()=>{
            if(!current.result)store.put(demo,'db')
            else{
              if(!energy.result)upgradeDemo(current.result,demo)
              mergeExperiences(current.result,demo)
              store.put(current.result,'db')
            }
            store.put(true,'energy-demo-v2')
            store.put(true,'experience-demo-v1')
          }
          tx.onabort=()=>reject(tx.error)
          tx.oncomplete=()=>resolve(db)
        }else resolve(db)
      }catch(error){reject(error)}
    }
  })
}
export async function request(path,body){
  const db=await connect()
  const [route,q]=path.split('?')
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('model',body?'readwrite':'readonly')
    const store=tx.objectStore('model')
    const req=store.get('db')
    let result
    req.onsuccess=()=>{
      try{
        if(body){
          result=mutate(req.result,route,body,now())
          store.put(req.result,'db')
        }else if(route==='ai/context'){
          const params=new URLSearchParams(q)
          const plan=queryPlan({question:params.get('q')||'',history:params.getAll('previous').map(q=>({q}))})
          result=deviceFacts(req.result,Number(params.get('id')),Number(params.get('alert')),plan)
        }else result=query(req.result,route,new URLSearchParams(q),location.origin)
      }catch(e){reject(e);tx.abort()}
    }
    tx.oncomplete=()=>resolve(result)
    tx.onabort=()=>reject(tx.error||new Error("本地保存失败"))
  })
}
export function qrData(url){
  const {modules:m}=QR.create(url,{errorCorrectionLevel:'M'})
  let d=''
  for(let i=0;i<m.size;i++)for(let j=0;j<m.size;j++)if(m.get(i,j))d+='M'+(j+4)+' '+(i+4)+'h1v1h-1Z'
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 '+(m.size+8)+' '+(m.size+8)+'"><rect width="100%" height="100%" fill="white"/><path d="'+d+'"/></svg>')
}
