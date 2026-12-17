import assert from 'node:assert/strict'
import {parseReport,consult,complete,linkedResult,publicAnswer,status,validRequest} from './ai.js'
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
assert.equal(status(env).model,'qwen3.7-flash')
const facts=q=>deviceFacts(data,1,null,queryPlan({question:q}))
assert.equal(facts('未结维修工单').rows.length,0)
assert.equal(facts('工单').rows.length,1)
assert.equal(facts('2026-12-06日耗电量').rows.length,0)
assert.equal(facts('2026-12-07日耗电量').rows.length,1)
assert.equal(facts('巡检').rows[0].label,'巡检')
const partial=facts('2026-12-07的日耗电和未结维修工单')
assert.deepEqual(partial.rows.map(r=>r.label),['日耗电量'])
assert.deepEqual(partial.counts,[])
assert.match(partial.rows[0].detail,/14 kWh$/)
assert.doesNotMatch(partial.rows[0].detail,/样本不足|演示/)
const assessment={id:1,device_id:1,time:'2026-12-07',event:'健康评估',
  payload:{score:82,grade:'关注',values:[null,null,320,null,null,null,null,'',0]}}
const health=deviceFacts({...data,care:[assessment]},1,null,queryPlan({question:'健康评估'})).rows[0].detail
assert.match(health,/82 分 · 关注 · 累计 320 h · 振动 0 mm\/s$/)
assert.doesNotMatch(health,/轴承温度|额定电流|undefined|null/)
// A corrected reading keeps the original trigger, even if the week started days earlier.
const low={id:91,device_id:1,group_id:1,kind:'周能耗预警',day:'2025-11-03',time:'2025-11-06T08:21:13+08:00',
  status:'待处理',value:155,baseline:200,threshold:170,lower:170,upper:230,season:'冬季'}
const reading={device_id:1,day:low.day,season:low.season,lower:170,upper:230,status:'偏低'}
const corrected={...data,alerts:[low],weekly:[
  {...reading,id:61,time:low.time,value:96},
  {...reading,id:62,time:low.time,value:90,device_id:2},
  {...reading,id:63,time:'2025-11-06T09:14:45+08:00',value:155},
  {...reading,id:64,time:'2025-11-06T10:25:06+08:00',value:155}]}
