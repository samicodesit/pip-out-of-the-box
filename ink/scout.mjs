import {advance} from './agent.mjs'
import {hash} from './model.mjs'
import {LIMIT,ledges,simulateAction,transition,vocabulary,won} from './world.mjs'
import {features,predict} from './scout-training.mjs'
import {ranker} from './scout-weights.mjs'
import {pencil} from '../src/vision.ts'
import {materials,spanOf,SPEED,LIFT,G} from '../src/physics.ts'

export const SCOUT_MODEL='Scout 1 / learned action ranking + Matter.js search'
const digest=value=>hash(JSON.stringify(value))
const rounded=n=>Math.round(n*1000)/1000
const span=s=>s.hand?spanOf(s.hand):s.taped?2*pencil.span-pencil.overlap:pencil.span
const moving=c=>/^(jump|walk) /.test(c)
const fileTool=c=>c==='list_versions'||c==='ask_restore'
const MAX_CHECKS=120, MAX_EDGES=360, MAX_MS=2000

// Exact memoization for physical tests. Walking and jumping never use the
// bag. Restore the current inventory when reusing one of these predictions.
function trialKey(s,command) {
  const {land,x,y,beams}=s
  return digest([command,moving(command)?[land,x,y,beams]:s])
}
function memoized(map,s,command,memory,stats) {
  const key=trialKey(s,command)
  let result=memory.get(key)
  if(result) {
    stats.reused++
    if(moving(command)) {
      const {held,taped,used}=s
      result={...result,next:{...result.next,held,taped,used,...(s.hand?{hand:s.hand}:{})}}
    }
  } else {
    const {accepted,next,feedback,trials}=simulateAction(map,s,command,false)
    result={accepted,next,feedback,trials}
    stats.tested++
    stats.rollouts+=trials
    memory.set(key,result)
  }
  return {...result,key}
}

// Search hypotheses have neither a storage handle nor a file ID. Inspecting
// a missing photo and obtaining consent are conditional branches. Only
// advance() can check either assumption or commit a change to the real game.
function successor(g,command,state) {
  let version=g.rec.version,listed=g.listed
  let tried=[...g.tried,command], transitions=g.transitions
  if(command==='list_versions') listed=true
  if(command==='ask_restore') version++
  if(command==='extract_object') {version++;listed=false}
  if(moving(command)) transitions=[...transitions,transition(g,command)]
  if(state.land!==g.state.land||/^(place_object|push) /.test(command)) tried=[]
  if(command.startsWith('extract_object')||command==='tape_objects')
    tried=tried.filter(c=>!c.startsWith('place_object ')&&!['extract_object','list_versions'].includes(c))
  return {...g,state,rec:{version},listed,tried,transitions}
}

// Collapse near-identical search nodes to bound pushes and tiny resting
// drift. This key is never used to validate an action or to reuse a trial.
function cell(g) {
  const {land,x,y,beams,held,used,taped}=g.state
  return JSON.stringify([land,Math.round(x),Math.round(y),held,used,taped,g.state.hand,
    beams.map(b=>[b.n,b.materials,Math.round(b.x),Math.round(b.y),Math.round(b.angle*100)]),g.rec.version,g.listed])
}

// An optimistic flight bound from a raised launch, allowing for tilt,
// rasterization and the contact tolerances. It only rules out tool choices.
// Actual jumps and the eraser's footing still need Matter rollouts.
function possibleStep(map,s,to){
  if(to.id===s.land)return false
  const a=map.surfaces.find(b=>b.id===s.land), b=map.surfaces.find(b=>b.id===to.id)
  if(!a||!b)return false
  const drop=Math.max(...b.profile)-Math.min(...a.profile)+materials.eraser.width+16
  const disc=LIFT**2+2*G*drop
  return disc>=0&&to.gap<=SPEED*(LIFT+Math.sqrt(disc))/G+12
}

