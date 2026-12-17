// Convert only the repository's synthetic fixture to a browser-readable seed.
import {readFile,writeFile} from 'node:fs/promises'
const sql=await readFile('bootstrap.sql','utf8')
const data={care:[],history:[],eventOffset:0}
for(const line of sql.split(/\r?\n/)){
  const row=line.match(/^INSERT INTO records\(collection,chunk,payload\) VALUES \('([a-z_]+)',(\d+),'(.*)'\);$/)
  if(!row)continue
  const [,table,chunk,payload]=row
  data[table] ||= []
  if(data[table].length!==64*Number(chunk))throw Error('Unexpected fixture chunk')
  data[table].push(...JSON.parse(payload.replaceAll("''","'")))
}
if(!data.devices?.length||!data.history.length||!data.week_rules?.length)throw Error("Missing demo data")
await writeFile('site/demo.json',JSON.stringify(data))
