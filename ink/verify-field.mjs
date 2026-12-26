// Reproduce in a disposable space. The sealed observations are read-only.
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {readFileSync as file,copyFileSync,mkdirSync,cpSync,rmSync,mkdtempSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../',import.meta.url))
const home=join(root,'ink/proof/studio')
const frozen=JSON.parse(file(join(home,'freeze.json')))
const read=p=>JSON.parse(file(p))
const hash=f=>createHash('sha256').update(file(f)).digest('hex')
const shots=read(join(home,'results.json'))
assert.equal(hash(join(home,'freeze.json')),shots.freeze)
const selected=read(join(home,'inputs/manifest.json'))
assert.equal(read(join(home,'inputs/commitment.json')).sourceSha256,selected.sourceSha256)
for(const platform of ['desktop','mobile']){
 const audit=read(join(root,'demo/twin-'+platform+'.json'))
 assert.equal(audit.playable.sha256,hash(join(root,'demo/Twin Canyons.html')))
 assert(audit.oneFile&&audit.sameFolder&&audit.versions.length===4)
 for(const [i,v] of audit.versions.entries())assert.equal(v.sha256,hash(join(root,i%2?'evidence/v2.jpg':'fixtures/Unsharpened_Pencil.jpg')))
 if(platform==='desktop')assert.equal(hash(join(root,'demo/thanks_for_the_pencils.pdf')),audit.pdfSha256)
}
const parent=join(root,'.state')
mkdirSync(parent,{recursive:true})
const work=mkdtempSync(join(parent,'reproduction-'))
try{
 const next=join(work,'studio')
 for(const entry of [...Object.keys(frozen.studio),'ink/ui/measure.mjs','fixtures/Unsharpened_Pencil.jpg','evidence/v2.jpg']){
   mkdirSync(join(next,entry,'..'),{recursive:true})
   copyFileSync(join(root,entry),join(next,entry))
 }
 cpSync(join(home,'inputs'),join(work,'seventh-ink'),{recursive:true})
 const out=join(next,'ink/proof/studio')
 mkdirSync(out,{recursive:true})
 copyFileSync(join(home,'freeze.json'),join(out,'freeze.json'))
 const env={...process.env,CLASSIC_ROOT:join(home,'classic')}
 execFileSync(process.execPath,['ink/field-test.mjs','score'],{cwd:next,env,stdio:'inherit'})
 const result=read(join(out,'results.json'))
 assert.deepEqual(result.counts,shots.counts)
 const comparable=r=>JSON.parse(JSON.stringify(r,(k,v)=>k==='ms'?undefined:v))
 assert.deepEqual(comparable(result.rows),comparable(shots.rows))
 for(const row of shots.rows){
   const relative='runs/'+row.file.replace('.png','.json')
   const a=read(join(home,relative)),b=read(join(out,relative))
   for(const stage of ['kit','original','amended'])assert.deepEqual(a[stage]?.frames,b[stage]?.frames)
 }
 console.log('Reproduced actions and frames for every first attempt and accepted edit. Both live audit hashes match the offline game.')
}finally{
 if(work.startsWith(join(parent,'reproduction-')))rmSync(work,{force:true,recursive:true})
}
