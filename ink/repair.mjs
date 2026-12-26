import {W, R, at, scanRGB} from '../src/vision.ts'
import {SPEED, LIFT, G, spanOf} from '../src/physics.ts'
import {init, won, LIMIT} from './world.mjs'
import {scoutTurn} from './scout.mjs'
import {enableKit} from './agent.mjs'

const WIDTH=8, MAX_LENGTH=128, MAX_ATTEMPTS=6, MAX_MS=2000
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))

// Sample pixel centers against the closed segment and its round caps. Use
// the very same pixels for playtests and accepted edits, including in Node
// where Buffer.slice() would otherwise write back into the original.
export function applyLine({data,h},{line,width}) {
  const [x1,y1,x2,y2]=line, r=width/2
  const out=new Uint8Array(data), dx=x2-x1, dy=y2-y1
  const left=Math.max(0,Math.floor(Math.min(x1,x2)-r))
  const top=Math.max(0,Math.floor(Math.min(y1,y2)-r))
  const right=Math.min(W,Math.ceil(Math.max(x1,x2)+r))
  const bottom=Math.min(h,Math.ceil(Math.max(y1,y2)+r))
  for(let y=top;y<bottom;y++) for(let x=left;x<right;x++) {
    const u=x+.5-x1, v=y+.5-y1
    const t=clamp((u*dx+v*dy)/(dx*dx+dy*dy||1),0,1)
    if((u-t*dx)**2+(v-t*dy)**2<=r*r) out.set([211,43,56],3*(y*W+x))
  }
  return out
}

// Flight time at full lift, reserving room for both launch and landing.
// Only used to size proposals. Matter decides which landings actually hold.
const height=LIFT**2/(2*G)
function reach(rise) {
  const d=LIFT**2-2*G*rise
  return d<0 ? 0 : Math.floor(SPEED*(LIFT+Math.sqrt(d))/G-2*R-4)
}

// Trace a low-cost chain of ledges across the page, then consider its
// hardest crossings first. This also handles a failure at a later gap
// when Scout stopped on the very first turn.
function crossings(map) {
  const path=new Map([[map.first,{cost:0,edges:[]}]])
  for(const b of map.surfaces) {
    if(b.id===map.first) continue
    for(const a of map.surfaces) {
      const prev=path.get(a.id)
      if(!prev||a.x2>=b.x2) continue
      const y=at(a,a.x2-6), z=at(b,b.x1+6)
      const gap=b.x1-a.x2, rise=y-z
      const difficulty=Math.max(gap-reach(rise),2*(rise-height))
      const cost=prev.cost+1+Math.max(0,difficulty)
      if(path.get(b.id)?.cost<=cost) continue
      const edge={x:a.x2,y,z,gap,rise,difficulty}
      path.set(b.id,{cost,edges:[...prev.edges,edge]})
    }
  }
  return (path.get(map.last)?.edges||[]).sort((a,b)=>b.difficulty-a.difficulty)
}

function* candidates({x,y,z,gap,rise},bridge) {
  const even=n=>2*Math.round(n/2)
  // Span includes both caps. Round onto the scanner's two-pixel grid.
  function* ledge(center,span,floor,climb=0) {
    const length=even(span-WIDTH)
    if(Math.hypot(length,climb)>MAX_LENGTH) return
    const left=even(center-length/2)
    const top=even(floor)+WIDTH/2
    yield [left,top,left+length,top-climb]
  }
  const mid=(y+z)/2, room=reach(rise/2)
  const span=Math.max(32,gap-2*room)
  const center=x+gap/2
  if(room&&span<=64) yield* ledge(center,span,mid)
  // A step before a cliff gives the next jump clearance over its lip.
  if(rise>height&&gap<80) yield* ledge(x+gap-36,32,mid)
  // On wide gaps, leave one side for a bridge. Its two supports should be
  // level. If a single jump cannot climb the rest, tilt the new ledge.
  if(gap>2*room&&bridge) {
    const climb=reach(rise)?0:even(rise-.8*height)
    const jump=reach(rise-climb+(climb?6:0))
    const pad=Math.max(40,2*climb+WIDTH,gap-bridge-jump)
    const distance=gap-pad-jump
    if(distance>0) {
      yield* ledge(x+distance+pad/2,pad,y,climb)
      yield* ledge(x+gap-distance-pad/2,pad,z+climb,climb)
    }
  }
  if(room&&span>64) yield* ledge(center,span,mid)
  if(rise>height) {
    const climb=even(clamp(rise-1.6*height,16,48))
    const run=Math.max(2*climb+WIDTH,gap-2*reach((rise-climb)/2))
    yield* ledge(center,run,mid+climb/2,climb)
    yield* ledge(x+gap-18-run/2,run,mid+climb/2,climb)
  }
  // Try a little lower under obstructions, or higher over them.
  for(const offset of [28,-28]) {
    const floor=mid+offset
    const a=reach(y-floor), b=reach(floor-z)
    if(a&&b) yield* ledge(center+(a-b)/2,Math.max(40,gap-a-b),floor)
  }
}

