// Paired, first-attempt evaluation with no file writes during exploration.
// Run "freeze" before copying or opening the independently committed inputs.
// "score" refuses source changes and refuses to overwrite a recorded result.
import {readFileSync as file,writeFileSync as write,existsSync,mkdirSync,copyFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const here=fileURLToPath(new URL('../',import.meta.url))
const base=resolve(here,process.env.CLASSIC_ROOT||'../Pip')
const studio=here
const home=join(here,'ink/proof/studio')
const set=resolve(here,'../seventh-ink')
const sha=b=>createHash('sha256').update(b).digest('hex')
const digest=f=>sha(file(f))
const json=(f,value)=>write(f,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const id='32607b7d87a4df389914052a0278d6db6b83c17f29d63f3f52f18f27d9880efa'
const common=['src/vision.ts','src/physics.ts','ink/world.mjs','ink/agent.mjs','ink/scout.mjs','ink/model.mjs',
 'ink/snapshot.mjs','ink/scout-weights.mjs','ink/scout-training.mjs','evidence/geometry.json','package-lock.json']
function freeze(){
 const files=(dir,more=[])=>Object.fromEntries([...common,...more].map(f=>[f,digest(join(dir,f))]))
 return {manifestSha256:id,expected:16,protocol:'Original release, then full kit on untouched ink. Yes when asked to restore, simulated storage only. One optional fresh game on accepted ink only when kit stops. No retries. Invalid input and errors count as failures.',
  node:process.version,sharp:sharp.versions.sharp,classic:files(base),studio:files(studio,['ink/repair.mjs','ink/kit.mjs','ink/field-test.mjs'])}
}
const frozen=join(home,'freeze.json')
if(process.argv[2]==='freeze'){
 mkdirSync(home,{recursive:true})
 json(frozen,freeze())
 console.log('Frozen',digest(frozen))
 process.exit()
}
assert.equal(process.argv[2],'score')
assert.deepEqual(freeze(),JSON.parse(file(frozen)))
assert.equal(id,digest(join(set,'manifest.json')))
const manifest=JSON.parse(file(join(set,'manifest.json')))
assert.equal(manifest.source,'draw.mjs')
assert.equal(digest(join(set,manifest.source)),manifest.sourceSha256)
assert.equal(manifest.drawings.length,16)
assert.equal(new Set(manifest.drawings.map(d=>d.sha256)).size,16)
const out=join(home,'runs')
assert(!existsSync(out),'First results already reserved')
for(const [i,d] of manifest.drawings.entries()){
 assert.equal(d.file,String(i+1).padStart(2,'0')+'.png')
 assert.equal(d.sha256,digest(join(set,d.file)))
}
const load=async dir=>{
 const get=n=>import(pathToFileURL(join(dir,'ink',n+'.mjs')))
 const {start}=await get('agent'),{scoutTurn}=await get('scout')
 const {won}=await get('world'),{snapshot}=await get('snapshot')
 return {start,scoutTurn,won,snapshot}
}
const classic=await load(base),current=await load(studio)
const {suggestRepair,applyLine}=await import('./repair.mjs')
const api={
 create(){return {version:1}},
 extract(r){assert([1,3].includes(r.version));r.version++},
 restore(r){assert.equal(r.version,2);r.version++},
 inspect(r){return {available:r.version===2,restored:r.version===3}}
}
async function test(engine,bytes,kit){
 const then=performance.now()
 try{
  const g=await engine.start(bytes,api,{kit})
  while(['thinking','waiting'].includes(g.stage)){
   assert(g.steps.length<40)
   await engine.scoutTurn(g,api,{approval:g.stage==='waiting'?'yes':null})
  }
  if(g.stage==='solved')assert(engine.won(g.map,g.state))
  const shot=engine.snapshot(g)
  shot.ms=Math.round(performance.now()-then)
  return {g,shot}
 }catch(e){return {shot:{stage:'error',steps:[],reason:e.message}}}
}
function describe(s){
 if(!s)return null
 return {stage:s.stage,version:s.version,ms:s.ms,reason:s.reason,
  restore:s.steps.some(a=>a.command==='human'&&a.accepted),
  actions:s.steps.map(a=>a.command),physicsTests:s.steps.reduce((n,a)=>n+(a.scout?.tested||0),0)}
}
mkdirSync(out)
const inputs=join(home,'inputs')
mkdirSync(inputs)
for(const name of ['draw.mjs','commitment.json','manifest.json',...manifest.drawings.map(d=>d.file)])copyFileSync(join(set,name),join(inputs,name))
const rows=[]
for(const drawing of manifest.drawings){
 const bytes=file(join(inputs,drawing.file))
 const original=(await test(classic,bytes,false)).shot
 const {g,shot:kit}=await test(current,bytes,true)
 let amended=null,proposal=null,issue=null
 if(g?.stage==='stuck'){
  try{
   const {data,info}=await sharp(bytes).rotate().flatten({background:'white'}).resize({width:720}).removeAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true})
   const raw={data,h:info.height}
   proposal=await suggestRepair(g,raw)
   if(proposal){
    const changed=await sharp(applyLine(raw,proposal),{raw:{width:720,height:raw.h,channels:3}}).png().toBuffer()
    amended=(await test(current,changed,true)).shot
    amended.edit=proposal
    amended.image=kit.image
    assert.deepEqual(amended.start,kit.start)
    assert.deepEqual(amended.goal,kit.goal)
   }
  }catch(e){issue=e.message;if(amended)amended.stage='error'}
 }
 const id=drawing.file.slice(0,2)
 const row={...drawing,original:describe(original),kit:describe(kit),proposal,amended:describe(amended),issue}
 write(join(out,id+'.json'),JSON.stringify({id,original,kit,amended}),{flag:'wx'})
 rows.push(row)
 console.log(id,original.stage,kit.stage,kit.steps.map(s=>s.command).join(', '),proposal?.length||'',amended?.stage||'',issue||'')
}
const total=key=>rows.filter(r=>r[key]?.stage==='solved').length
const counts={classic:total('original'),kit:total('kit'),proposed:rows.filter(r=>r.proposal).length,amended:total('amended')}
json(join(home,'results.json'),{freeze:digest(frozen),counts,rows})
console.log(counts)
