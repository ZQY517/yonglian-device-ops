import {monday,shift,latestWeeks,weekInfo,judgment} from './weekly-model.js'

// All days come from the CST ledger. Daily and weekly readings are independent.
const month=(day,offset=0)=>{
  const d=new Date(day.slice(0,7)+'-01')
  d.setUTCMonth(d.getUTCMonth()+offset)
  return d.toISOString().slice(0,10)
}
const round=v=>Number(v.toFixed(4))
export const md=day=>day.slice(5).replace('-','/')
export function windowFor(day,view){
  if(view==='周'){
    const start=monday(day)
    return {start,end:shift(start,6),prev:shift(start,-7),next:shift(start,7),title:start+' 至 '+shift(start,6)}
  }
  const index=Number(day.slice(5,7))-1
  const step=view==='季度'?3:12
  const start=month(day,-(index%step))
  const next=month(start,step)
  return {start,end:shift(next,-1),prev:month(start,-step),next,
    title:start.slice(0,4)+' 年'+(view==='季度'?' 第 '+(Math.floor(index/3)+1)+' 季度':'')}
}
export function aggregate(daily,period,today){
  let value=0,days=0
  for(const [day,n] of Object.entries(daily||{})){
    if(day<period.start||day>period.end||day>today||!Number.isFinite(n))continue
    value+=n
    days++
  }
  return {value:days?round(value):null,days}
}
export function series(s,id,day,view){
  const period=windowFor(day,view)
  const daily=s.daily?.[id]||{}
  const weeks=latestWeeks(s,id)
  const limits=new Map()
  const points=[]
  let start=period.start
  while(start<=period.end){
    let end=view==='周'?start:view==='季度'?shift(monday(start),6):shift(month(start,1),-1)
    if(end>period.end)end=period.end
    let days=0,value=0,lower=0,upper=0,baseline=0,samples=0
    for(let date=start;date<=end;date=shift(date,1)){
      const v=daily[date],has=Number.isFinite(v)&&date<=s.today
      if(has){days++;value+=v}
      // Do not compare a partial sum with a whole month. In a week show the full reference band.
      if(!has&&view!=='周')continue
      const week=monday(date)
      if(!limits.has(week))limits.set(week,weekInfo(s,id,week,weeks))
      const info=limits.get(week)
      if(info){samples++;lower+=info.lower/7;upper+=info.upper/7;baseline+=info.baseline/7}
    }
    const info=samples&&samples===(view==='周'?1:days)?{lower:round(lower),upper:round(upper),baseline:round(baseline)}:null
    const row=days?{value:round(value),status:info?judgment(round(value),info):'未设基准'}:undefined
    const label=view==='年度'?Number(start.slice(5,7))+'月':md(start)
    points.push({day:start,end,label,days,info,row})
    start=shift(end,1)
  }
  return {...period,...aggregate(daily,period,s.today),points}
}
