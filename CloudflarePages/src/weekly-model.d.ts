import type {RecordBase,State} from './data'
export type WeekRule=RecordBase&{day:string,winter_from:number,summer_from:number,winter_min:number,winter_max:number,summer_min:number,summer_max:number,transition_months?:number[],transition_min?:number,transition_max?:number}
export type WeekInfo={rule_id:number,season:string,lower:number,upper:number,baseline:number,refs:number}
export type Weekly=RecordBase&WeekInfo&{day:string,value:number,status:string}
export function shift(day:string,days:number):string
export function monday(day:string):string
export function latestWeeks(db:State,id:number):Map<string,Weekly>
export function ruleAt(db:State,id:number,day:string):WeekRule|undefined
export function rangeFor(rule:WeekRule,day:string):Pick<WeekInfo,'season'|'lower'|'upper'|'rule_id'>
export function weekInfo(db:State,id:number,day:string,readings?:Map<string,Weekly>):WeekInfo|null
export function judgment(value:number,limits:{lower:number,upper:number}):'偏高'|'偏低'|'正常'
