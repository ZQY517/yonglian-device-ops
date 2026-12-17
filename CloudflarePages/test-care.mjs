// Run with Node.js 22.12+ after npm ci.
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mutate} from './engine.js'
import {query} from './read.js'
import {rangeFor} from './src/weekly-model.js'
const bundle=await build({stdin:{contents:"export * from './src/model.ts';export * from './src/diagnosis.ts';export * from './src/questions.ts'",resolveDir:process.cwd()},define:{'import.meta.env.MODE':'"test"'},platform:'node',bundle:true,format:'esm',write:false})
const {sampleInputs,initial,score,config,interview,reportInputs,redFlags,prompts,alertDetail,alertQuestion,isSymptom}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const rows=[2,1,3,4,5].map(id=>({id,device_id:7,group_id:1,kind:'巡检告警',fault_type:'母排连接过热',
  day:'2026-12-01',time:'2026-12-10T10:0'+id+':00+08:00',value:26,unit:'°C',threshold:16,status:'已处理'}))
rows.push({...rows[0],id:6,device_id:8},{...rows[0],id:7,device_id:null})
assert.deepEqual(prompts(rows,7,0).items.map(a=>a.id),[5,4,3])
assert.deepEqual(prompts(rows,7,1).items.map(a=>a.id),[2,1,5])
assert.equal(prompts(rows,7,1).canRotate,true)
assert.deepEqual(prompts(rows,8,0).items.map(a=>a.id),[6])
assert.deepEqual(prompts(rows,9,0),{items:[],canRotate:false})
assert.equal(prompts(rows.slice(0,3),7,0).canRotate,false)
const alert={...rows[0],metric:'接点温差'},question=alertQuestion(alert,'变压器',false)
assert.match(question,/#2.*变压器.*2026-12-10 10:02.*母排连接过热.*原因/)
assert.equal(isSymptom(question),false)
assert.match(question,/怎么处理.*复测/)
assert.match(alertQuestion(alert,'变压器',true),/仅复盘历史/)
for(const [fields,expected] of [
  [alert,'母排连接过热 · 接点温差 26 °C，超出示例上限 16 °C'],
  [{...alert,fault_type:null},'接点温差 26 °C，超出示例上限 16 °C'],
  [{kind:'巡检告警',fault_type:'机械密封渗漏',metric:'油室含水率',unit:'%',value:4.8,threshold:2},'机械密封渗漏 · 油室含水率 4.8 %，超出示例上限 2 %'],
  [{kind:'耗损告警',value:72,threshold:70},'耗损率 72%，达到 70% 阈值'],
  [{kind:'周能耗预警',season:'冬季',value:145,threshold:170},'冬季周用电 145 kWh，低于下限 25 kWh'],
  [{kind:'周能耗预警',season:'夏季',value:255,threshold:230},'夏季周用电 255 kWh，超上限 25 kWh'],
  [{kind:'设备功耗',value:55,baseline:40},'用电量 55 kWh，超出基线 37.5%'],
  [{kind:'设备功耗',value:55,baseline:0},'用电量 55 kWh，高于零基线'],
  [{kind:'分组功耗',device_id:null,value:52.425,baseline:40.5915},'组均值 52.43 kWh，超出基线 29.2%']
]){
  const item={id:14,device_id:7,group_id:1,time:alert.time,day:alert.day,status:'待处理',...fields}
  assert.equal(alertDetail(item).join(''),expected)
  const sent=alertQuestion(item,'变压器',false)
  assert.ok(sent.includes(expected))
  assert.match(sent,/原因.*怎么处理/)
  assert.equal(isSymptom(sent),false)
}
for(const weights of Object.values(config.templates))assert.equal(weights.reduce((n,v)=>n+v,0),100)
const template='给排水 / 供配电'
for(const [name,expected] of [
  ['排污泵',template],['变压器',template],['高压进线柜',template],['消防泵','消防'],
  ['电梯','电梯'],['弱电智能化','弱电智能化'],['其他设备','通用（无在线监测）']
]){
  const previous=expected===template?'消防':template
  const payload={template:previous,values:sampleInputs.slice(),red:redFlags[1]}
  payload.values[2]=25000
  const state={types:[{id:7,name}],groups:[{id:21,type_id:7}],today:'2026-12-17',alerts:[],
    care:[{device_id:3,event:'健康评估',payload}]}
  const def=initial(state,{id:3,group_id:21,wear:12})
  assert.equal(def.template,expected,name)
  assert.equal(def.values[0],12)
  assert.equal(def.values[2],25000)
  const result=score(def.values,def.template,def.red)
  assert.deepEqual(result.weights,config.templates[expected])
  assert.equal(result.score,config.redCap)
  assert.equal(payload.template,previous)
  assert.equal(payload.values[0],26)
}
const base=score(sampleInputs,template,redFlags[0])
assert.equal(base.score,78.2)
assert.equal(base.grade,'关注')
assert.equal(score(sampleInputs,template,redFlags[1]).score,49)
const inputs=sampleInputs.slice()
inputs.splice(7,8,58,1.6,65,4,0,3200,0,0)
inputs[26]=0
assert.equal(score(inputs,template,redFlags[0]).grade,'健康')
for(const [i,v] of [[0,80],[1,50],[2,60000],[6,1],[16,60],[26,50]]){
  const x=sampleInputs.slice()
  x[i]=v
  assert.ok(score(x,template,redFlags[0]).score<base.score)
}
const discussion=['排污泵异响','间歇刮擦或撞击','流量下降']
assert.equal(interview('排污泵',discussion[0]).category,'给排水类')
assert.equal(interview('排污泵','启停瞬间哐当，电流和流量暂无记录').symptom,'运行异响')
assert.match(interview('排污泵','运行中间歇刮擦，流量下降').symptom,/流量下降/)
assert.equal(reportInputs(discussion.slice(0,1),discussion[1]),undefined)
assert.deepEqual(reportInputs(discussion.slice(0,2),discussion[2]),discussion)
assert.equal(reportInputs(discussion,'最近四周能耗怎样？'),undefined)
assert.deepEqual(reportInputs([...discussion,'最近四周能耗怎样？'],'更正，启停瞬间哐当',discussion),[...discussion,'更正，启停瞬间哐当'])
const direct=reportInputs([],'生成排污泵五步诊断报告')
assert.ok(direct)
assert.equal(reportInputs([...direct,'什么原因？'],'电流是多少？',direct),undefined)
assert.deepEqual(reportInputs(direct,'实际发生在启动时',direct),[...direct,'实际发生在启动时'])
const db={types:[],groups:[],devices:[],history:[],eventOffset:0,alerts:[],week_rules:[],weekly:[],repairs:[],inspections:[],power:[],wear:[]}
const post=(path,x)=>mutate(db,path,{operator:'测试',role:'管理员',...x},'2026-12-17T16:30:00+08:00')
post('types',{name:'排污泵'})
for(let i=1;i<=4;i++)post('devices',{type_id:1,code:'P'+i,name:'排污泵'+i,location:'泵房'})
const rules={device_id:1,device_ids:[1,2,2],winter_from:11,summer_from:5,winter_min:170,winter_max:230,summer_min:220,summer_max:280,transition_months:[4],transition_min:140,transition_max:160}
post('week_rules',rules)
assert.equal(db.week_rules.length,2)
assert.equal(rangeFor(db.week_rules[0],'2026-04-06').season,'过渡季')
assert.equal(rangeFor(db.week_rules[0],'2026-05-04').lower,220)
const weekly=value=>post('weekly',{device_id:1,day:'2026-12-17',value})
assert.equal(weekly(169).status,'偏低')
assert.equal(weekly(170).status,'正常')
assert.equal(weekly(230).status,'正常')
assert.equal(db.alerts.length,0)
assert.equal(weekly(230.01).status,'偏高')
assert.equal(db.alerts[0].review_status,'待复核')
assert.throws(()=>post('close',{id:1,note:'skip'}))
const review={id:1,rule_id:1,value:230.01,decision:'已忽略',note:'已核实'}
post('week_review',review)
assert.throws(()=>post('week_review',review))
assert.equal(db.alerts[0].status,'已处理')
weekly(200)
weekly(260)
post('week_review',{...review,id:2,value:260,decision:'已确认'})
post('repairs',{alert_id:2,note:'核对'})
post('review',{id:1,passed:true,note:'试运行通过'})
assert.equal(db.alerts[1].status,'已处理')
const submit=(event,payload)=>post('care',{device_id:1,event,payload,detail:event})
const device=()=>JSON.parse(query(db,'export',new URLSearchParams('table=devices'),'')).devices[0]
for(const state of ['备用','故障停用','停机','报废/封存','运行']){
 submit('运行状态',{state,reason:'核实',approval:'A1',approved:true})
 assert.equal(device().operating_state,state)
 if(state!=='运行')assert.throws(()=>submit('健康评估',{...base,memo:''}))
}
submit('健康评估',{...score(sampleInputs,template,redFlags[1]),memo:''})
assert.equal(db.care.filter(a=>a.event==='站内通知').length,2)
const v=sampleInputs.slice()
v[0]=95;v[1]=35;v[4]=10
submit('健康评估',{...score(v,template,redFlags[0]),memo:''})
assert.equal(device().operating_state,'维修中')
assert.equal(db.repairs.at(-1).due,'2026-12-24')
post('review',{id:2,note:'通过',passed:true})
assert.equal(device().health_grade,'预警')
assert.ok(query(db,'export',new URLSearchParams('fmt=csv'),'').includes('地库公共照明'))
console.log('Passed: five dimensions, red flags, diagnosis, weekly boundaries, reviews, all six states, actions, exports')
