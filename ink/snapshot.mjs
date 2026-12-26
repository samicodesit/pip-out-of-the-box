import {display} from './agent.mjs'

// A search may reject placements at several ledges in the same turn.
// Only project a failed attempt at the bridge the agent actually plans to use.
export function snapshot(g){
 const data=display(g)
 for(const [i,s] of g.steps.entries()){
   const plan=s.proof?.route?.find(r=>r.command.startsWith('place_object '))
   if(plan?.gap>0&&!plan.height) data.steps[i].bridge={command:plan.command,gap:plan.gap}
   if(g.kit&&plan) data.steps[i].placement={command:plan.command,materials:plan.materials,
     gap:plan.gap,rise:plan.rise,...(plan.height?{height:plan.height}:{length:plan.length})}
 }
 return data
}

export {mismatch} from './ui/measure.mjs'
