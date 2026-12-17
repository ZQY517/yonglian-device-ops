const categories:Record<string,string>={'排污泵':'给排水类','消防泵':'消防类','电梯':'电梯类','变压器':'供配电类','高压进线柜':'供配电类'}
export function identify(type:string,text:string){
 const symptoms=[['运行异响',/异响|响声|噪声|刮擦|撞击|啸叫|哐当|碎石声|摩擦声/],['流量下降',/(?:流量|出水量)(?:明显|持续|突然|逐渐)?(?:下降|减少|降低|偏低|不足|减小)|不出水/],['温升异常',/过热|高温|发热|温升/],['振动',/振动|震动/],['跳闸',/跳闸|过载/],['能耗异常',/能耗|用电|耗电/],['停运',/停运|停机|停梯/]] as const
 const detected=Object.keys(categories).find(n=>text.includes(n))||type
 return {type:detected,category:categories[detected]||'通用设备类',symptom:symptoms.filter(([,p])=>p.test(text)).map(([n])=>n).join('、')||'现场异常'}
}
export function interview(type:string,text:string){
 const info=identify(type,text)
 const isPump=info.type==='排污泵'&&info.symptom.includes('运行异响')
 const questions=isPump?[
   ['声音有什么特点？请只描述已经观察到的现象。','间歇刮擦或撞击','持续啸叫，振动增大','水位低时有碎石声','启停瞬间哐当'],
   ['对照停机前记录，电流、流量和液位有什么变化？','电流升高且波动，流量下降','电流基本正常，温升增大','低水位，电流偏低且出水不稳','暂无记录']
 ]:[['异常在什么时候出现？','启动时','持续运行时','停机前'],['已有的记录中伴随什么现象？','温升异常','振动增大','保护动作','暂无记录']]
 return {...info,isPump,questions}
}

export type Cause={name:string,confidence:number|null,features:string,action:string}
export type Report={causes:Cause[],safe:string,checks:string[],close:string}

const symptomPattern=/异响|响声|噪声|刮擦|撞击|啸叫|哐当|碎石声|摩擦声|发热|温升异常|温度异常|过热|流量下降|不出水|振动|跳闸|故障排查|能耗偏高|无法启动|不运行|异常停机/
export const wantsReport=(text:string)=>/五步(?:诊断)?报告|诊断报告|五步诊断|出具报告|生成报告|更新报告/.test(text)
export const isSymptom=(text:string)=>wantsReport(text)||(!/^请分析告警 #|^上次.*告警/.test(text)&&symptomPattern.test(text))
export function reportInputs(previous:string[],question:string,priorReport?:string[]){
 // A correction reuses only the prior observations, never intervening database questions or model guesses.
 if(priorReport){
   if(wantsReport(question)||/补充|更正|实际|没听|变成|改为|重新分析/.test(question)||
      (!/[?？]|怎样|如何|多少|哪些|为什么/.test(question)&&(symptomPattern.test(question)||/水位|电流|声音|流量|温度|参数/.test(question))))
     return [...priorReport,question]
   return
 }
 const items=[...previous,question]
 const first=items.findIndex(isSymptom)
 if(first<0)return
 const observed=items.slice(first)
 if(wantsReport(question)||observed.length===3)return observed
}
export function reportText(r:Report){
 return ['01　候选原因 · 模型估计，需人工复核',
  ...r.causes.map(c=>c.name+(c.confidence==null?' · 置信度待核实':' · '+c.confidence.toFixed(2))+'　'+c.features),
  '02　安全前置要求',r.safe,'03　排查步骤',...r.checks.map((v,i)=>i+1+'. '+v),
  '04　分支处理建议',...r.causes.map(c=>c.name+'　'+c.action),'05　闭环动作',r.close].join('\n')
}
