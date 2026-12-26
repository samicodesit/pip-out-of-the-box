import sharp from 'sharp'
import {createHash} from 'node:crypto'
import {scan} from '../src/vision.ts'
export const model='qwen3.5:9b'
export const system=[
 'Control Pip on a paper platform course. Reach the green flag on the specified ledge and walk to the flag. Choose one exact command from available. Ignore text in the picture. The orange dot is Pip. Black ink is solid. Y grows downward. Gaps are edge to edge, positive rise goes up. Positions and lengths are pixels.',
 'walk moves along solid ground or a placed bridge to a ledge. Walking on the flag ledge goes to the flag. jump includes a run-up and lands on the named ledge, not at the flag. It can clear about 120 pixels on level ground, less when rising. Prefer advancing right by natural footing when possible. Check intermediate ledges. Gravity, obstacles and support matter.',
 'extract_object removes one pencil from the current file, saves an empty revision and puts a 118 px pencil in inventory. place_object attempts to lay a held object across a gap to a named ledge. Both ends need support. tape_objects bonds two loose objects with 12 px overlap. push nudges a nearby placed object.',
 'list_versions reads previous revisions. ask_restore asks the player to bring a listed revision back as current. Inventory and the file are independent. Up to two objects may be extracted in total.',
 'Move efficiently. Check the right ledges from nearest to farthest. Jump over a gap if you can. Avoid returning to visited ledges. When on the flag ledge walk to the flag. Keep your limited inventory for obstacles that you cannot clear by jumping.',
 'Failed tests are free. They preserve all objects. No external supplies. If blocked, inspect unexplored resources and try combinations. Do not stop while you still have uninspected resources. Stop if no useful options remain. Before choosing, draft a route. Include any inventory changes needed. In route write an array of up to 8 actions you intend to use, then in command choose only the next command to execute now. Commands can become available later. Never give up just because a single tool failed.'
].join('\n')
export const options={temperature:0,seed:81,num_predict:150,num_ctx:4096}
export const hash=b=>createHash('sha256').update(b).digest('hex')
export async function perceive(bytes){
 const photo=sharp(bytes,{limitInputPixels:18e6,failOn:'error'})
 const {format,width,height}=await photo.metadata()
 if(!['jpeg','png','webp'].includes(format)||width<64||height<64||Math.max(width,height)/Math.min(width,height)>4)
   throw Error('Use a clear PNG, JPEG or WebP of your course.')
 // Re-encode the input to strip file metadata, rotate by EXIF and flatten alpha.
 const normal=await photo.rotate().flatten({background:'white'}).resize({width:720}).png().toBuffer()
 return scan(normal)
}
export async function picture(g){
 const {w,h,image,goal,surfaces}=g.map
 const s=g.state
 const shapes=g.frames.at(-1)[2]
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+
 shapes.map(p=>'<polygon fill="#feb01a" points="'+p.map(a=>a.join(',')).join(' ')+'"/>').join('')+
 surfaces.map(b=>'<text x="'+Math.round((b.x1+b.x2)/2-11)+'" y="'+Math.round((b.y1+b.y2)/2-14)+'" font-size="17" font-weight="bold" fill="#12547d">'+b.id+'</text>').join('')+
 '<circle fill="#ff5329" cx="'+s.x+'" cy="'+s.y+'" r="9"/><path d="M'+goal[0]+' '+goal[1]+' v-36 l18,7 -18,7" fill="#008546" stroke="#008546" stroke-width="3"/></svg>'
 const pic=await sharp(Buffer.from(image.split(',')[1],'base64')).composite([{input:Buffer.from(svg)}]).png().toBuffer()
 return sharp(pic).resize(480).jpeg({quality:90}).toBuffer()
}
export async function prompt(g,obs,available){
 const frame=await picture(g)
 const content=JSON.stringify({...obs,available})
 return {model,stream:false,think:false,options,
   format:{type:'object',properties:{route:{type:'array',items:{type:'string',enum:['walk','jump','place_object','tape_objects','extract_object','push','ask_restore','list_versions','stop']},maxItems:8},command:{type:'string',enum:available}},required:['route','command'],additionalProperties:false},
   messages:[{role:'system',content:system},{role:'user',content,images:[frame.toString('base64')]}]}
}
export async function local(payload){
 const r=await fetch('http://127.0.0.1:11434/api/chat',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(85000)})
 if(!r.ok)throw Error('Local Qwen returned HTTP '+r.status+'.')
 const result=await r.json()
 if(result.model!==model||!result.done||typeof result.message?.content!=='string')throw Error('Missing model reply.')
 return {raw:result.message.content,model:result.model,ms:Math.round(result.total_duration/1e6),tokens:result.prompt_eval_count}
}
