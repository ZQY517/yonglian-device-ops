export const standalone=false
export const groupURL=(base:string,gid:string)=>base.replace(/\/+$/,'')+'/inspect/'+gid
export const groupQR=(base:string,gid:string)=>'/api/qr/'+gid+'?base='+encodeURIComponent(base)
export async function service<T>(path:string,body?:object):Promise<T>{
  const res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
  if(!res.ok){const err=await res.json().catch(()=>({}));throw Error(typeof err.detail==='string'?err.detail:'请检查填写内容和数值范围')}
  return res.json()
}
export function exportClick(){}
