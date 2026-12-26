import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {W} from '../src/vision.ts'
import {start} from './agent.mjs'
import {scoutTurn} from './scout.mjs'
import {won} from './world.mjs'
import {applyLine,suggestRepair} from './repair.mjs'

// Directly draw black test ink, independent of the proposed line renderer.
function drawing(...platforms) {
  const h=400,data=Buffer.alloc(W*h*3,255)
  for(const [x,y,end] of platforms) for(let j=y;j<y+8;j++)
    data.fill(20,3*(W*j+x),3*(W*j+end))
  return {data,h}
}

// Encode the pixels as a new PNG and replay it through the ordinary entry
// point. Neither the old map nor any state from the shadow run is reused.
async function play({data,h},{kit=false,approval='yes'}={}) {
  const bytes=await sharp(data,{raw:{width:W,height:h,channels:3}}).png().toBuffer()
  const api={
    create:()=>({version:1}),
    extract(rec) { assert(rec.version%2); rec.version++ },
    inspect:rec=>({available:rec.version===2,restored:rec.version===3}),
    restore(rec) { assert.equal(approval,'yes'); assert.equal(rec.version,2); rec.version++ }
  }
  const g=await start(bytes,api,{kit})
  while(g.stage==='thinking'||g.stage==='waiting')
    await scoutTurn(g,api,{approval:g.stage==='waiting'?approval:null})
  return g
}

test('one opaque red line with round caps, copied even for Buffer input',()=>{
  const image=drawing([20,154,200])
  const before=Buffer.from(image.data)
  const out=applyLine(image,{line:[250,120,278,120],width:8})
  assert.deepEqual(image.data,before)
  const rgb=(x,y)=>[...out.subarray((W*y+x)*3,(W*y+x+1)*3)]
  assert.deepEqual(rgb(250,116),[211,43,56])
  assert.deepEqual(rgb(246,119),[211,43,56])
  assert.deepEqual(rgb(281,120),[211,43,56])
  assert.deepEqual(rgb(246,116),[255,255,255])
  assert.deepEqual(rgb(281,123),[255,255,255])
  assert.deepEqual(rgb(100,155),[20,20,20])
})

for(const [name,image,opts,restore] of [
  ['kit and short ledge across a 370 px gap',drawing([24,292,175],[545,292,696]),{kit:true},false],
  ['a bridge depending on permission',drawing([24,292,175],[545,292,696]),{},true],
  ['a high climb beyond the eraser',drawing([24,306,300],[420,138,696]),{kit:true},false],
  ['a long rising gap',drawing([24,292,150],[570,184,696]),{kit:true},false],
  ['a later gap',drawing([24,260,116],[188,260,284],[564,260,696]),{},false],
  ['a declined restore',drawing([24,240,268],[452,240,696]),{approval:'no'},false]
]) test(name+' replays from a new PNG',async()=>{
  const g=await play(image,opts)
  assert.equal(g.stage,'stuck')
  if(opts.approval==='no') assert(g.declined)
  const original=Buffer.from(image.data),snapshot=structuredClone(g)
  const edit=await suggestRepair(g,image)
  assert.deepEqual(g,snapshot)
  assert.deepEqual(image.data,original)
  assert(edit)
  assert.equal(edit.width,8)
  assert(edit.length>0&&edit.length<=128)
  assert(edit.attempts>=1&&edit.attempts<=6)
  assert.equal(edit.requiresRestore,restore)
  const repaired=await play({data:applyLine(image,edit),h:image.h},opts)
  assert.deepEqual(repaired.map.start,g.map.start)
  assert.deepEqual(repaired.map.goal,g.map.goal)
  assert.equal(repaired.map.surfaces.length,g.map.surfaces.length+1)
  const [x,y,x2,y2]=edit.line
  const step=repaired.map.surfaces.find(s=>s.x1===x-4&&s.x2===x2+4)
  assert(repaired.steps.some(s=>s.accepted&&s.target===step.id&&['jump','walk'].includes(s.action)))
  assert.equal(edit.length,Math.round(Math.hypot(x2-x,y2-y)))
  assert.equal(repaired.stage,'solved')
  assert(won(repaired.map,repaired.state))
  assert.equal(repaired.decisions,edit.moves)
  assert.equal(repaired.steps.some(s=>s.command==='ask_restore'),restore)
})

test('no change for an existing win or a course beyond one small edit',async()=>{
  const easy=drawing([22,223,702])
  const winner=await play(easy)
  assert.equal(winner.stage,'solved')
  assert.equal(await suggestRepair(winner,easy),null)
  const wide=drawing([22,218,76],[648,218,702])
  const lost=await play(wide,{kit:true})
  assert.equal(lost.stage,'stuck')
  assert.equal(await suggestRepair(lost,wide),null)
})

test('the pixels being offered must independently support the landing',async()=>{
  const image=drawing([22,240,220],[500,240,698])
  const g=await play(image)
  assert.equal(g.stage,'stuck')
  assert.equal(await suggestRepair(g,drawing()),null)
  const differentTerrain=drawing([22,240,200],[500,240,698])
  assert.equal(await suggestRepair(g,differentTerrain),null)
  const edit=await suggestRepair(g,image)
  assert.equal(edit.length,24)
})
