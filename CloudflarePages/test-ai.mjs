import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {reserve,status,validRequest,publicAnswer,consult} from './ai.js'
import {deviceFacts} from './context.js'

// SQLite-backed D1 fixture. No network, credentials or production writes.
const sqlite=new DatabaseSync(':memory:')
const DB={
  prepare(sql){
    const stmt=()=>sqlite.prepare(sql)
    return {
      bind(...args){this.args=args;return this},
      run(){return {meta:stmt().run(...(this.args||[]))}},
      first(){return stmt().get(...(this.args||[]))},
      execute(){return sql.startsWith('SELECT')?{results:stmt().all(...this.args)}:this.run()}
    }
  },
  batch(stmts){return stmts.map(stmt=>stmt.execute())}
}
const env={DB,ASTRAFLOW_API_KEY:'test-double'}
const data={devices:[{id:1,group_id:1,wear:26,location:'excluded'}],groups:[{id:1,type_id:1}],types:[{id:1,name:'排污泵'}],
  power:[{id:1,device_id:1,group_id:1,day:'2026-12-07',value:13},{id:2,device_id:1,group_id:1,day:'2026-12-07',value:14}],
  inspections:[{id:1,group_id:1,device_id:null,result:'正常',time:'2026-12-07',note:'excluded',operator:'excluded'}],
  repairs:[],alerts:[],weekly:[],week_rules:[],care:[]}
assert.equal(deviceFacts(data,1,99),null)
const input={device_id:1,question:'排污泵日耗电量是多少？'}
assert.ok(validRequest(input))
for(const payload of [{question:' '},{history:[{}]},{history:Array(4).fill({q:'a',a:'b'})},{device_id:-1},{question:'a'.repeat(381)}])
  assert.ok(!validRequest({...input,...payload}))
const ticket=(ip='192.0.2.10',t='2026-12-17T23:59:59+08:00')=>reserve(env,ip,t)
const first=await Promise.all(Array.from({length:5},()=>ticket()))
assert.deepEqual(first.map(t=>t.reason).sort(),['','','','minute','minute'])
const many=await Promise.all(Array.from({length:80},(_,i)=>ticket('visitor-'+i)))
assert.equal(many.filter(t=>!t.reason).length,47)
assert.equal(many.filter(t=>t.reason==='daily').length,33)
assert.equal((await ticket(undefined,'2026-12-18T00:00:00+08:00')).quota.used,1)
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM ai_calls').get().n,1)
sqlite.exec('DELETE FROM ai_calls')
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
  assert.doesNotMatch(init.body,/excluded|test-double/)
  assert.match(init.body,/14 kWh/)
  assert.match(init.body,/样本不足/)
  return Response.json(reply('<think>excluded</think>日耗电量为 14 kWh。'))
}
async function run(e){
  const res=consult(new Request('https://example.org/api/ai/consult'),e,data,input,{})
  const body=await res.text()
  assert.doesNotMatch(body,/excluded|test-double|reasoning_content/)
  return body.trim().split('\n').map(line=>JSON.parse(line))
}
try{
  assert.equal((await run({DB})).at(-1).reason,'disabled')
  const events=await run(env)
  assert.deepEqual(events.map(e=>e.stage),['records','model','done'])
  assert.equal(events[2].answer,'日耗电量为 14 kWh。')
  assert.equal((await run({...env,AI_DAILY_LIMIT:'1'})).at(-1).reason,'daily')
  assert.equal(calls,1)
  globalThis.fetch=async()=>{throw new Error('excluded')}
  assert.equal((await run(env)).at(-1).reason,'provider')
  assert.equal((await status(env)).used,2)
}finally{
  globalThis.fetch=original
  sqlite.close()
}
console.log('PASS scoped records, quotas, reset, trace, filtered answer and fallback')
