import type {State} from './data'
export type View='周'|'季度'|'年度'
export type Range={start:string,end:string}
export type EnergyPoint={day:string,end:string,label:string,days:number,info:{lower:number,upper:number,baseline:number}|null,row?:{value:number,status:string,operator?:string}}
type Window=Range&{prev:string,next:string,title:string}
type Summary={value:number|null,days:number}
export function windowFor(day:string,view:View):Window
export function aggregate(daily:Record<string,number>|undefined,period:Range,today:string):Summary
export function series(s:State,id:number,day:string,view:View):Window&Summary&{points:EnergyPoint[]}
export function md(day:string):string
