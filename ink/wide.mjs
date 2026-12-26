import {local,options,model,hash,picture} from './model.mjs'
import {observation} from './world.mjs'
export async function broad(g){
 const s=observation(g)
 const all=['ask_restore','extract_object','list_versions','push left','push right','tape_objects','stop',...g.map.surfaces.flatMap(s=>['walk '+s.id,'jump '+s.id,'place_object '+s.id])]
 const facts=[
 'Reach the flag on '+s.flag[0]+'. You stand on '+s.on+'.',
 ...s.ledges.filter(l=>l.side).map(l=>l.id+' is '+l.side+' with a gap of '+l.gap+' px, rise '+l.rise+' px.'),
 'Bag: '+(g.state.taped?'two pencils taped together, length 224 px':g.state.held+' individual pencils, 118 px each')+'. Already placed: '+g.state.beams.length+' bridges.',
 'pencil.jpg, current revision '+g.rec.version+' contains '+(g.rec.version%2?'a 118px pencil':'a hole, no pencil')+'. Older revisions: '+(g.listed?'v1 contains a pencil':g.rec.version>1?'unknown':'none')+'.',
 'Your actions so far: '+s.prior.map(p=>p.join(' -> ')).join('; '),
 'Command reference:',
 'walk Lx = walk on solid ground or an installed bridge to Lx. Walk on the final ledge to finish.',
 'jump Lx = jump to Lx. Maximum range 120 px. Includes run up.',
 'list_versions = find what is in previous revisions of the file.',
 'ask_restore = request a prior version found by list_versions. Only the file changes.',
 'extract_object = if the current photo contains an object, transfer it to your bag. Leave a hole in a new revision.',
 'tape_objects = join two individual objects in your bag, overlap 12 px.',
 'place_object Lx = bridge to Lx using one object in your bag. Length must exceed gap. On failure it returns to your bag.',
 'push left / push right = nudge a placed bridge. stop = quit.',
 'Select one useful command. Do not retry failed actions. If something is missing, find it. Never assume you possess something absent from the bag. Jump to the next ledge if within reach. If the bridge is in place walk across.'
 ]
 return {model,think:false,stream:false,options:{...options,num_predict:64},format:{type:'object',properties:{command:{type:'string',enum:all}},required:['command'],additionalProperties:false},messages:[{role:'system',content:'Play this platform game. Always return a JSON command.'},{role:'user',content:facts.join('\n')}]}
}
