/// <reference types="vite/client" />
import {request,qrData} from './browser-store.js'
export const standalone=import.meta.env.MODE==='standalone'
export const groupURL=(base:string,gid:string)=>standalone?location.origin+location.pathname+'?inspect='+gid:base.replace(/\/+$/,'')+'/inspect/'+gid
export const groupQR=(base:string,gid:string)=>standalone?qrData(groupURL(base,gid)):'/api/qr/'+gid+'?base='+encodeURIComponent(base)
export async function service<T>(path:string,body?:object):Promise<T>{
  if(standalone)return request<T>(path,body)
  const res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
  if(!res.ok){const err=await res.json().catch(()=>({}));throw Error(typeof err.detail==='string'?err.detail:'请检查填写内容和数值范围')}
  return res.json()
}
export async function exportClick(e:{preventDefault():void,currentTarget:HTMLAnchorElement}){
  if(!standalone)return
  e.preventDefault()
  const search=new URL(e.currentTarget.href).search
  const params=new URLSearchParams(search)
  const csv=params.get('fmt')==='csv'
  const content=await request<string>('export'+search)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type:csv?'text/csv;charset=utf-8':'application/json'}))
  a.download='lianfeng-'+params.get('table')+(csv?'.csv':'.json')
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
