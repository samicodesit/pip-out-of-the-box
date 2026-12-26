import {materials} from '../src/physics.ts'

// The photo and its revisions are still the only source of pencils. The
// loose supplies are unique and never require a file operation.
export function stock(g){
 const s=g.state
 if(!s?.hand)return []
 const taken=new Set([...s.hand,...s.beams.flatMap(b=>b.materials)])
 return Object.keys(materials).filter(name=>name==='pencil'
   ?g.rec?.version%2===1&&s.used<2:!taken.has(name))
}

export function extractions(g){
 const s=g.state
 if(s.taped||s.held>=2||s.hand.includes('eraser'))return []
 return stock(g).filter(name=>!s.held||name!=='eraser')
   .map(name=>name==='pencil'?'extract_object':'extract_object '+name)
}

// A step is a jump target calculated from the actual resting pose of its
// moving body. The collision geometry remains entirely in the Matter scene.
export function stepSurface(state){
 if(!state.hand)return
 const b=state.beams.find(b=>b.materials[0]==='eraser')
 if(!b||Math.abs(b.angle)>.34)return
 const {span,width}=materials.eraser
 const cos=Math.cos(b.angle),sin=Math.sin(b.angle)
 const x=b.x+width/2*sin,y=b.y-width/2*cos
 const x1=x-span/2*cos,x2=x+span/2*cos
 const top=dx=>y+dx*sin/cos
 return {id:'E1',x1,x2,y1:top(x1-x),y2:top(x2-x),
   profile:Array.from({length:Math.ceil((x2-x1)/2)},(_,i)=>top(x1+2*i+1-x))}
}
export function withStep(map,state){
 const step=stepSurface(state)
 return step?{...map,surfaces:[...map.surfaces,step]}:map
}
