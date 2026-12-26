import test from 'node:test'
import assert from 'node:assert/strict'
import {actions,materials,scene} from '../src/physics.ts'
import {start,enableKit} from './agent.mjs'
import {render,courses} from './controls.mjs'
import {scoutTurn} from './scout.mjs'
import {snapshot} from './snapshot.mjs'
import {LIMIT,init,simulateAction,vocabulary,won} from './world.mjs'

// Keep file operations visible without touching a filesystem or service.
function practice(){
 const events=[]
 const api={
   create(){events.push('create');return {version:1}},
   extract(rec){events.push('extract');assert.ok([1,3].includes(rec.version));rec.version++},
   inspect(rec){events.push('inspect');return {available:rec.version===2,restored:rec.version===3}},
   restore(rec){events.push('restore');assert.equal(rec.version,2);rec.version++}
 }
 return {api,events}
}

async function play(path,approval){
 const {api,events}=practice()
 let game=await start(await render(path),api,{kit:true})
 assert.deepEqual(snapshot(game).stock,['pencil','ruler','eraser'])
 const views=[]
 for(let i=0;i<LIMIT+2&&['thinking','waiting'].includes(game.stage);i++){
   game=JSON.parse(JSON.stringify(game))
   const waiting=game.stage==='waiting'
   if(waiting)assert.ok(approval,'unexpected restore request')
   const choices=vocabulary(game)
   await scoutTurn(game,api,{approval})
   const step=game.steps.at(-1),view=snapshot(game)
   views.push(view)
   assert.equal(view.kit,true)
   assert.equal(view.hand.length,view.held)
   assert.deepEqual(view.hand,view.frames.at(-1)[4])
   if(waiting)continue
   assert.deepEqual(choices,step.proof.offered)
   assert.ok(choices.includes(step.command))
   assert.ok(step.scout.tested<=120&&step.scout.edges<=360)
   if(step.command==='stop')continue
   const actual=step.proof.route[0]
   assert.equal(actual.command,step.command)
   assert.equal(step.proof.route.at(-1).status,'goal')
   assert.ok(step.accepted)
   if(actual.conditional)continue
   assert.ok(actions.includes(step.action))
   assert.equal(actual.detail,step.feedback)
   assert.equal(actual.trials,step.proof.trials)
 }
 assert.equal(won(game.map,game.state),game.stage==='solved')
 for(const [x,y,polygons,names,hand] of game.frames){
   assert.ok(Number.isFinite(x+y))
   assert.equal(polygons.length,names.length)
   for(const name of names.concat(hand))assert.ok(Object.hasOwn(materials,name))
 }
 return {game,views,events,commands:game.steps.map(s=>s.command)}
}

test('the ordinary game stays pencil-only and a fresh shadow can opt in without rendering an image',async()=>{
 const {api,events}=practice()
 const g=await start(await render(courses.jump),api)
 assert.equal(snapshot(g).kit,false)
 assert.equal(g.frames[0].length,3)
 assert.deepEqual(vocabulary(g).filter(c=>c.startsWith('extract_object')),['extract_object'])
 const map={...g.map,image:''}
 const shadow=enableKit({...g,map,state:init(map),frames:structuredClone(g.frames)})
 assert.equal(snapshot(shadow).kit,true)
 assert.equal(shadow.frames[0].length,5)
 await scoutTurn(shadow,api)
 assert.equal(shadow.steps[0].command,'jump L2')
 assert.throws(()=>enableKit(shadow),/fresh/)
 assert.deepEqual(events,['create'])
})

test('Scout saves supplies on a reachable jump and uses the short pencil under a ceiling',async()=>{
 const jump=await play(courses.jump)
 assert.equal(jump.game.stage,'solved')
 assert.deepEqual(jump.game.state.beams,[])
 assert.deepEqual(jump.events,['create'])
 const low=await play('M24 240 H250 M340 240 H696 M294 140 V205')
 assert.equal(low.game.stage,'solved')
 assert.deepEqual(low.events,['create','extract'])
 assert.deepEqual(low.views[0].hand,['pencil'])
 assert.equal(low.views[0].steps[0].placement.length,118)
 assert.deepEqual(low.game.state.beams[0].materials,['pencil'])
})