// There is no storage handle in a playtest. Even conditional branches
// only change this disposable record. A refusal rules those branches out.
const shadow={
  extract(rec) { rec.version++ },
  inspect(rec) { return {available:rec.version===2,restored:rec.version===3} },
  restore(rec) { rec.version++ }
}

async function playtest(map,ledge,kit,canRestore,deadline) {
  let state
  try { state=init(map) } catch { return null }
  const g={map,state,stage:'thinking',steps:[],frames:[[state.x,state.y,[]]],
    decisions:0,tried:[],transitions:[],listed:false,declined:!canRestore,rec:{version:1}}
  if(kit) enableKit(g)
  while(g.stage==='thinking'||g.stage==='waiting') {
    if(performance.now()>=deadline||g.decisions>=LIMIT) return null
    const waiting=g.stage==='waiting'
    if(waiting&&!canRestore) return null
    await scoutTurn(g,shadow,{approval:waiting?'yes':null})
  }
  if(g.stage!=='solved'||!won(map,g.state)) return null
  if(!g.steps.some(s=>s.accepted&&s.target===ledge.id&&['jump','walk'].includes(s.action))) return null
  return {moves:g.decisions,requiresRestore:g.rec.version>=3}
}

export async function suggestRepair(g,{data,h}) {
  if(g.stage!=='stuck'||h!==g.map.h||data.length!==W*h*3) return null
  const deadline=performance.now()+MAX_MS
  const missing=g.rec.version===2&&!g.listed&&g.steps.some(s=>s.command==='list_versions')
  const canRestore=!g.declined&&!missing
  const bridge=g.kit||canRestore?spanOf([g.kit?'ruler':'pencil','pencil'])-16:0
  const original=JSON.stringify(g.map.blocks)
  const seen=new Set()
  let attempts=0
  for(const edge of crossings(g.map)) for(const line of candidates(edge,bridge)) {
    if(attempts>=MAX_ATTEMPTS||performance.now()>=deadline) return null
    const [x,y,x2,y2]=line, r=WIDTH/2
    if(seen.has(line.join())||x<r||x2>W-r||Math.min(y,y2)<2*R+r||Math.max(y,y2)>h-r) continue
    seen.add(line.join())
    // Keep this a separate stroke. Never paint over existing terrain.
    const touches=b=>b.x+b.w>=x-r&&b.x<=x2+r&&b.y+b.h>=Math.min(y,y2)-r&&b.y<=Math.max(y,y2)+r
    if(g.map.blocks.some(touches)) continue
    const edit={line,width:WIDTH}
    const map=scanRGB({data:applyLine({data,h},edit),h})
    if(map.error||map.start.join()!==g.map.start.join()||map.goal.join()!==g.map.goal.join()) continue
    // A changed global ink threshold must never erase an obstacle elsewhere.
    if(JSON.stringify(map.blocks.filter(b=>!touches(b)))!==original) continue
    const ledge=map.surfaces.find(s=>s.x1===x-r&&s.x2===x2+r&&
      Math.abs(at(s,(x+x2)/2)+r-(y+y2)/2)<=4)
    if(!ledge) continue
    attempts++
    const result=await playtest(map,ledge,g.kit,canRestore,deadline)
    if(result) return {...edit,length:Math.round(Math.hypot(x2-x,y2-y)),attempts,
      gap:Math.max(0,edge.gap),rise:edge.rise,...result}
  }
  return null
}