function expand(queue,node,stats) {
  const {g,cost}=node, s=g.state, all=ledges(g.map,s)
  const from=all.find(a=>a.id===s.land)
  const targets=s.hand&&all.filter(b=>b.id!==s.land&&!g.transitions.some(k=>k.startsWith(b.id+'/')))
  const canSpan=targets&&targets.some(b=>b.gap>0&&b.gap<=spanOf(['pencil','ruler']))
  for(const command of vocabulary(g)) {
    if(command==='stop') continue
    // A history query can only add information if an object is missing.
    if(command==='list_versions' && (g.declined||g.noHistory||s.used>=2||g.rec.version%2)) continue
    const [action,id]=command.split(' ')
    // Taking an item is possible from every stable checkpoint, so defer
    // acquisitions until needed rather than exploring identical walks with
    // every possible load. The live action menu still allows carrying it.
    if(s.hand&&s.held&&(moving(command)||action==='push')) continue
    if(s.hand&&fileTool(command)&&(s.held>=2||s.hand.includes('eraser')))continue
    if(s.hand&&action==='extract_object'){
      const useful=id==='eraser'?targets.some(b=>possibleStep(g.map,s,b)):canSpan
      if(!useful)continue
    }
    if(s.hand&&action==='walk'&&id===s.land&&id!==g.map.last)continue
    const to=all.find(a=>a.id===id)
    const step=action==='place_object'&&s.hand?.[0]==='eraser'
    const gap=to?.gap, rise=to?.rise, length=action==='place_object'&&!step?span(s):0
    if(step&&!possibleStep(g.map,s,to))continue
    if(s.hand&&length&&node.path.length&&(!gap||length<gap))continue
    const movement=moving(command)
    const end=movement?to:from
    const estimate=Math.max(0,g.map.goal[0]-end.right[0])/(s.hand?50:90)
    const record={command}
    let price=1
    if(gap!=null) Object.assign(record,s.hand?{gap:Math.round(gap),rise:Math.round(rise)}:{gap,rise})
    if(length) record.length=length
    if(step)record.height=materials.eraser.width
    if(s.hand&&action==='place_object')record.materials=s.hand
    if(gap!=null && (action==='jump'||length)) {
      const p=predict(ranker[action].weights,features(from,to,length))
      record.score=rounded(p)
      stats.ranked++
      price+=2.6*(1-p)
    }
    // Soft costs encourage short routes and unassisted solutions. Low
    // probability actions remain in the frontier and can still be tested.
    if(action==='walk' && gap>0 && !s.beams.length) price+=2.8
    // Walking to the end of the current stroke is usually redundant since
    // jump and placement already include their own run-up.
    if(action==='walk' && id===s.land && id!==g.map.last) price+=s.beams.length?3:12
    if(action==='jump' && id===s.land) price+=.4
    if(action==='push') price+=4
    if(action==='extract_object'||fileTool(command)) price+=id==='ruler'?1.8:1
    if(step) {
      // Reuse the jump ranker for a rough estimate of a launch from a
      // raised surface. Its real pose and both landings are tested later.
      const raised={...to,rise:rise-record.height}
      const p=predict(ranker.jump.weights,features(from,raised,0))
      record.score=rounded(p)
      stats.ranked++
      price+=2.6*(1-p)+4*predict(ranker.jump.weights,features(from,to,0))
    }
    if(length && gap!=null) {
      // Save material when the same landing looks reachable unaided.
      const unaided=predict(ranker.jump.weights,features(from,to,0))
      record.unaided=rounded(unaided)
      price+=4*unaided
    }
    const nextCost=cost+price
    if(s.hand)record.cost=rounded(price)
    queue.push({node,record,cost:nextCost,priority:nextCost+estimate})
  }
}

function evidence(route,stats,g) {
  if(!route.length) {
    if(g.declined) return 'I couldn’t find a way across with the photo left as it is.'
    if(g.noHistory) return 'The original is missing. I couldn’t find another way across.'
    if(stats.limited) return 'I hit my search limit before finding a safe route.'
    return 'None of the routes I tried reached the flag.'
  }
  const first=route[0]
  const step=route.find(r=>r.height)
  if(first.command==='extract_object eraser'&&step){
    if(step.rise>0)return 'The eraser gives me a '+step.height+' px step for the '+step.rise+' px climb.'
    return 'Launching from the '+step.height+' px eraser gives me more time in the air.'
  }
  if(first.height)return 'I can jump onto the eraser and launch from there.'
  if(first.command==='jump E1')return 'I tested the landing on the eraser.'
  if(first.command==='list_versions') {
    const gap=route.find(r=>r.length)?.gap
    if(gap>pencil.span) return 'One pencil spans '+pencil.span+' px. I need '+gap+' px. Is the original still there?'
    return 'A second pencil would work. I’ll check whether the original is still there.'
  }
  if(first.command==='ask_restore') return 'I found the original. I need your permission to bring it back.'
  if(first.command==='tape_objects') {
    const place=route.find(r=>r.length)
    if(place) return 'Together they span '+place.length+' px. The gap is '+place.gap+' px.'
  }
  if(first.command.startsWith('extract_object')) {
    const place=route.find(r=>r.length)
    if(place?.materials?.includes('ruler')){
      const name=first.command.split(' ')[1]||'pencil'
      if(place.materials.length===2)return 'I can tape the pencil and ruler together for a '+place.length+' px span.'
      return 'I can use the '+materials[name].span+' px '+name+' for the '+place.gap+' px gap.'
    }
    if(place) return 'I can use this pencil for the '+place.gap+' px gap.'
  }
  if(first.length) return 'The '+first.length+' px bridge held across '+first.gap+' px.'
  if(first.status==='goal') return 'This takes me to the flag.'
  if(first.gap!=null) return 'I tested the '+first.gap+' px crossing and found a stable landing.'
  return 'I found a route to the flag in '+route.length+' moves.'
}

