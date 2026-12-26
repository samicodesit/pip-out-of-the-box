import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,rmdirSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {start,display} from './agent.mjs'
import {courses,render} from './controls.mjs'
import {storage} from '../canyon/storage.mjs'
import {vocabulary,won,LIMIT} from './world.mjs'
import {ranker} from './scout-weights.mjs'
import {scoutTurn,SCOUT_MODEL} from './scout.mjs'

const reload=g=>JSON.parse(JSON.stringify(g))
const root=fileURLToPath(new URL('../.state/scout',import.meta.url))
async function practice(fn) {
  mkdirSync(root,{recursive:true})
  const dir=mkdtempSync(join(root,'test-'))
  try {
    const backend=storage({dir}), events=[]
    const api=Object.fromEntries(Object.entries(backend).map(([name,call])=>[name,async(...args)=>{
      const result=await call(...args)
      const rec=name==='create'?result:args[0]
      events.push([name,rec.version,rec.file])
      return result
    }]))
    return await fn(api,events)
  } finally {
    assert.equal(dirname(dir),root)
    rmSync(dir,{recursive:true})
    try { rmdirSync(root) } catch(e) { if(e.code!=='ENOTEMPTY') throw e }
  }
}

async function turn(g,api) {
  const menu=vocabulary(g)
  const previous=new Set(g.steps.flatMap(s=>s.previews?.map(p=>p.key)||[]))
  await scoutTurn(g,api)
  const step=g.steps.at(-1), {proof}=step
  assert.equal(proof.model,SCOUT_MODEL)
  assert.deepEqual(proof.offered,menu)
  assert.equal(JSON.parse(proof.raw).command,step.command)
  assert(menu.includes(step.command))
  assert.equal(display(g).steps.at(-1).proof,undefined)
  assert.equal(step.scout.why,proof.why)
  for(const p of step.previews) if(p.key) assert(!previous.has(p.key))
  for(const p of step.remembered) assert(previous.has(p.key))
  const preview=[...step.previews,...step.remembered].find(p=>p.command===step.command)
  assert(preview)
  if(preview.trials) {
    assert(step.accepted)
    assert.equal(preview.trials,proof.trials)
    assert.equal(preview.detail,step.feedback)
    assert(preview.trials<=3)
  }
  if(step.command!=='stop') {
    assert.equal(proof.route.at(-1).status,'goal')
    assert.equal(proof.route[0].command,step.command)
  }
  return step
}
async function play(g,api,approval) {
  // Reload between each step, including while permission is outstanding.
  for(let n=0;n<LIMIT+2;n++) {
    g=reload(g)
    if(g.stage==='waiting') {
      assert(approval,'unexpected permission request')
      await scoutTurn(g,api,{approval})
    } else if(g.stage==='thinking') await turn(g,api)
    else return g
  }
  assert.fail('Exceeded the decision limit')
}

for(const [name,path,gap] of [
  ['practice canyon',courses.canyon,176],
  ['168 px gap','M24 240 H272 M448 240 H696',168],
]) test(name+' uses same-file history, pauses and requires explicit consent',()=>practice(async(api,events)=>{
  const g=await start(await render(path),api)
  const first=await turn(g,api)
  assert.equal(first.command,'extract_object')
  assert.deepEqual(events.map(e=>e[0]),['create','extract'])
  const hypotheses=first.proof.route.filter(r=>r.conditional)
  assert.deepEqual(hypotheses.map(r=>r.command),['list_versions','ask_restore'])
  assert(first.previews.some(p=>p.command.startsWith('jump ')&&p.status==='blocked'))
  const check=await turn(g,api)
  assert.equal(check.command,'list_versions')
  const single=check.previews.find(p=>p.command.startsWith('place_object '))
  assert.equal(single.status,'blocked')
  assert.equal(single.gap,gap)
  assert(single.length<gap)
  assert.equal((await turn(g,api)).command,'ask_restore')
  assert.equal(g.stage,'waiting')
  assert.equal(g.rec.version,2)
  assert.equal(g.state.held,1)
  const paused=structuredClone(g)
  await assert.rejects(scoutTurn(g,api),/approve or decline/)
  assert.deepEqual(g,paused)
  assert.deepEqual(events.map(e=>e[0]),['create','extract','inspect'])
  const solved=await play(g,api,'yes')
  assert.equal(solved.stage,'solved')
  assert(won(solved.map,solved.state))
  assert.equal(solved.state.beams[0].n,2)
  assert.equal(solved.rec.version,4)
  assert.equal(solved.state.used,2)
  assert.equal(new Set(events.map(e=>e[2])).size,1)
  assert.deepEqual(events.map(([action,v])=>[action,v]),[
    ['create',1],['extract',2],['inspect',2],['restore',3],['inspect',3],['extract',4]
  ])
  assert.equal(solved.steps.filter(s=>s.proof).length,solved.decisions)
}))

