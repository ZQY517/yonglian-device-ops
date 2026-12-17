import assert from 'node:assert/strict'
import {consult,complete,linkedResult,publicAnswer,status,validRequest} from './ai.js'
import {deviceFacts,queryPlan} from './context.js'

// All provider responses and business records in this test are synthetic.
const env={ASTRAFLOW_API_KEY:'test-double'}
const data={devices:[{id:1,group_id:1,wear:26,location:'excluded'}],groups:[{id:1,type_id:1}],types:[{id:1,name:'排污泵'}],
  power:[{id:1,device_id:1,group_id:1,day:'2026-12-07',value:13},{id:2,device_id:1,group_id:1,day:'2026-12-07',value:14}],
  inspections:[{id:1,group_id:1,device_id:null,result:'正常',time:'2026-12-07',note:'excluded',operator:'excluded'}],
  repairs:[{id:2,device_id:2,group_id:1,time:'2026-12-07',status:'待检修'},{id:3,device_id:1,group_id:1,time:'2026-12-08',status:'已完成'}],
  alerts:[],weekly:[],week_rules:[],care:[],wear:[]}
const input={device_id:1,question:'排污泵日耗电量是多少？'}
assert.equal(deviceFacts(data,1,99),null)
assert.ok(validRequest(input))
for(const x of [{question:' '},{history:[{}]},{device_id:-1},{mode:'other'}])
  assert.ok(!validRequest({...input,...x}))
assert.deepEqual(Object.keys(status(env)).sort(),['enabled','model'])
const facts=q=>deviceFacts(data,1,null,queryPlan({question:q}))
assert.equal(facts('未结维修工单').rows.length,0)
assert.equal(facts('工单').rows.length,1)
assert.equal(facts('2026-12-06日耗电量').rows.length,0)
assert.equal(facts('2026-12-07日耗电量').rows.length,1)
assert.equal(facts('巡检').rows[0].label,'巡检')
assert.deepEqual(queryPlan(input,{sources:['history']}).sources,['power'])
const sourced=linkedResult({answer:'[2][2][99]'},{rows:[{detail:'wrong'},{detail:'right'}]})
assert.equal(sourced.answer,'[1][1]')
assert.deepEqual(sourced.facts.rows,[{detail:'right'}])
const reply=content=>({choices:[{message:{content,reasoning_content:'excluded'}}]})
assert.equal(publicAnswer(reply('<think>excluded</think>安全答复')),'安全答复')
assert.equal(publicAnswer(reply('<think>unfinished')),'')
const original=globalThis.fetch
let calls=0
globalThis.fetch=async(url,init)=>{
  calls++
  new Request(url,init)
  assert.equal(init.redirect,'manual')
  assert.equal(url,'https://api.modelverse.cn/v1/chat/completions')
  assert.doesNotMatch(init.body,/excluded|test-double|max_tokens/)
  const req=JSON.parse(init.body)
  if(req.tools){
    assert.equal(req.tools[0].function.name,'query_device_records')
    return Response.json({choices:[{message:{tool_calls:[{function:{name:'query_device_records',arguments:'{"sources":["power"],"device_id":2}'}}]}}]})
  }
  assert.match(init.body,new RegExp(data.power.at(-1).value+' kWh'))
  assert.match(init.body,/样本不足/)
  assert.doesNotMatch(init.body,/WX-3/)
  return Response.json(reply('<think>excluded</think>能耗 [1]。'))
}
async function run(e,mode='deep'){
  const res=consult(new Request('https://example.org/api/ai/consult'),e,data,{...input,mode},{},async collections=>{
    assert.ok(collections.includes('power'))
    assert.ok(!collections.includes('repairs'))
    return data
  })
  const body=await res.text()
  assert.doesNotMatch(body,/excluded|test-double|reasoning_content|quota/)
  return body.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))
}
try{
  assert.equal((await run({})).at(-1).reason,'disabled')
  const events=await run(env)
  assert.deepEqual(events.map(e=>e.stage),['plan','query','records','model','done'])
  assert.equal(events.at(-1).answer,'能耗 [1]。')
  assert.equal(events.at(-1).facts.method,'model')
  assert.match(events.at(-1).facts.rows[0].detail,/14 kWh/)
  data.power.push({...data.power.at(-1),value:42,id:3})
  assert.match((await run(env)).at(-1).facts.rows[0].detail,/42 kWh/)
  assert.match(events.at(-1).facts.rows[0].detail,/14 kWh/)
  for(let n=0;n<55;n++)assert.ok((await run(env,'quick')).at(-1).answer)
  assert.equal(calls,59)
  for(const [choice,expected] of [[{finish_reason:'length',message:{content:'excluded'}},'truncated'],[{message:{content:''}},'empty']]){
    globalThis.fetch=async()=>Response.json({choices:[choice]})
    assert.equal((await run(env,'quick')).at(-1).reason,expected)
  }
  globalThis.fetch=async()=>{throw new Error('excluded')}
  assert.equal((await complete('test',facts('日耗电'),input)).reason,'provider')
}finally{globalThis.fetch=original}
console.log('PASS live reads, dynamic queries, verified citations, quick retry, 55 consecutive requests without rate limits')
