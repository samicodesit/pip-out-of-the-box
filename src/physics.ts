import M from 'matter-js'
import {R,pencil,round,at} from './vision.ts'
import type {XY,MapData,Surface} from './vision.ts'
const {Bodies,Body,Composite,Engine,Query}=M
export const SPEED=2.85, LIFT=7.15, G=1000/3600, HZ=120
export const actions=['walk','jump','extract_object','place_object','tape_objects','push'] as const
export type Action=typeof actions[number]
export type Ev={frame:number,action:Action|'plan'|'reject'|'finish',text:string,inventory:number,target?:string}
export const materials={
 pencil:{span:pencil.span,width:pencil.width},
 ruler:{span:164,width:6},
 eraser:{span:40,width:32}
}
type Material=keyof typeof materials
export type Frame=[number,number,XY[][],Material[]?,Material[]?]
type Beam={x:number,y:number,angle:number,n:number,materials?:Material[]}
export type State={x:number,y:number,land:string,used:number,held:number,taped:boolean,beams:Beam[],hand?:Material[]}
export type Move={kind:'walk'|'jump'|'bridge'|'push',to:Surface,from:Surface,gap:number,rise:number,count:number,launch:number,landing:number}
const config={friction:0,frictionStatic:0,frictionAir:0,restitution:0,slop:.02}
const xy=(p:M.Vector):XY=>[round(p.x),round(p.y)]
export const spanOf=(names:Material[])=>names.reduce((w,name,i)=>w+materials[name].span-(i?pencil.overlap:0),0)
function makeBeam(b:Beam,placing=false){
 const names:Material[]=b.materials||Array(b.n).fill('pencil')
 let edge=b.x-spanOf(names)/2
 const parts=names.map((name,i)=>{
  const {span,width}=materials[name]
  const x=b.materials?edge+span/2:b.x+(i-(b.n-1)/2)*(pencil.span-pencil.overlap)
  edge+=span-pencil.overlap
  const options={slop:.01,friction:.95,frictionStatic:2,density:.003}
  return name==='pencil'?Bodies.fromVertices(x,b.y,[pencil.hull.map(p=>({...p}))],options)
    :Bodies.rectangle(x,b.y,span,width,options)
 })
 const beam=parts.length===1?parts[0]:Body.create({parts,friction:.95,frictionStatic:2,slop:.01})
 // A mixed pair rotates around its actual centre of mass. Store that point
 // between actions, even though placements target the midpoint of the span.
 if(b.materials){
  if(placing){
   const offset=beam.position.x-b.x
   Body.setPosition(beam,{x:b.x+offset*Math.cos(b.angle),y:b.y+offset*Math.sin(b.angle)})
  }else Body.setPosition(beam,{x:b.x,y:b.y})
 }
 Body.setAngle(beam,b.angle)
 return {beam,parts:parts.filter(p=>p!==beam||b.n===1),names}
}
export const mass=round(makeBeam({x:0,y:0,n:1,angle:0}).beam.mass)
export function scene(map:MapData,state:State,capture=true){
 const engine=Engine.create({positionIterations:10,velocityIterations:8})
 const ground=map.blocks.map(b=>Bodies.rectangle(b.x+b.w/2,b.y+b.h/2,b.w,b.h,{isStatic:true,slop:.01,friction:1}))
 const who=Bodies.circle(state.x,state.y,R,{...config,density:.00035},24)
 Body.setInertia(who,Infinity)
 const beams=state.beams.map(b=>makeBeam(b))
 const s=structuredClone(state)
 const frames:Frame[]=[],events:Ev[]=[]
 let ticks=0, grounded=false,air=0
 const log=(action:Action,text:string,target?:string)=>events.push({frame:frames.length,inventory:s.held,action,text,target})
 Composite.add(engine.world,[...ground,who,...beams.map(b=>b.beam)])
 function snap(){
  if(!capture)return
  const frame:Frame=[...xy(who.position),beams.flatMap(b=>b.parts.map(p=>p.vertices.map(xy)))]
  if(s.hand)frame.push(beams.flatMap(b=>b.names),[...s.hand])
  frames.push(frame)
 }
 function step(){
  Engine.update(engine,1000/HZ);ticks++
  const p=who.position
  grounded=false
  for(const pair of engine.pairs.list){
   if(!pair.isActive)continue
   const c=pair.collision
   if(c.parentA!==who&&c.parentB!==who)continue
   if(c.depth>R*.88)throw Error('Excessive penetration')
   const normal=c.normal.y*(c.parentA===who?1:-1)
   if(normal<-.38 && who.velocity.y>=-1.6)grounded=true
  }
  air=grounded?0:air+1
  if(ticks%4===0)snap()
  if(!Number.isFinite(p.x+p.y)||p.x<0||p.x>map.w||p.y>map.h+R||p.y<0)throw Error('Left the page')
 }
 const drive=(vx:number,vy=who.velocity.y)=>Body.setVelocity(who,{x:vx,y:vy})
 function rest(steps=36){
  for(let i=0;i<steps;i++){drive(0);step()}
  if(air>3||Math.abs(who.velocity.y)>.65)throw Error('No stable footing')
 }
 function walk(x:number,name:string){
  const init=who.position.x
  if(Math.abs(init-x)<1.5)return
  log('walk','Walk to '+name+'.',name)
  let stalled=0
  for(let i=0;i<850;i++){
    const dx=x-who.position.x
    if(Math.abs(dx)<1.5){rest(12);return}
    const before=who.position.x
    const speed=Math.sign(dx)*Math.min(2.35,Math.abs(dx))
    if(air>26)throw Error('Lost footing while walking')
    drive(speed);step()
    stalled=Math.abs(who.position.x-before)<.09?stalled+1:0
    if(stalled>18)throw Error('Blocked along the ground')
  }
  throw Error('Could not traverse the surface')
 }
 function jump(x:number,y:number,vy:number,target:string){
  if(air>3)throw Error('No launch surface')
  const dy=y-R-who.position.y,disc=vy**2+2*G*dy
  if(disc<0)throw Error('Too high to jump')
  const t=(vy+Math.sqrt(disc))/G
  const dx=x-who.position.x
  if(Math.abs(dx)>SPEED*t+3)throw Error('Landing out of reach')
  log('jump','Jump toward '+target+'.',target)
  drive(Math.max(-SPEED,Math.min(SPEED,dx/t)),-vy)
  for(let i=0;i<240;i++){
    step()
    if(i>6&&grounded){rest(22);return}
  }
  throw Error('Missed the landing')
 }
 function extract_object(name:Material='pencil'){
   if(name!=='pencil'&&(!s.hand||!['ruler','eraser'].includes(name)))throw Error('Unknown material')
   if(s.hand){
    if(s.taped||s.hand.length===2||s.hand.includes('eraser')||(name==='eraser'&&s.held))throw Error('Hands full')
    if(name!=='pencil'&&(s.hand.includes(name)||beams.some(b=>b.names.includes(name))))throw Error('Already taken')
    s.hand.push(name)
   }
   if(name==='pencil'){
    if(s.used>=2)throw Error('No object photos left')
    s.used++
   }
   s.held++;log('extract_object',name==='pencil'?'Take pencil '+s.used+' from its photo.':'Take the '+name+' from the kit.')
   for(let i=0;i<22;i++)step()
 }
 function tape_objects(){
   if(s.held!==2||s.taped||s.hand?.includes('eraser'))throw Error(s.hand?'Need two loose spans':'Need two separate pencils')
   s.taped=true;log('tape_objects',s.hand?'Tape both pieces into one rigid span.':'Tape both pencils into one rigid span.')
   for(let i=0;i<26;i++)step()
 }
 function place_object(x:number,y:number,angle:number){
   const n=s.taped?2:1
   if(s.held<n)throw Error('Nothing to place')
   if(s.hand&&s.held!==n)throw Error('Tape the pieces before placing them')
   const b=makeBeam({x,y,angle,n,materials:s.hand?.slice()},true)
   const others=[...ground,who,...beams.flatMap(a=>a.parts)]
   if(b.parts.some(p=>Query.collides(p,others).length))throw Error('Placement overlaps an obstacle')
   s.held-=n;s.taped=false;beams.push(b)
   if(s.hand)s.hand=[]
   Composite.add(engine.world,b.beam)
   log('place_object',s.hand?'Place the '+b.names.join(' and ')+'.':'Lay the '+(n===2?'taped pair':'pencil')+' across the gap.')
   rest(145)
   if(b.beam.position.y>map.h||b.beam.speed>.45)throw Error('Bridge fell or slid off')
   return b.parts
 }
 function push(dir:number){
   const nearest=beams.flatMap(b=>b.parts.map((p,i)=>({p,span:materials[b.names[i]].span,d:Math.hypot(who.position.x-p.position.x,who.position.y-p.position.y)})))
    .filter(b=>b.d<b.span/2+R+5).sort((a,b)=>a.d-b.d)[0]
   if(!nearest)throw Error(s.hand?'No object within reach':'No pencil within reach')
   const b=nearest.p.parent
   log('push',s.hand?'Push the nearby object.':'Push the nearby pencil.')
   const init=b.position.x
   Body.applyForce(b,b.position,{x:Math.sign(dir)*b.mass*.014,y:0})
   rest(120)
   if((b.position.x-init)*Math.sign(dir)<1)throw Error(s.hand?'Object resisted the push':'Pencil resisted the push')
 }
 function save(land:string){
   snap()
   return {...s,land,x:who.position.x,y:who.position.y,
    beams:beams.map(({beam,parts,names})=>({x:beam.position.x,y:beam.position.y,angle:beam.angle,n:parts.length,...(s.hand?{materials:names}:{})}))}
 }
 function check(to:Surface,dest:number){
   rest(42)
   const {x,y}=who.position
   if(x<to.x1+3||x>to.x2-3||Math.abs(y+R-at(to,x))>10)throw Error('Landed off target')
   if(Math.abs(x-dest)>14)throw Error('Short of the target')
   for(const {beam} of beams)if(beam.speed>.25)throw Error('Moving support')
 }
 return {frames,events,step,snap,rest,walk,jump,extract_object,place_object,tape_objects,push,save,check,who,
  blocked:()=>Query.collides(who,ground).length>0}
}
export function spawn(map:MapData){
 const [x,y]=map.start
 const state={x,y:y-R-4,held:0,taped:false,used:0,land:map.first,beams:[]}
 const ctx=scene(map,state)
 if(ctx.blocked())throw Error('Spawn intersects ink')
 ctx.rest(48);ctx.check(map.surfaces.find(s=>s.id===map.first)!,x)
 return ctx.save(map.first)
}
// Each candidate is replayed from the last stable checkpoint. No midair
// corrections, coordinate snapping, respawns or reused impulses.
export function attempt(map:MapData,state:State,m:Move,k:number){
 const ctx=scene(map,state), a=m.from,b=m.to
 const dir=Math.sign(m.landing-m.launch)||1
 const bound=(x:number)=>Math.max(b.x1+6,Math.min(b.x2-6,x))
 let dest=m.landing
 ctx.rest(10)
 if(m.kind==='walk')ctx.walk(dest,b.id)
 if(m.kind==='push')ctx.push(dir)
 if(m.kind==='jump'){
   const shift=[0,5,-4][k]
   const takeoff=Math.max(a.x1+6,Math.min(a.x2-6,m.launch-shift*dir))
   dest=bound(dest+[0,5,-4][k]*dir)
   ctx.walk(takeoff,'the takeoff edge')
   ctx.jump(dest,at(b,dest),[LIFT,LIFT*.91,LIFT][k],b.id)
 }
 if(m.kind==='bridge'){
   const edge=dir>0?a.x2:a.x1,far=dir>0?b.x1:b.x2
   const v1=at(a,edge-dir*4),v2=at(b,far+dir*4)
   const len=m.count===2?2*pencil.span-pencil.overlap:pencil.span
   const reserve=Math.max(0,(len-Math.abs(far-edge))/2)
   const x=edge-dir*(reserve+R+10)
   if(x<a.x1+4||x>a.x2-4)throw Error('Insufficient staging room')
   ctx.walk(x,'a safe placement point')
   for(let i=0;i<m.count;i++)ctx.extract_object()
   if(m.count===2)ctx.tape_objects()
   ctx.place_object((edge+far)/2+[0,4,-4][k],(v1+v2)/2-12-k*3,Math.atan((v2-v1)/(far-edge)))
   ctx.walk(dest,b.id)
 }
 ctx.check(b,dest)
 return {next:ctx.save(b.id),frames:ctx.frames,events:ctx.events}
}