test('a single rigid ruler carries Pip over a gap too wide for a pencil',async()=>{
 const {game,events,views}=await play('M24 240 H250 M400 240 H696')
 assert.equal(game.stage,'solved')
 assert.deepEqual(events,['create'])
 const choice=views[0]
 assert.deepEqual(choice.hand,['ruler'])
 assert.equal(choice.steps[0].placement.length,164)
 assert.equal(choice.steps[0].placement.gap,142)
 assert.ok(game.steps[0].proof.route.some(r=>r.score>0&&r.score<1))
 assert.deepEqual(views.at(-1).stock,['pencil','eraser'])
 assert.deepEqual(game.frames.at(-1)[3],['ruler'])
 assert.equal(game.state.used,0)
 assert.ok(!vocabulary(game).includes('extract_object ruler'))
 assert.equal(simulateAction(game.map,game.state,'extract_object ruler').accepted,false)
})

test('a resting eraser creates a physical launch point with separate takeoff and landing',async()=>{
 const {game,commands,events,views}=await play('M24 240 H250 M290 130 H696')
 assert.equal(game.stage,'solved')
 assert.deepEqual(events,['create'])
 assert.deepEqual(commands,['extract_object eraser','place_object L2','jump E1','jump L2','walk L2'])
 assert.equal(views[0].steps[0].placement.height,32)
 assert.equal(views[0].steps[0].bridge,undefined)
 assert.ok(game.steps[0].previews.some(r=>r.command==='jump L2'&&r.status==='blocked'))
 const [x,y,polygons,names]=game.frames[game.steps[2].end]
 assert.deepEqual(names,['eraser'])
 const top=Math.min(...polygons[0].map(p=>p[1]))
 assert.ok(Math.abs(y+9-top)<1&&Math.abs(x-game.state.beams[0].x)<20)
 assert.ok(!vocabulary(game).includes('extract_object eraser'))
 assert.deepEqual(views.at(-1).stock,['pencil','ruler'])
})

test('a mixed taped span survives replay as a single body with two labelled shapes',async()=>{
 const {game,events,views}=await play('M24 240 H250 M498 240 H696')
 assert.equal(game.stage,'solved')
 assert.deepEqual(events,['create','extract'])
 const tape=views.find(view=>view.taped)
 assert.deepEqual(tape.hand,['pencil','ruler'])
 assert.equal(tape.steps.at(-1).placement.length,270)
 assert.equal(game.state.beams.length,1)
 assert.equal(game.state.beams[0].n,2)
 const ctx=scene(game.map,game.state)
 ctx.snap()
 assert.deepEqual(ctx.frames[0],game.frames.at(-1))
 assert.deepEqual(ctx.frames[0][3],['pencil','ruler'])
 assert.deepEqual(views.at(-1).stock,['eraser'])
})

test('a second pencil still needs consent after the ruler is gone',async()=>{
 const path='M24 240 H130 M294 240 H400 M588 240 H696'
 const yes=await play(path,'yes')
 assert.equal(yes.game.stage,'solved')
 assert.deepEqual(yes.events,['create','extract','inspect','restore','inspect','extract'])
 assert.deepEqual(yes.game.frames.at(-1)[3],['ruler','pencil','pencil'])
 const no=await play(path,'no')
 assert.equal(no.game.stage,'stuck')
 assert.deepEqual(no.events,['create','extract','inspect'])
 assert.equal(no.commands.filter(c=>c==='ask_restore').length,1)
})

test('an impossible gap stops without speculative changes or a large search',async()=>{
 const {game,commands,events}=await play(courses.far)
 assert.equal(game.stage,'stuck')
 assert.deepEqual(commands,['stop'])
 assert.deepEqual(events,['create'])
 assert.ok(game.steps[0].scout.tested<=5)
 assert.ok(!game.steps[0].scout.limited)
})
