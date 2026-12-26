import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import {start} from './agent.mjs'
import {scoutTurn} from './scout.mjs'
import {won} from './world.mjs'
import {temporary} from './controls.mjs'

const read=path=>file(new URL(path,import.meta.url))
const json=path=>JSON.parse(read(path))
const digest=data=>createHash('sha256').update(data).digest('hex')
const prefix='proof/one-line/'
function unpack(k) {
 const html=read(k==='first'?'../index.html':prefix+k+'.html')
 const audit=json(prefix+k+'.json')
 assert.equal(digest(html),audit.playable.sha256)
 assert.equal(digest(read(prefix+k+'.pdf')),audit.pdfSha256)
 assert.equal(audit.sameFolder,true)
 assert.equal(audit.oneFile,true)
 for(const [i,v] of audit.versions.entries()){
  assert.equal(v.version,i+1)
  assert.equal(v.sha256,digest(read(i%2?'../evidence/v2.jpg':'../fixtures/Unsharpened_Pencil.jpg')))
 }
 const g=JSON.parse(html.toString().split('window.PIP_RECORD=')[1].split(';;(function install(')[0])
 const input=Buffer.from(g.original.split(',')[1],'base64')
 assert.equal(digest(input),audit.drawingSha256)
 assert.equal(g.storage,'Box')
 assert.equal(g.version,audit.versions.length)
 assert.deepEqual(g.steps.map(s=>s.command),audit.trace.map(t=>t.command))
 return {input,g,audit}
}
const original=unpack('first'),changed=unpack('changed')
test('the only input difference is one connected mark inside the second gap',async()=>{
 const [a,b]=await Promise.all([original,changed].map(x=>sharp(x.input).removeAlpha().raw().toBuffer({resolveWithObject:true})))
 assert.deepEqual(a.info,b.info)
 assert.equal(a.info.width,720)
 assert.deepEqual(original.g.start,changed.g.start)
 assert.deepEqual(original.g.goal,changed.g.goal)
 const diff=new Set()
 for(let i=0;i<a.data.length;i++) if(a.data[i]!==b.data[i]){
  assert(a.data[i]>b.data[i])
  const p=Math.floor(i/a.info.channels)
  assert(p%720>=460&&p%720<=527&&Math.floor(p/720)>=235&&Math.floor(p/720)<=243)
  diff.add(p)
 }
 assert.equal(diff.size,494)
 const q=[diff.values().next().value]
 diff.delete(q[0])
 for(const p of q)for(const d of [1,-1,720,-720])if(diff.delete(p+d))q.push(p+d)
 assert.equal(diff.size,0)
})
async function fresh(bytes){
 return temporary(async api=>{
   const g=await start(bytes,api,{kit:true})
   while(['thinking','waiting'].includes(g.stage))await scoutTurn(g,api,{approval:g.stage==='waiting'?'yes':null})
   assert.equal(g.stage,'solved')
   assert(won(g.map,g.state))
   return g
 })
}
for(const [k,{input,g,audit}] of Object.entries({original,changed}))test(k+' run reproduces every command and frame from the Box file',async()=>{
 const rerun=await fresh(input)
 assert.deepEqual(rerun.steps.map(s=>s.command),g.steps.map(s=>s.command))
 assert.deepEqual(JSON.parse(JSON.stringify(rerun.frames)),g.frames)
 assert.equal(g.version,k==='original'?4:1)
 assert.equal(audit.extractions,k==='original'?2:0)
 assert.equal(audit.decisions,k==='original'?10:6)
 assert.equal(g.steps[0].scout.tested,k==='original'?98:21)
 assert.equal(rerun.steps[0].scout.tested,g.steps[0].scout.tested)
 assert.equal(g.steps.filter(s=>s.action==='jump'&&s.accepted).length,k==='original'?0:2)
})
test('independent high step retains its committed input and uses the eraser',async()=>{
 const dir='proof/first-look/'
 const manifest=read(dir+'manifest.json')
 assert.equal(digest(manifest),'42f8099898dcc92b82fd8e2bfe0727009bad81e32fc958e87fee8d1cd3989f0f')
 for(const [name,sha] of Object.entries(JSON.parse(manifest).sha256))assert.equal(digest(read(dir+name)),sha)
 const climb=await fresh(read(dir+'drawing.png'))
 assert.equal(climb.steps[0].scout.tested,23)
 assert.equal(climb.steps[0].command,'extract_object eraser')
 assert(climb.steps.some(s=>s.accepted&&s.command==='jump E1'))
 assert.equal(climb.rec.version,1)
})
