// A copy can only contain the already rendered game. No storage record,
// session, prompts, upload metadata or remote identifiers are exported.
import {readFileSync as file,writeFileSync as write} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {snapshot as display} from './snapshot.mjs'

const filename='Play Pip.html'
const slot='window.PIP_RECORD=null;'
function check(value){
 if(!value)throw Error('Playable file verification failed.')
}
const sha=b=>createHash('sha256').update(b).digest('hex')
export function seal(template,g,mode){
 const data=display(g)
 check(data.stage==='solved'&&template.split(slot).length===2)
 check(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data.image))
 check(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(g.original))
 const record={...data,...(g.edit?{edit:g.edit}:{}),original:g.original,storage:mode,planner:g.planner}
 const json=JSON.stringify(record).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
 return Buffer.from(template.replace(slot,()=>('window.PIP_RECORD='+json+';')))
}
export async function keep(data,rec,base,dir){
 if(!base){
   check(/^[0-9a-f-]{36}$/.test(rec.folder))
   const path=join(dir,rec.folder,filename)
   write(path,data,{flag:'wx'})
   const verified=file(path)
   check(data.equals(verified))
   return verified
 }
 check(/^http:\/\/sprite\.internal\/v1\/gateway\/box\/[\w-]+$/.test(base)&&/^\d+$/.test(rec.folder))
 const req=async (path,options={})=>{
   const r=await fetch(base+path,{...options,signal:AbortSignal.timeout(25000),redirect:'error'})
   if(!r.ok)throw Error('Box HTTP '+r.status)
   return r
 }
 const body=new FormData()
 body.append('attributes',JSON.stringify({name:filename,parent:{id:rec.folder}}))
 body.append('file',new Blob([data],{type:'text/html'}),filename)
 const added=await (await req('/upload/files/content',{method:'POST',body})).json()
 check(added.entries?.length===1)
 const id=added.entries[0].id
 check(/^\d+$/.test(id))
 const path='/2.0/files/'+id
 const meta=await (await req(path+'?fields=name,parent,size')).json()
 check(meta.name===filename&&meta.parent?.id===rec.folder&&meta.size===data.length)
 const verified=Buffer.from(await (await req(path+'/content')).arrayBuffer())
 check(data.equals(verified))
 rec.playable=id
 rec.gameSha256=sha(verified)
 return verified
}
