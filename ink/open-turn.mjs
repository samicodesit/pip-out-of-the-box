import {start,advance} from './agent.mjs'
import {vocabulary,LIMIT} from './world.mjs'
import {broad} from './wide.mjs'
import {local,hash} from './model.mjs'
const unavailable=(cmd,g)=>{
 if(cmd==='tape_objects')return g.state.taped?'Already joined.':'Need two loose objects. You have '+g.state.held+'.'
 if(cmd==='ask_restore')return g.declined?'The player declined.':'Only earlier revisions you have seen are restorable.'
 if(cmd==='extract_object')return 'No object in current photo or no more space.'
 if(cmd==='list_versions')return 'You already know what earlier revisions contain.'
 if(cmd.startsWith('place_object')&&!g.state.held)return 'Empty bag.'
 if(cmd.startsWith('push')&&!g.state.beams.length)return 'No placed objects.'
 return 'This move is unavailable or already tested.'
}
export async function broadTurn(g,api,{infer=local,approval}={}){
 if(g.stage==='waiting')return advance(g,api,{approval})
 if(g.stage!=='thinking')return g
 if(g.decisions>=LIMIT){g.stage='stuck';g.reason='Decision limit.';return g}
 const req=await broad(g)
 const ans=await infer(req)
 const cmd=JSON.parse(ans.raw).command
 const offered=req.format.properties.command.enum
 if(!offered.includes(cmd))throw Error('Invalid command')
 const proof={...ans,sent:hash(JSON.stringify(req)),offered}
 if(vocabulary(g).includes(cmd))return advance(g,api,{infer:async()=>proof})
 g.decisions++
 const frame=g.frames.length-1,feedback=unavailable(cmd,g)
 g.steps.push({command:cmd,action:cmd.split(' ')[0],target:cmd.split(' ')[1]||'',frame,end:frame,feedback,accepted:false,proof})
 g.reason=feedback
 if(g.decisions>=LIMIT){g.stage='stuck';g.reason='Decision limit.'}
 return g
}
