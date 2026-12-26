import {LIMIT,init,won,simulateAction,observation,vocabulary,transition} from './world.mjs'
import {perceive,prompt,local,hash} from './model.mjs'
import {readFileSync as read} from 'node:fs'
const pencil=read(new URL('../fixtures/Unsharpened_Pencil.jpg',import.meta.url))
const cutout=read(new URL('../evidence/v2.jpg',import.meta.url))
export async function start(bytes,api){
 const map=await perceive(bytes)
 const g={map,stage:'thinking',reason:'Reading the drawing.',steps:[],frames:[],tried:[],transitions:[],decisions:0,listed:false,declined:false,rec:null}
 try{g.state=init(map)}
 catch(e){g.stage='invalid';g.reason=e.message;return g}
 g.frames.push([g.state.x,g.state.y,[]])
 g.rec=await api.create(pencil)
 return g
}
export function display(g){
 const {stage,reason,map,frames,steps,state,rec}=g
 const {w,h,start,goal,surfaces,image}=map
 return {stage,reason,image,w,h,start,goal,surfaces:surfaces.map(({profile,...s})=>s),frames,
   steps:steps.map(({proof,...s})=>s),held:state?.held||0,version:rec?.version||0,card:!!rec?.pdf}
}
function record(g,command,accepted,feedback,proof,frames=[]){
 const [action,target='']=command.split(' ')
 const frame=g.frames.length-1
 g.frames.push(...frames)
 g.steps.push({action,target,command,accepted,feedback,proof,frame,end:g.frames.length-1})
 g.reason=feedback
}
export async function advance(g,api,{infer=local,approval=null}={}){
 if(g.stage==='waiting'){
   if(!['yes','no'].includes(approval))throw Error('Please approve or decline the restore.')
   if(approval==='yes'){
     await api.restore(g.rec)
     if(!(await api.inspect(g.rec)).restored||g.rec.version!==3)throw Error('The saved original could not be verified.')
     record(g,'human',true,'Restored the original photo as v3. Inventory unchanged.')
   }else{
     g.declined=true;record(g,'human',false,'Restore declined. The cutout stays current.')
   }
   g.stage='thinking'
   return g
 }
 if(g.stage!=='thinking')return g
 if(g.decisions>=LIMIT){g.stage='stuck';g.reason='Reached the decision limit.';return g}
 const available=vocabulary(g)
 const request=await prompt(g,observation(g),available)
 const answer=await infer(request)
 const proof={...answer,request:hash(JSON.stringify(request)),available}
 const cmd=JSON.parse(answer.raw).command
 if(!available.includes(cmd))throw Error('The model returned an unavailable command.')
 g.decisions++
 g.tried.push(cmd)
 if(cmd==='list_versions'){
   const data=await api.inspect(g.rec)
   g.listed=!!data.available
   record(g,cmd,true,g.listed?'Found v1 with the pencil in file history.':'No earlier pencil photo available.',proof)
 }else if(cmd==='ask_restore'){
   g.stage='waiting'
   record(g,cmd,true,'May I restore the pencil photo from v1?',proof)
 }else if(cmd==='stop'){
   g.stage='stuck';record(g,cmd,false,'Pip stopped before reaching the flag.',proof)
 }else{
   const r=simulateAction(g.map,g.state,cmd)
   if(r.accepted){
     if(cmd==='extract_object'){
       await api.extract(g.rec,cutout)
       g.listed=false
     }
     if(cmd.startsWith('walk ')||cmd.startsWith('jump '))g.transitions.push(transition(g,cmd))
     if(g.state.land!==r.next.land||cmd.startsWith('place_object')||cmd.startsWith('push'))g.tried=[]
     if(cmd==='extract_object'||cmd==='tape_objects')g.tried=g.tried.filter(k=>!k.startsWith('place_object')&&!['extract_object','list_versions'].includes(k))
     g.state=r.next
   }
   record(g,cmd,r.accepted,r.feedback,{...proof,trials:r.trials,errors:r.errors},r.frames)
   if(r.accepted&&won(g.map,g.state)){
     g.stage='solved';g.reason='Stable at the flag.'
   }
 }
 if(g.decisions>=LIMIT&&g.stage==='thinking'){g.stage='stuck';g.reason='Reached the decision limit.'}
 return g
}
export async function run(bytes,api,opts={}){
 const g=await start(bytes,api)
 while(['thinking','waiting'].includes(g.stage)){
   try{await advance(g,api,{infer:opts.infer,approval:g.stage==='waiting'?(opts.approval||'yes'):null})}
   catch(e){g.stage='error';g.reason=e.message;break}
   opts.observe?.(g.steps.at(-1))
 }
 return g
}