const findAlert=(q,id=null)=>deviceFacts(corrected,1,id,queryPlan({question:q})).rows
const evidence=findAlert('2025-11-06 触发的周能耗预警和告警',91)
assert.match(evidence[0].detail,/统计周起始日 2025-11-03.*首次触发时间 2025-11-06 08:21:13，首次触发读数 96 kWh（周报 #61）/)
assert.match(evidence[0].detail,/首次修正时间 2025-11-06 09:14:45，修正后读数 155 kWh（周报 #63）.*告警中心当前显示值 155 kWh.*冬季基准范围 170–230 kWh.*待复核/)
assert.match(evidence[1].detail,/最新记录时间 2025-11-06 10:25:06.*155 kWh/)
assert.equal(findAlert('2025-11-06 的告警').length,1)
assert.equal(findAlert('2025-11-03 的告警').length,0)
assert.equal(findAlert('统计周 2025-11-03 的告警').length,1)
assert.equal(findAlert('2025-11-05 09:15 的告警',91)[0].detail,evidence[0].detail)
corrected.weekly.push({...reading,id:65,time:low.time,value:88})
assert.doesNotMatch(findAlert('告警',91)[0].detail,/首次触发读数/)
assert.deepEqual(queryPlan(input,{sources:['history']}).sources,['power'])
const sourced=linkedResult({answer:'[2][2][99]'},{rows:[{detail:'wrong'},{detail:'right'}]})
assert.equal(sourced.answer,'[1][1]')
assert.deepEqual(sourced.facts.rows,[{detail:'right'}])
const reply=content=>({choices:[{message:{content,reasoning_content:'excluded'}}]})
assert.equal(publicAnswer(reply('<think>excluded</think>安全答复')),'安全答复')
assert.equal(publicAnswer(reply('<think>unfinished')),'')
const pump={
  finding:'示例判断 [2]', causes:[
    {name:'候选甲',confidence:.15,features:'鉴别甲',action:'处置甲'},
    {name:'候选乙',confidence:.68,features:'鉴别乙 [1]',action:'处置乙'}],
  safe:'禁止空载点动。断电挂牌上锁并验电，有限空间经审批、通风、检测氧气、硫化氢、甲烷，监护。',
  checks:{fourth:'附件',second:'核对',third:'吊泵',first:'回看'},close:'试运行后复核工单，回写健康档案'
}
const parsed=parseReport(JSON.stringify(pump),'排污泵')
assert.deepEqual(parsed.report.checks,['回看','核对','吊泵','附件'])
assert.throws(()=>parseReport(JSON.stringify({...pump,checks:{...pump.checks,third:''}}),'排污泵'))
assert.equal(parsed.report.causes[0].name,'候选乙')
assert.equal(parsed.report.causes[0].action,'处置乙')
const bound=linkedResult(parsed,{rows:[{detail:'a'},{detail:'b'}]})
assert.equal(bound.answer,'示例判断 [1]')
assert.equal(bound.report.causes[0].features,'鉴别乙 [2]')
assert.equal(bound.facts.rows[0].detail,'b')
for(const patch of [{safe:'停机'},{checks:[]},{close:'完成'},{causes:[]}])
  assert.throws(()=>parseReport(JSON.stringify({...pump,...patch}),'排污泵'))
const original=globalThis.fetch
let calls=0
globalThis.fetch=async(url,init)=>{
  calls++
  new Request(url,init)
  assert.equal(init.redirect,'manual')
  assert.equal(url,'https://api.modelverse.cn/v1/chat/completions')
  assert.doesNotMatch(init.body,/excluded|test-double|max_tokens/)
  const req=JSON.parse(init.body)
  assert.equal(req.model,status(env).model)
  assert.equal(req.thinking.type,'disabled')
  if(req.tools){
    assert.equal(req.tools[0].function.name,'query_device_records')
    return Response.json({choices:[{message:{tool_calls:[{function:{name:'query_device_records',arguments:'{"sources":["power"],"device_id":2}'}}]}}]})
  }
  assert.equal(req.response_format,undefined)
  assert.doesNotMatch(req.messages[0].content,/严格分四行|【结论】|【待核实】/)
  assert.match(init.body,new RegExp(data.power.at(-1).value+' kWh'))
  const context=JSON.parse(req.messages[1].content)
  assert.ok(context.设备记录.length)
  assert.ok(!('未查到' in context))
  assert.doesNotMatch(req.messages[1].content,/样本不足|演示/)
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
  const paragraphs='最近一次读数为 42 kWh [1]。\n\n要继续查看这台设备的周用电量吗？'
  globalThis.fetch=async()=>Response.json(reply(paragraphs))
  const natural=(await run(env,'quick')).at(-1)
  assert.equal(natural.answer,paragraphs)
  assert.equal(natural.facts.rows.length,1)
  assert.equal(natural.report,undefined)
  const follow=['同类基线是多少？','用电量与上周相差多少？','哪些日期触发了告警？']
  globalThis.fetch=async(url,init)=>{
    assert.match(JSON.parse(init.body).messages[0].content,/<next>/)
    return Response.json(reply(paragraphs+'\n<next>'+follow.join('|')+'</next>'))
  }
  const suggested=(await run(env,'quick')).at(-1)
  assert.equal(suggested.answer,paragraphs)
  assert.deepEqual(suggested.suggestions,follow)
  assert.equal(suggested.facts.rows.length,1)
  globalThis.fetch=async()=>Response.json(reply('正常[1]。\n<next>错误引用[2]？|用电量变化如何？|<bad></next>'))
  const sanitized=(await run(env,'quick')).at(-1)
  assert.equal(sanitized.answer,'正常[1]。')
  assert.deepEqual(sanitized.suggestions,['用电量变化如何？'])
  assert.equal(sanitized.facts.rows.length,1)
  globalThis.fetch=async()=>Response.json(reply('正常[1]。\n<next>后续问题未完成'))
  assert.equal((await run(env,'quick')).at(-1).answer,'正常[1]。')
  let attempts=0
  const extra='本次查询结果中未包含耗损率、健康分和维修工单数据，无法给出这三项。'
  globalThis.fetch=async(url,init)=>{
    const ctx=JSON.parse(JSON.parse(init.body).messages[1].content)
    assert.deepEqual(ctx.记录分类,['日耗电量'])
    return Response.json(reply(++attempts===1?'42 kWh [1]。'+extra:'42 kWh [1]。'))
  }
  const mixed=(await run(env,'quick')).at(-1)
  assert.equal(attempts,2)
  assert.equal(mixed.answer,'42 kWh [1]。')
  assert.equal(mixed.facts.rows.length,1)
  globalThis.fetch=async(url,init)=>{
    const ctx=JSON.parse(JSON.parse(init.body).messages[1].content)
    assert.doesNotMatch(ctx.本轮提问,/工单|同组/)
    assert.match(ctx.本轮提问,/本机2026-12-07/)
    return Response.json(reply('日耗电量 14 kWh [1]。'))
  }
  const summary=await complete('test-double',partial,{...input,question:'汇总当日用电和工单'})
  assert.equal(summary.answer,'日耗电量 14 kWh [1]。')
  for(const text of ['暂无相关记录。','维修工单不在本次可答范围内。','耗损率、健康分、维修工单在本轮记录范围内没有对应条目可汇总。']){
    globalThis.fetch=async()=>Response.json(reply(text))
    assert.equal((await run(env,'quick')).at(-1).reason,'recordsOnly')
  }
  const warning='没有气体检测记录，严禁下坑。'
  globalThis.fetch=async()=>Response.json(reply(warning))
  assert.equal((await run(env,'quick')).at(-1).answer,warning)
  const deviation='当周用电超出冬季基准范围 [1]。'
  globalThis.fetch=async()=>Response.json(reply(deviation))
  assert.equal((await run(env,'quick')).at(-1).answer,deviation)
  for(const [choice,expected] of [[{finish_reason:'length',message:{content:'excluded'}},'truncated'],[{message:{content:''}},'empty']]){
    globalThis.fetch=async()=>Response.json({choices:[choice]})
    assert.equal((await run(env,'quick')).at(-1).reason,expected)
  }
  globalThis.fetch=async(url,init)=>{
    const body=JSON.parse(init.body)
    assert.equal(body.model,status(env).model)
    assert.equal(body.thinking.type,'disabled')
    assert.equal(body.response_format.type,'json_object')
    assert.equal(body.stream,true)
    assert.deepEqual(JSON.parse(body.messages[1].content).现场描述,['排污泵异响','哐当','暂无记录'])
    return Response.json(reply(JSON.stringify(pump)))
  }
  const reportInput={...input,observations:['排污泵异响','哐当','暂无记录'],mode:'quick'}
  const generated=await complete('test-double',facts('巡检'),reportInput)
  assert.equal(generated.report.causes[0].confidence,.68)
  const event=(delta,finish_reason=null)=>'data: '+JSON.stringify({choices:[{delta,finish_reason}]})+'\r\n\r\n'
  const body=JSON.stringify(pump)
  const chunks=event({reasoning_content:'excluded'})+event({content:body.slice(0,18)})+event({content:body.slice(18)})
  const streamed=raw=>async()=>{
    const bytes=new TextEncoder().encode(raw)
    return new Response(new ReadableStream({start(c){
      for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7))
      c.close()
    }}),{headers:{'content-type':'text/event-stream; charset=utf-8'}})
  }
  globalThis.fetch=streamed(chunks+event({},'stop')+'data: [DONE]\n\n')
  assert.deepEqual(await complete('test-double',facts('巡检'),reportInput),generated)
  globalThis.fetch=streamed(chunks)
  assert.deepEqual(await complete('test-double',facts('巡检'),reportInput),{reason:'interrupted'})
  globalThis.fetch=streamed(chunks+event({},'length'))
  assert.deepEqual(await complete('test-double',facts('巡检'),reportInput),{reason:'truncated'})
  globalThis.fetch=async()=>Response.json(reply('not a report'))
  assert.deepEqual(await complete('test-double',facts('巡检'),reportInput),{reason:'report',issue:'json'})
  for(const [issue,patch] of [
    ['dryRun',{causes:[pump.causes[0],{...pump.causes[1],action:'更换后空载点动'}]}],
    ['safety',{safe:'停机'}],['confined',{safe:pump.safe.replace('硫化氢','')}],['closure',{close:'完成'}],
    ['steps',{checks:['查参数','查配件']}],['confidence',{causes:[pump.causes[0],{...pump.causes[1],confidence:1.1}]}]
  ]){
    globalThis.fetch=async()=>Response.json(reply(JSON.stringify({...pump,...patch})))
    assert.deepEqual(await complete('test-double',facts('巡检'),reportInput),{reason:'report',issue})
  }
  const revised=parseReport(JSON.stringify({...pump,safe:pump.safe.replace('硫化氢、甲烷','H₂S、CH₄'),
    causes:[{...pump.causes[0],confidence:null},{...pump.causes[1],confidence:'0.73'}]}),'排污泵')
  assert.deepEqual(revised.report.causes.map(c=>c.confidence),[.73,null])
  globalThis.fetch=async()=>{throw new Error('excluded')}
  assert.equal((await complete('test',facts('日耗电'),input)).reason,'provider')
}finally{globalThis.fetch=original}
console.log('PASS live reads, dynamic queries, verified citations, quick retry, 55 consecutive requests without rate limits')
