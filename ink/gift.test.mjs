import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {seal,keep} from './gift.mjs'
import {start} from './agent.mjs'
import {render,courses,temporary} from './controls.mjs'
import {scoutTurn} from './scout.mjs'

const template='<script>window.PIP_RECORD=null;</script>'
test('An escaped drawing contains a playable route, no storage IDs or executable user text',async()=>{
 await temporary(async api=>{
   const png=await render(courses.flat)
   const g=await start(png,api)
   g.original='data:image/png;base64,'+png.toString('base64')
   g.run='private-run'
   g.planner='Scout'
   assert.throws(()=>seal(template,g,'Local'))
   await scoutTurn(g,api)
   assert.equal(g.stage,'solved')
   g.reason='</script><img src=x>'
   const text=seal(template,g,'Local').toString()
   for(const secret of [g.run,g.rec.folder,g.rec.file,'<img'])assert(!text.includes(secret))
   const r=JSON.parse(text.slice(text.indexOf('=')+1,-10))
   assert.equal(r.reason,g.reason)
   assert.deepEqual(r.frames,g.frames)
   assert.equal(r.original,g.original)
   assert(!r.steps[0].proof)
   assert.throws(()=>seal(template+template,g,'Local'))
 })
})
test('Keep writes a single verified copy within its game folder',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'pip-play-'))
 t.after(()=>rmSync(dir,{recursive:true}))
 const folder=randomUUID(),rec={folder},data=Buffer.from('test')
 mkdirSync(join(dir,folder))
 assert.deepEqual(await keep(data,rec,null,dir),data)
 await assert.rejects(keep(data,rec,null,dir))
 await assert.rejects(keep(data,{folder:'..'},null,dir))
 await assert.rejects(keep(data,rec,'https://example.invalid',dir))
})
import {snapshot,mismatch} from './snapshot.mjs'
test('The ruler projects the intended landing even when the longest failed preview comes first',async()=>{
 const step={bridge:{command:'place_object L2',gap:184},previews:[
   {command:'place_object L3',length:118,gap:340,status:'blocked'},
   {command:'place_object L2',length:118,gap:184,status:'blocked'}]}
 const p=mismatch(step)
 assert.equal(p.gap-p.length,66)
 assert.equal(mismatch({...step,bridge:null}),undefined)
 assert.equal(mismatch({...step,previews:step.previews.slice(0,1)}),undefined)
 await temporary(async api=>{
   const g=await start(await render(courses.canyon),api)
   while(g.stage==='thinking') await scoutTurn(g,api)
   const {steps}=snapshot(g)
   const fail=mismatch(steps.find(k=>k.action==='list_versions'))
   assert.equal(fail.gap-fail.length,58)
   assert.equal(fail.command,steps.at(-1).bridge.command)
 })
})
