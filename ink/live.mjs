// One fixed, server-owned challenge. This process is the only service that
// may be exposed. The private sketch editor and Box gateway stay private.
import {readFileSync as file,mkdirSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {judgeServer} from './judge.mjs'
import {boxReady} from './availability.mjs'
import {start} from './agent.mjs'
import {snapshot} from './snapshot.mjs'
import {scoutTurn,SCOUT_MODEL} from './scout.mjs'
import {makeReceipt} from './receipt.mjs'
import {keep,seal} from './gift.mjs'
import {storage} from '../canyon/storage.mjs'

const asset=name=>file(new URL('./dist/'+name,import.meta.url))
const page=asset('index.html').toString('utf8')
const html=page.replace('<head>','<head><script>window.PIP_JUDGE=true</script>')
if(html===page||!html.includes('practiceLink'))throw Error('Build the live client first.')
const sample=asset('twin.png')
const template=asset('Play Pip.html').toString('utf8')
const origin=process.env.PIP_ORIGIN
const rehearsal=process.env.PIP_LOCAL_TEST==='1'
const loopback=origin===(rehearsal?'http://127.0.0.1:17875':'http://127.0.0.1:17873')
if(!loopback&&!/^https:\/\/pip--[a-z0-9-]+\.sprites\.app$/.test(origin))throw Error('Expected the dedicated pip service URL.')
if(rehearsal&&!loopback)throw Error('Local test requires loopback.')
const home=resolve(rehearsal?'.state/judge-local':loopback?'.state/judge-check':'.state/judge')
mkdirSync(home,{recursive:true,mode:0o700})
const files=join(home,'files')
let base
if(!rehearsal){
 if(process.env.BOX_SPIKE_ACCOUNT!=='dedicated-test')throw Error('Dedicated test account required.')
 try{
  base=JSON.parse(execFileSync('sprite-env',['connectors','find','box'],{encoding:'utf8',timeout:8000,stdio:['ignore','pipe','pipe']})).connector.gateway_base_url.replace(/\/$/,'')
 }catch{throw Error('Box connector unavailable.')}
 if(!/^http:\/\/sprite\.internal\/v1\/gateway\/box\/[\w-]+$/.test(base))throw Error('Missing internal gateway.')
}
const api=storage({base,dir:files})
const engine={
 model:SCOUT_MODEL,
 ready:base?boxReady(base):async()=>true,
 async start(){
  const g=await start(sample,api,{kit:true})
  if(g.stage!=='thinking')throw Error('Invalid sample.')
  g.planner=SCOUT_MODEL
  g.original='data:image/png;base64,'+sample.toString('base64')
  return g
 },
 turn:(g,approval)=>scoutTurn(g,api,{approval}),
 async postcard(g){
  const pdf=await makeReceipt(g,'Box')
  await api.finish(g.rec,pdf)
  return pdf
 },
 game:g=>keep(seal(template,g,'Box'),g.rec,base,files),
 view(g){
  const data=snapshot(g)
  data.run=g.run
  data.playable=!!g.playable
  data.history=[g.rec.sha1,g.rec.cutSha1,g.rec.sha1,g.rec.cutSha1].slice(0,g.rec.version).map(s=>s.slice(0,10))
  return data
 }
}
const server=judgeServer({engine,origin,html,path:join(home,'sketch.db'),
 limit:loopback&&!rehearsal?3:20,
 enabled:()=>!existsSync(join(home,'STOP')) && (rehearsal||Date.now()<Date.parse('2027-01-08T08:00:00Z'))})
const port=loopback?(rehearsal?17875:17874):17872
server.listen(port,loopback?'127.0.0.1':'0.0.0.0',()=>console.log(rehearsal?'Pip rehearsal, local files only':'Pip live service ready'))
