import type {State,EventRow} from './data'

// Only translate legacy labels in the view. Storage, exports and data upgrades use the original markers.
const aliases=[
  ['演示补录','预置历史样本'],['演示数据','系统预置'],['演示·','预置·'],
  ['演示巡检员','测试巡检员'],['历史演示 ·','历史样本 ·'],['公网演示 ·','公网验证 ·']
]
export function displayText(value:string){
  if(!value.includes('演示'))return value
  return aliases.reduce((s,[raw,label])=>s.replaceAll(raw,label),value)
}
export function operatorFilter(value:string){
  const pair=aliases.find(([,label])=>value.startsWith(label))
  return pair?pair[0]+value.slice(pair[1].length):value
}
function displayRow<T extends object>(row:T):T{
  const result={...row}
  for(const key of ['operator','source','handler','reviewer','review_note','resolution','note','detail'] as (keyof T)[]){
    const v=row[key]
    if(typeof v==='string')result[key]=displayText(v) as T[keyof T]
  }
  return result
}
export function displayState(state:State):State{
  return {...state,care:(state.care||[]).map(displayRow),inspections:state.inspections.map(displayRow),
    alerts:state.alerts.map(displayRow),repairs:state.repairs.map(displayRow),wear:state.wear.map(displayRow),
    readings:state.readings.map(displayRow),weekly:(state.weekly||[]).map(displayRow),week_rules:(state.week_rules||[]).map(displayRow)}
}
export const displayEvent=(row:EventRow)=>displayRow(row)
export const displaySnapshot=(snapshot:unknown)=>JSON.stringify(snapshot,(key,value)=>
  key==='delivery'&&value==='演示数据'?'未配置':typeof value==='string'?displayText(value):value,2)
