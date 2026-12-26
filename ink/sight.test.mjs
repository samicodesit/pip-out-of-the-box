import test from 'node:test'
import assert from 'node:assert/strict'
import {start,display} from './agent.mjs'
import {courses,render,temporary} from './controls.mjs'
import {broad} from './wide.mjs'
import {hash,picture} from './model.mjs'
import {freshOptions,sightTurn,knownPreviews} from './sight.mjs'

const withGame=fn=>temporary(async api=>fn(await start(await render(courses.canyon),api),api))
async function move(g,api,cmd,nominations=[],inspect=()=>{}){
  const before=structuredClone(g)
  const frame=await picture(g)
  const menu=(await broad(g)).format.properties.command.enum
  const fresh=freshOptions(g,menu)
  const calls=[]
  await sightTurn(g,api,{infer:async req=>{
    assert.deepEqual(g,before)
    const user=req.messages[1]
    assert.deepEqual(user.images,[frame.toString('base64')])
    assert.match(user.content,/L1 x\d+\.\.\d+ y\d+\.\.\d+/)
    calls.push(structuredClone(req))
    const opts=req.format.properties.command.enum
    if(!opts[0].includes(' ')||!/^([A-Z]+) /.test(opts[0])){
      assert.equal(calls.length,1)
      assert.deepEqual(opts,fresh)
      assert(!fresh.includes('stop'))
      const pairs=req.format.required.map((k,i)=>[k,nominations[i]??fresh[i]])
      return {model:'test',raw:JSON.stringify(Object.fromEntries(pairs))}
    }
    assert.deepEqual(opts.map(x=>x.slice(x.indexOf(' ')+1)),menu)
    inspect(req)
    return {model:'test',raw:JSON.stringify({command:opts.find(x=>x.endsWith(' '+cmd))})}
  }})
  const step=g.steps.at(-1)
  assert.equal(step.command,cmd)
  assert.equal(calls.length,fresh.length?2:1)
  assert.equal(step.proof.frameHash,hash(frame))
  assert.equal(step.proof.choice.sent,hash(JSON.stringify(calls.at(-1))))
  if(fresh.length)assert.equal(step.proof.proposal.sent,hash(JSON.stringify(calls[0])))
  return step
}
test('both model calls get the current annotated frame, geometry and a free final choice',()=>withGame(async(g,api)=>{
 const before=structuredClone(g)
 const s=await move(g,{},'jump L2',['jump L2','walk L2','extract_object'])
 assert.equal(s.accepted,false)
 assert.equal(s.previews[0].status,'blocked')
 assert.deepEqual(g.state,before.state)
 assert.deepEqual(g.rec,before.rec)
 assert.equal(g.decisions,1)
 assert.equal(display(g).steps[0].previews.length,3)
}))
test('journal survives JSON reload, reuses failed and successful tests and omits duplicate suggestions',()=>withGame(async(g,api)=>{
 const s=await move(g,{},'push right',['jump L2','jump L2','extract_object'])
 assert.equal(s.previews.length,2)
 const loaded=JSON.parse(JSON.stringify(g))
 const known=knownPreviews(loaded)
 assert.equal(known.get('jump L2').status,'blocked')
 assert.equal(known.get('extract_object').status,'possible')
 const t=await move(loaded,api,'extract_object',[],req=>{
   const opts=req.format.properties.command.enum
   assert(opts.includes('BLOCKED jump L2')&&opts.includes('POSSIBLE extract_object'))
 })
 assert(!t.previews.some(p=>known.has(p.command)))
 assert.equal(loaded.state.held,1)
 assert.equal(loaded.rec.version,2)
 assert(!knownPreviews(loaded).has('extract_object'))
}))
test('no unused tests skips the proposal only and never forces a winning move',()=>withGame(async(g,api)=>{
 for(let i=0;i<2;i++)await move(g,{},'push left')
 const s=await move(g,{},'stop')
 assert.deepEqual(s.previews,[])
 assert.equal(s.proof.proposal,null)
 assert.equal(g.stage,'stuck')
}))
test('a different position or a new beam invalidates cached walking and jumping',()=>withGame(async(g,api)=>{
 await move(g,{},'push left',['jump L2','walk L2','extract_object'])
 for(const modify of [s=>s.x+=1,s=>s.beams.push({x:100,y:70,n:1,angle:0})]){
   const copy=structuredClone(g)
   modify(copy.state)
   assert.equal(knownPreviews(copy).size,0)
 }
}))
test('restoring and taping change what can be placed and a new bridge permits a new walk preview',()=>withGame(async(g,api)=>{
 await move(g,api,'extract_object',['walk L2','extract_object','list_versions'])
 await move(g,api,'list_versions',['place_object L2'])
 await move(g,api,'ask_restore')
 assert.equal(g.stage,'waiting')
 assert.equal(g.rec.version,2)
 await sightTurn(g,api,{approval:'yes',infer:()=>assert.fail()})
 assert.equal(g.state.held,1)
 assert.equal(g.rec.version,3)
 await move(g,api,'extract_object')
 assert.equal(g.rec.version,4)
 await move(g,api,'tape_objects')
 assert(!knownPreviews(g).has('place_object L2'))
 const placement=await move(g,api,'place_object L2',['place_object L2'])
 assert(placement.accepted)
 assert(!knownPreviews(g).has('walk L2'))
 const finish=await move(g,api,'walk L2',['walk L2'])
 assert.notEqual(finish.proof.frameHash,placement.proof.frameHash)
 assert.equal(finish.previews[0].status,'goal')
 assert.equal(g.stage,'solved')
}))
test('declining a restore stays binding and a bad nomination cannot substitute a move',()=>withGame(async(g,api)=>{
 await assert.rejects(move(g,{},'walk L1',['jump L999']),/Invalid proposed/)
 assert.equal(g.steps.length,0)
 for(const cmd of ['extract_object','list_versions','ask_restore'])await move(g,api,cmd)
 await sightTurn(g,api,{approval:'no',infer:()=>assert.fail()})
 const s=await move(g,api,'ask_restore')
 assert.equal(s.accepted,false)
 assert.equal(g.rec.version,2)
 assert.equal(g.state.held,1)
}))
