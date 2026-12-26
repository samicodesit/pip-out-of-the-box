// Read back the latest drawing run on the dedicated Sprite.
// Only aggregate checksums and game facts are printed. No file or folder IDs.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
const hash=b=>createHash('sha256').update(b).digest('hex')
const base=process.env.BOX_GATEWAY
assert(process.env.BOX_SPIKE_ACCOUNT==='dedicated-test'&&/^http:\/\/sprite\.internal\/v1\/gateway\/box\/[\w-]+$/.test(base))
const home=process.env.INK_STATE||fileURLToPath(new URL('../.state/ink/',import.meta.url))
const db=new DatabaseSync(join(home,'sketch.db'),{readOnly:true})
const row=db.prepare("SELECT data,pdf AS card FROM sketches WHERE mode='Box' ORDER BY updated DESC LIMIT 1").get()
db.close()
assert(row)
const {rec,state,steps,stage,decisions,kit,frames}=JSON.parse(row.data)
const held=state.used
assert.equal(stage,'solved')
const expected=process.argv.includes('--unchanged')?1:4
assert.equal(held,expected===1?0:2)
assert.equal(steps.filter(s=>s.proof).length,decisions)
const trace=steps.map(s=>({command:s.command,success:s.accepted,source:s.proof?.model||'player',options:s.proof?.offered||s.proof?.available,request:s.proof?.sent}))
if(process.argv.includes('--all-tools')){
 const prompts=trace.filter(t=>t.source!=='player')
 assert.equal(prompts[0].options.length,13)
 for(const p of prompts)assert.deepEqual(p.options,prompts[0].options)
}
for(const s of steps)if(s.proof)assert.equal(JSON.parse(s.proof.raw).command,s.command)

assert.equal(rec.version,expected)
async function get(path,raw=false){
 const res=await fetch(base+'/2.0/files/'+path,{redirect:'error',signal:AbortSignal.timeout(20000)})
 assert.equal(res.status,200)
 return raw?Buffer.from(await res.arrayBuffer()):res.json()
}
const meta=await get(rec.file+'?fields=id,parent,file_version,sha1')
const receipt=await get(rec.pdf+'?fields=id,parent,name')
assert(meta.id===rec.file&&receipt.parent.id===meta.parent.id&&meta.parent.id===rec.folder)
assert.equal(receipt.name,'thanks_for_the_pencils.pdf')
const history=await get(rec.file+'/versions?fields=id,sha1')
const timeline=history.entries.reverse().concat(meta.file_version)
assert.equal(timeline.length,expected)
assert.equal(new Set(timeline.map(v=>v.id)).size,expected)
assert(timeline[0].id===rec.original&&timeline.at(-1).id===rec.current)
if(expected===4)assert(timeline[1].id===rec.cut)
const versions=[]
for(const [i,v] of timeline.entries()){
 const bytes=await get(rec.file+'/content'+(i===expected-1?'':'?version='+v.id),true)
 assert(bytes.equals(readFileSync(new URL(i%2?'../evidence/v2.jpg':'../fixtures/Unsharpened_Pencil.jpg',import.meta.url))))
 versions.push({version:i+1,bytes:bytes.length,sha256:hash(bytes)})
}
const pdf=await get(rec.pdf+'/content',true)
assert(pdf.equals(row.card))
const playableMeta=await get(rec.playable+'?fields=id,parent,name')
assert.equal(playableMeta.parent.id,meta.parent.id)
assert.equal(playableMeta.name,'Play Pip.html')
const buf=await get(rec.playable+'/content',true)
assert.equal(hash(buf),rec.gameSha256)
assert(!buf.includes('sprite.internal')&&!buf.includes('BOX_GATEWAY'))
const playable={sha256:hash(buf),bytes:buf.length}
console.log(JSON.stringify({kit:!!kit,materials:frames.at(-1)?.[3],playable,utc:new Date().toISOString(),extractions:held,decisions,trace,oneFile:true,versions,sameFolder:true,pdfBytes:pdf.length,pdfSha256:hash(pdf)},null,2))
