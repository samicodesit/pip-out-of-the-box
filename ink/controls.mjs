import sharp from 'sharp'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {run} from './agent.mjs'
import {storage} from '../canyon/storage.mjs'
export const courses={
 canyon:'M28 257 Q90 253 155 258 T266 256 M450 256 L545 255 Q610 255 695 257',
 jump:'M18 238 H285 M370 222 H696',
 flat:'M26 257 Q342 182 700 234',
 chain:'M22 266 H126 M199 233 H325 M392 269 H506 M576 216 H690',
 far:'M27 243 H171 M548 243 H692',
 hill:'M27 280 L198 270 V216 H302 V162 H437 M495 220 L700 276',
}
export async function render(path){
 return sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="720" height="416"><rect width="720" height="416" fill="white"/><path d="'+path+'" stroke-linecap="round" fill="none" stroke="#1b2525" stroke-width="8"/></svg>')).png().toBuffer()
}
export async function temporary(fn){
 const dir=mkdtempSync(join(tmpdir(),'pip-ink-'))
 try{return await fn(storage({dir}))}finally{rmSync(dir,{recursive:true})}
}
if(import.meta.main)for(const key of process.argv.length>2?process.argv.slice(2):Object.keys(courses)){
 const bytes=await render(courses[key])
 const g=await temporary(api=>run(bytes,api,{observe:s=>console.log(s.command,s.feedback,s.proof?.ms||'')}))
 console.log(key,g.stage,g.reason,g.decisions)
}
