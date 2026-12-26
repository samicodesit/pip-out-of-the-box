import test from 'node:test'
import assert from 'node:assert/strict'
import {request} from 'node:http'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {judgeServer} from './judge.mjs'

const origin='https://pip.example'
async function demo(t,limit=20){
 const dir=mkdtempSync(join(tmpdir(),'pip-test-'))
 let s,clock=6000000
 const calls=[]
 const engine={
  ready:async()=>true,
  start:async()=>{calls.push('start');return {steps:[],stage:'waiting',private:'do not send'}},
  turn:async(g,answer)=>{calls.push(answer);g.stage=answer==='yes'?'solved':'stuck';g.steps.push(answer)},
  postcard:async()=>Buffer.from('pdf'),
  game:async()=>Buffer.from('game'),
  view:({run,stage,reason})=>({run,stage,reason})
 }
 const close=()=>new Promise(r=>s.close(r))
 const start=async()=>{
  s=judgeServer({origin,path:join(dir,'test.db'),engine,limit,now:()=>clock,enabled:()=>!engine.stop,html:'page'})
  await new Promise(r=>s.listen(0,'127.0.0.1',r))
 }
 await start()
 t.after(async()=>{await close();rmSync(dir,{recursive:true})})
 const send=(path,cookie='',data,headers={})=>new Promise((resolve,reject)=>{
  const body=data?JSON.stringify(data):''
  const req=request({host:'127.0.0.1',port:s.address().port,path,method:data?'POST':'GET',
   headers:{host:'pip.example',origin,cookie,'content-type':'application/json','content-length':Buffer.byteLength(body),...headers}},res=>{
    let text=''
    res.on('data',b=>text+=b)
    res.on('end',()=>resolve({code:res.statusCode,text,headers:res.headers,read:()=>JSON.parse(text)}))
   })
  req.on('error',reject)
  req.end(body)
 })
 const guest=async()=>(await send('/')).headers['set-cookie'][0].split(';')[0]
 return {send,guest,engine,calls,advance:n=>clock+=n,restart:async()=>{await close();await start()}}
}
test('viewing writes nothing and a guest cannot specify a file, upload, or destination',async t=>{
 const {guest,send,calls}=await demo(t)
 const r=await send('/')
 assert.match(r.headers['set-cookie'][0],/^__Host-pip=[a-f0-9]{64}; Path=\/; Max-Age=3600; HttpOnly; SameSite=Lax; Secure$/)
 assert.equal(r.headers['cache-control'],'private, no-store')
 const c=await guest()
 assert.equal((await send('/session',c)).read(),null)
 assert.equal((await send('/start','',{})).code,403)
 assert.equal((await send('/start',c,{}, {origin:'https://other.example'})).code,403)
 assert.equal((await send('/start',c,{}, {'sec-fetch-site':'cross-site'})).code,403)
 assert.equal((await send('/start',c,{}, {'content-type':'text/plain'})).code,403)
 assert.equal((await send('/start',c,{}, {host:'other.example'})).code,403)
 for(const body of [{file:'foo'},{image:'photo'},{folder:'123'},{url:'url'},[],{image:'a'.repeat(300)}]){
  assert.equal((await send('/start',c,body)).code,400)
 }
 for(const p of ['/start?folder=x','/repair','/upload','/files','/turn?run=1'])assert.equal((await send(p,c,{})).code,404)
 assert.deepEqual(calls,[])
})
test('only the current guest can consent and download, even across a restart',async t=>{
 const {guest,send,calls,restart,advance}=await demo(t)
 const a=await guest(),b=await guest()
 const r=await send('/start',a,{})
 assert(!r.text.includes('do not send'))
 const decision={run:r.read().run,turn:0,approval:'yes'}
 assert.equal((await send('/turn',a,{...decision,approval:null})).code,400)
 assert.equal((await send('/turn',a,{...decision,file:'id'})).code,400)
 assert.equal((await send('/turn',b,decision)).code,409)
 await restart()
 assert.equal((await send('/card',b)).code,403)
 const fresh=await guest()
 assert.equal((await send('/session',a)).read().stage,'waiting')
 for(let i=0;i<2;i++){
  assert.equal((await send('/turn',a,decision)).read().stage,'solved')
  assert.equal((await send('/start',a,{})).read().stage,'solved')
 }
 assert.deepEqual(calls,['start','yes'])
 for(const path of ['/game','/card']){
  assert.equal((await send(path,a)).text,path==='/game'?'game':'pdf')
  assert.equal((await send(path,fresh)).code,404)
 }
 advance(3600001)
 assert.equal((await send('/card',a)).code,403)
})
test('a double click does one write and declining never restores',async t=>{
 const {guest,send,engine,calls}=await demo(t)
 const c=await guest()
 const {run}=(await send('/start',c,{})).read()
 const body={run,turn:0,approval:'no'}
 const gate=Promise.withResolvers(),entered=Promise.withResolvers()
 const turn=engine.turn
 engine.turn=async(...args)=>{entered.resolve();await gate.promise;await turn(...args)}
 const one=send('/turn',c,body)
 await entered.promise
 assert.equal((await send('/turn',c,body)).code,409)
 assert.equal((await send('/session',c)).read().stage,'waiting')
 gate.resolve()
 assert.equal((await one).read().stage,'stuck')
 assert.deepEqual(calls,['start','no'])
 assert.equal((await send('/game',c)).code,404)
})
test('limits survive restarts, disabled service and unavailable connector fail closed',async t=>{
 const {guest,send,calls,restart,advance,engine}=await demo(t,4)
 const begin=async()=> (await send('/start',await guest(),{})).code
 engine.stop=true
 assert.equal(await begin(),503)
 engine.stop=false
 engine.ready=async()=>false
 assert.equal(await begin(),503)
 engine.ready=async()=>true
 for(let i=0;i<3;i++)assert.equal(await begin(),200)
 assert.equal(await begin(),429)
 advance(60001)
 assert.equal(await begin(),200)
 await restart()
 assert.equal(await begin(),429)
 assert.equal(calls.length,4)
})
test('uncertain writes stop without disclosing upstream errors or retrying',async t=>{
 const {guest,send,engine,calls}=await demo(t)
 const c=await guest()
 const {run}=(await send('/start',c,{})).read()
 engine.game=async()=>{throw Error('private-detail')}
 for(let i=0;i<2;i++){
  const r=await send('/turn',c,{run,turn:0,approval:'yes'})
  assert.equal(r.read().stage,'error')
  assert(!r.text.includes('private-detail'))
 }
 assert.deepEqual(calls,['start','yes'])
 assert.equal((await send('/card',c)).code,404)
})