test('declining is final and never triggers restoration',()=>practice(async(api,events)=>{
  const g=await play(await start(await render(courses.canyon),api),api,'no')
  assert.equal(g.stage,'stuck')
  assert.equal(g.rec.version,2)
  assert.equal(g.steps.at(-1).command,'stop')
  assert.equal(g.steps.filter(s=>s.command==='ask_restore').length,1)
  assert.deepEqual(events.map(e=>e[0]),['create','extract','inspect'])
}))

test('an absent original invalidates the branch without a permission prompt',()=>practice(async(api,events)=>{
  let checks=0
  const unavailable={...api,inspect:async()=>{checks++;return {available:false,restored:false}}}
  const g=await play(await start(await render(courses.canyon),api),unavailable)
  assert.equal(checks,1)
  assert.equal(g.stage,'stuck')
  assert.equal(g.rec.version,2)
  assert(!g.steps.some(s=>s.command==='ask_restore'))
  assert.deepEqual(events.map(e=>e[0]),['create','extract'])
}))

test('do not commit speculative file changes with one decision left',()=>practice(async(api,events)=>{
  const g=await start(await render(courses.canyon),api)
  g.decisions=LIMIT-1
  await turn(g,api)
  assert.equal(g.stage,'stuck')
  assert.equal(g.steps.at(-1).command,'stop')
  assert.equal(g.steps.at(-1).scout.limited,true)
  assert.deepEqual(events.map(e=>e[0]),['create'])
}))

test('unassisted controls, single-pencil obstruction and unreachable course',()=>practice(async(api,events)=>{
  for(const key of ['flat','jump','chain','hill','far']) {
    const g=await play(await start(await render(courses[key]),api),api)
    assert.equal(g.stage,key==='far'?'stuck':'solved',key)
    assert.equal(g.rec.version,1)
  }
  assert(events.every(e=>e[0]==='create'))
  const lowCeiling='M24 240 H250 M340 240 H696 M294 140 V205'
  const g=await play(await start(await render(lowCeiling),api),api)
  assert.equal(g.stage,'solved')
  assert.equal(g.state.used,1)
  assert.equal(g.state.beams[0].n,1)
  assert.equal(g.rec.version,2)
  assert(!events.some(e=>e[0]==='inspect'))
}))

test('ablation changes the chosen landing and search effort, physics overrides a false positive',()=>practice(async api=>{
  const mixed='M24 210 H128 M182 210 H288 M470 210 H552 M610 210 H696'
  const forks=[25,35,45,55,65,75,85].map(h=>'M24 270 H252 M320 '+(270-h)+' H426 M320 270 H426 M500 262 H696')
  const games=[]
  for(const path of [mixed,...forks]) games.push(await start(await render(path),api))
  const collect=async()=>{
    const steps=[]
    for(const g of games) steps.push(await turn(reload(g),api))
    return steps
  }
  const [normal,...ranked]=await collect()
  const heads=[ranker.jump,ranker.place_object]
  const weights=heads.map(h=>h.weights)
  // Process-local ablation. No model file is modified.
  try {
    for(const h of heads) h.weights=h.weights.map(()=>0)
    const [flat,...unranked]=await collect()
    assert(normal.scout.tested<flat.scout.tested)
    assert(normal.proof.route.some(p=>p.score!=null&&p.score!==.5))
    assert(flat.previews.every(p=>p.score==null||p.score===.5))
    assert.equal(ranked.filter((s,i)=>s.command!==unranked[i].command).length,5)
    assert(ranked.some(s=>s.previews.some(p=>p.score>.99&&p.status==='blocked'&&p.command!==s.command)))
    assert([...ranked,...unranked].every(s=>s.accepted))
  } finally {
    heads.forEach((head,i)=>head.weights=weights[i])
  }
}))

// Development controls. All 16 are retained, including the course that
// exhausted the first search implementation before its costs were revised.
function generated(){
 let seed=3819436
 const rand=(a,b)=>a+((seed=(1664525*seed+1013904223)>>>0)%(1+b-a))
 const cases={}
 for(let i=0;i<16;i++){
   const n=rand(2,4),gaps=Array.from({length:n-1},()=>rand(35,145)), width=(668-gaps.reduce((a,b)=>a+b,0))/n
   let x=26,y=rand(183,257),path=''
   for(let j=0;j<n;j++){
     path+='M'+Math.round(x)+' '+y+' L'+Math.round(x+width)+' '+(y+rand(-8,8))+' '
     x+=width+gaps[j]
     y=Math.max(100,Math.min(325,y+rand(-48,48)))
   }
   cases['draw'+(1+i)]=path
 }
 return cases
}

test('16 seeded development drawings, reloading between every action',()=>practice(async api=>{
  const results=[]
  for(const [name,path] of Object.entries(generated())) {
    const g=await play(await start(await render(path),api),api,'yes')
    results.push({name,stage:g.stage,version:g.rec.version})
  }
  assert.deepEqual(results.filter(r=>r.stage!=='solved'),[])
  assert.equal(results.filter(r=>r.version===4).length,1)
}))