function plan(game) {
  const start=performance.now()
  const {map,state,rec,declined,listed,transitions,tried,steps}=game
  const noHistory=steps.some(s=>s.command==='list_versions')&&!listed&&rec.version===2
  const g={map,state,rec:{version:rec.version},declined,listed,transitions,tried,noHistory}
  const fingerprint=digest([map.w,map.h,map.blocks,map.surfaces,map.goal,map.last])
  const memory=new Map(game.scoutCache?.map===fingerprint?game.scoutCache.entries:[])
  const stats={tested:0,rollouts:0,reused:0,ranked:0,edges:0,limited:false}
  const queue=[], previews=[], remembered=[]
  const earlier=new Set(steps.flatMap(s=>s.previews?.map(p=>p.key)||[]))
  const seen=new Map([[cell(g),0]])
  let route=[]
  expand(queue,{g,cost:0,path:[]},stats)
  while(queue.length) {
    if(stats.tested>=MAX_CHECKS||stats.edges>=MAX_EDGES||performance.now()-start>MAX_MS) {
      stats.limited=true
      break
    }
    queue.sort((a,b)=>a.priority-b.priority)
    const {node,record,cost}=queue.shift()
    const {command}=record, current=node.g
    const file=fileTool(command)
    const result=file?{accepted:true,next:current.state,feedback:command==='list_versions'
      ?'Can check for an earlier photo. Its contents are unknown.'
      :'Can request permission. The player decides.'}
      :memoized(map,current.state,command,memory,stats)
    stats.edges++
    const goal=result.accepted&&!file&&won(map,result.next)
    const status=goal?'goal':result.accepted?'possible':'blocked'
    Object.assign(record,{status,detail:result.feedback})
    if(file) record.conditional=true
    else Object.assign(record,{trials:result.trials,key:result.key})
    if(!node.path.length) (!file&&earlier.has(result.key)?remembered:previews).push(record)
    if(!result.accepted) continue
    const path=[...node.path,record]
    if(goal) {route=path;break}
    if(path.length+game.decisions>=LIMIT) {stats.limited=true;continue}
    const next=successor(current,command,result.next)
    const key=cell(next)
    if(seen.get(key)<=cost) continue
    seen.set(key,cost)
    expand(queue,{g:next,cost,path},stats)
  }
  const command=route[0]?.command||'stop'
  const why=evidence(route,stats,g)
  if(command==='stop') previews.push({command,status:'loss',detail:why})
  const offered=vocabulary(g)
  const sent=digest([fingerprint,ranker,state,g.rec,g.declined,g.listed,g.noHistory,tried,transitions,game.decisions,offered])
  const proof={model:SCOUT_MODEL,sent,offered,raw:JSON.stringify({command}),
    ms:Math.round(performance.now()-start),why,route,stats,previews,remembered}
  const cache={map:fingerprint,entries:[...memory].slice(-MAX_CHECKS)}
  return {proof,cache}
}

export async function scoutTurn(g,api,{approval}={}) {
  if(g.stage!=='thinking'||g.decisions>=LIMIT) return advance(g,api,{approval})
  const {proof,cache}=plan(g)
  await advance(g,api,g.kit||g.map.image===''?{scoutProof:proof}:{infer:async()=>proof})
  g.scoutCache=cache
  const step=g.steps.at(-1)
  step.previews=proof.previews
  step.remembered=proof.remembered
  step.scout={why:proof.why,...proof.stats,moves:proof.route.length}
  if(step.command==='stop') g.reason=step.feedback=proof.why
  return g
}
