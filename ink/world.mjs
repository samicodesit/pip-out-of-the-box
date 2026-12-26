import {spawn,scene,mass,SPEED,LIFT,G,materials,spanOf} from '../src/physics.ts'
import {withStep,stepSurface,stock,extractions} from './kit.mjs'
import Matter from 'matter-js'
import {at,R,pencil,round} from '../src/vision.ts'
export const LIMIT=18
export const ORANGE='#ff5329'
export const item={length:pencil.span,width:pencil.width,mass}
const clamp=(x,low,high)=>Math.max(low,Math.min(x,high))
const point=(s,x)=>clamp(x,s.x1+8,s.x2-8)
const byId=(m,id)=>m.surfaces.find(s=>s.id===id)
const side=(a,b)=>b.x1>=a.x2?1:b.x2<=a.x1?-1:Math.sign(b.x2+b.x1-a.x2-a.x1)||1
function geometry(a,b){
 const d=side(a,b)
 const near=d>0?a.x2:a.x1,far=d>0?b.x1:b.x2
 const floor1=at(a,near-d*5),floor2=at(b,far+d*5)
 return {d,near,far,floor1,floor2,gap:(far-near)*d,rise:floor1-floor2}
}
export function ledges(map,s){
 map=withStep(map,s)
 const a=byId(map,s.land)
 return map.surfaces.map(b=>{
   const {gap,rise,d}=geometry(a,b)
   return {id:b.id,left:[b.x1,b.y1],right:[b.x2,b.y2],...(a===b?{}:{side:d>0?'right':'left',gap:Math.max(gap,0),rise})}
 })
}
export function init(map){
 if(map.error)throw Error(map.error)
 if(map.surfaces.length>28||map.blocks.length>2100)throw Error('Too much ink. Use a simple course on plain white paper.')
 return spawn(map)
}
export function won(map,s){
 return s.land===map.last&&Math.abs(s.x-map.goal[0])<=6&&Math.abs(s.y+R-map.goal[1])<=10
}
// Slow on raised lips so horizontal motion cannot launch the ball off a beam.
// Only Matter supplies vertical motion and surface contacts.
function traverse(c,s,map,x){
 const surface=byId(map,s.land)
 let stalled=0
 const ends=s.beams.flatMap(b=>{
   const r=(b.materials?spanOf(b.materials)/2:b.n===2?112:59)*Math.cos(b.angle)
   return [b.x-r,b.x+r]
 })
 for(let i=0;i<980;i++){
   const before=c.who.position.x,dx=x-before
   if(Math.abs(dx)<1.2){c.rest(15);return}
   // When the ink drops sharply, slow down on the approach and descent.
   // Gravity and Matter contacts still supply all vertical motion.
   const dir=Math.sign(dx)
   const start=before-3*dir,finish=before+10*dir
   const descent=at(surface,finish)-at(surface,start)
   const cap=Math.min(ends.some(e=>Math.abs(before-e)<15)?1.05:2.22,descent>=8 ? .85 : 2.22)
   const vx=Math.sign(dx)*Math.min(cap,Math.abs(dx))
   Matter.Body.setVelocity(c.who,{x:vx,y:c.who.velocity.y})
   c.step()
   if(c.who.velocity.y>4.5)throw Error('Lost footing while walking')
   stalled=Math.abs(c.who.position.x-before)<.09?stalled+1:0
   if(stalled>18)throw Error('Blocked along the ground')
 }
 throw Error('Could not traverse the surface')
}
function physical(map,s,act,id,v,capture){
 const a=byId(map,s.land),b=byId(map,id)||a
 const {d,near,far,floor1,floor2,gap}=geometry(a,b)
 const step=s.hand?.[0]==='eraser'
 const c=scene(map,s,capture)
 let dest=s.x,land=a
 c.rest(10)
 if(act==='walk'){
   land=b
   dest=b.id===map.last?map.goal[0]:point(b,d>0?b.x1+15:b.x2-15)
   if(b===a&&a.id!==map.last)dest=a.x2-12
   traverse(c,s,map,dest)
 }else if(act==='jump'){
   land=b
   // Three takeoff / arc variants to the exact same target, never a different ledge.
   const margin=[12,8,18][v]
   dest=point(b,far+d*margin)
   if(b===a)dest=map.goal[0]
   const takeoff=point(a,dest-d*Math.max([53,34,72][v],gap+2*margin))
   traverse(c,s,map,takeoff)
   const dx=Math.abs(dest-c.who.position.x),dy=at(b,dest)-R-c.who.position.y
   const t=Math.max(1,dx/SPEED+.6,Math.sqrt(Math.max(0,-2*dy/G))+.35)
   const minLift=G*t/2-dy/t
   const vy=clamp(v===0?Math.max(minLift+.55,4.55):v===1?Math.max(minLift+.06,2.1):LIFT,1.3,LIFT)
   c.jump(dest,at(b,dest),vy,b.id)
 }else if(act==='place_object'&&step){
   // Stage on the current ledge, set the block down and stay clear. Getting
   // onto the new surface needs a separate, physically successful jump.
   const {span,width}=materials.eraser
   const x=near-d*(span/2+2+v*6),y=at(a,x)
   dest=x-d*(span/2+R+8)
   if(dest<a.x1+4||dest>a.x2-4)throw Error('No room for a step here')
   traverse(c,s,map,dest)
   c.place_object(x,y-width/2-6-v*2,0)
   const block=c.save(a.id).beams.at(-1)
   if(Math.abs(block.x-x)>span/4||Math.abs(block.y+width/2-y)>8||Math.abs(block.angle)>.34)
     throw Error('The step needs a stable base')
 }else if(act==='place_object'){
   if(gap<=0)throw Error('No open gap to this ledge')
   const len=s.hand?spanOf(s.hand):s.taped?pencil.span*2-pencil.overlap:pencil.span
   const over=Math.max(0,(len-gap)/2)
   dest=near-d*(over+R+10)
   if(dest<a.x1+4||dest>a.x2-4)throw Error('No room to stand clear of the placement')
   traverse(c,s,map,dest)
   const parts=c.place_object((near+far)/2+[0,4,-4][v],(floor1+floor2)/2-12-v*4,Math.atan((floor2-floor1)/(far-near)))
   const check=c.save(a.id).beams.at(-1)
   const reach=len*Math.abs(Math.cos(check.angle))/2
   const xs=s.hand?parts.flatMap(p=>p.vertices.map(v=>v.x)):[check.x-reach,check.x+reach]
   if(Math.min(...xs)>Math.min(near,far)||Math.max(...xs)<Math.max(near,far)||check.y>Math.max(floor1,floor2)+5)throw Error('Both ends need support')
 }else if(act==='extract_object')c.extract_object(id)
 else if(act==='tape_objects')c.tape_objects()
 else if(act==='push')c.push(id==='left'?-1:1)
 else throw Error('Unknown physical action')
 c.check(land,dest)
 const next=c.save(land.id)
 if(s.hand&&land.id==='E1'){
   const base=stepSurface(next)
   if(!base||next.x<base.x1||next.x>base.x2||Math.abs(next.y+R-at(base,next.x))>3)
     throw Error('Lost footing on the eraser')
 }
 return {next,frames:c.frames}
}
export function simulateAction(map,s,command,capture=true){
 map=withStep(map,s)
 const [action,target]=command.split(' ')
 const tries=['jump','place_object'].includes(action)?3:1
 const errors=[]
 for(let v=0;v<tries;v++){
   try{
     const r=physical(map,s,action,target,v,capture)
     const txt={
       walk:'Walked to '+target,jump:'Landed on '+target,
       extract_object:'Took a '+pencil.span+' px pencil. The photo now has a hole',
       tape_objects:'Joined the pencils. The taped span is '+(2*pencil.span-pencil.overlap)+' px',
       place_object:'Placed a bridge to '+target+'. Still on '+s.land,
       push:'Shifted the nearby pencil'
     }
     if(s.hand){
       if(target&&action==='extract_object')txt.extract_object='Took the '+target+' from the kit'
       if(action==='tape_objects'&&s.hand.includes('ruler'))txt.tape_objects='Joined the '+s.hand.join(' and ')+'. The taped span is '+spanOf(s.hand)+' px'
       if(action==='place_object'){
         const name=s.hand[0]==='eraser'?'eraser':s.hand.length===2&&!s.hand.includes('ruler')?'taped pencil':s.hand.join(' and ')
         txt.place_object=name==='eraser'?'Placed the eraser step on '+s.land+' toward '+target:'Placed a '+name+' bridge to '+target
       }
       txt.push='Shifted the nearby object'
     }
     return {...r,accepted:true,feedback:txt[action]+'.',trials:v+1,errors}
   }catch(e){errors.push(e.message)}
 }
 return {accepted:false,frames:[],next:s,feedback:errors[0]+'.',trials:tries,errors}
}
export function observation(g){
 const s=g.state,m=g.map
 return {
  flag:[m.last,...m.goal],on:s.land,center:[round(s.x),round(s.y)],ledges:ledges(m,s),
  inventory:{loosePencils:s.taped?0:s.hand?s.hand.filter(name=>name==='pencil').length:s.held,
   tapedLength:s.taped?(s.hand?spanOf(s.hand):pencil.span*2-pencil.overlap):0,placed:s.beams.map(b=>[round(b.x),round(b.y),b.n]),
   ...(s.hand?{hand:s.hand,stock:stock(g),materials}:{})},
  file:{name:'pencil.jpg',revision:g.rec.version,now:g.rec.version%2?item:'empty cutout',earlier:g.listed?'v1 contains original pencil':g.rec.version===1?'none':'uninspected'},
  prior:g.steps.slice(-12).map(k=>[k.command,k.feedback]),remaining:LIMIT-g.decisions,
  tools:{walk:'follow ground to target or flag',jump:'leap onto ledge',extract_object:'take an object from a photo',place_object:'span gap with inventory',tape_objects:'combine two loose objects',push:'shift placed object',list_versions:'inspect historical file contents',ask_restore:'request a prior file revision',stop:'end run as a failure'}
 }
}
// Avoid cycling back to ledges already left. No physics previews, route sorting or default action.
export function vocabulary(g){
 const s=g.state
 const list=[]
 for(const b of withStep(g.map,s).surfaces){
   if(g.transitions.some(key=>key.startsWith(b.id+'/'))&&b.id!==s.land)continue
   list.push('walk '+b.id)
   if(b.id!==s.land||b.id===g.map.last)list.push('jump '+b.id)
   if(s.held&&b.id!==s.land&&(!s.hand||s.held===1||s.taped))list.push('place_object '+b.id)
 }
 if(s.beams.length)list.push('push left','push right')
 if(s.hand)list.push(...extractions(g))
 else if(g.rec.version%2&&s.used<2)list.push('extract_object')
 if(!s.taped&&s.held===2)list.push('tape_objects')
 if(!g.listed)list.push('list_versions')
 if(g.listed&&!g.declined&&g.rec.version===2)list.push('ask_restore')
 return list.filter(x=>!g.tried.includes(x)&&!g.transitions.includes(transition(g,x))).concat('stop')
}
export function transition(g,cmd){
 return [g.state.land,g.state.beams.length,cmd].join('/')
}
