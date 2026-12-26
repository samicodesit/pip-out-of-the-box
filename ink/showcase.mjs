import {createServer} from 'node:http'
import {execFile} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {readFileSync as file,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {start} from './agent.mjs'
import {boxReady} from './availability.mjs'
import {snapshot as display} from './snapshot.mjs'
import {sightTurn} from './sight.mjs'
import {model,perceive,picture} from './model.mjs'
import {scoutTurn,SCOUT_MODEL} from './scout.mjs'
import {suggestRepair,applyLine} from './repair.mjs'
import {init} from './world.mjs'
const sight=process.env.INK_PLANNER==='sight'
const name=sight?model+' / sight':SCOUT_MODEL
const turn=sight?sightTurn:scoutTurn
async function view(g){
 const data=display(g)
 if(g.edit)data.edit=g.edit
 if(g.suggestion)data.suggestion=g.suggestion
 data.run=g.run
 data.playable=!!g.playable
 if(g.rec) data.history=[g.rec.sha1,g.rec.cutSha1,g.rec.sha1,g.rec.cutSha1].slice(0,g.rec.version).map(s=>s.slice(0,10))
 return data
}
async function preview(bytes){
 const map=await perceive(bytes)
 const {w,h,start,goal}=map
 try{init(map);return {w,h,start,goal,valid:true,reason:''}}
 catch(e){return {w,h,start,goal,valid:false,reason:e.message}}
}
import {makeReceipt} from './receipt.mjs'
import {storage} from '../canyon/storage.mjs'

import sharp from 'sharp'
import {seal,keep} from './gift.mjs'
const template=file(new URL('./dist/Play Pip.html',import.meta.url),'utf8')
const html=file(new URL('./dist/index.html',import.meta.url))
const sample=file(new URL('./dist/sample.png',import.meta.url))
const home=process.env.INK_STATE||fileURLToPath(new URL('../.state/showcase',import.meta.url))
mkdirSync(home,{recursive:true})
const db=new DatabaseSync(join(home,'sketch.db'))
db.exec('PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS sketches(id TEXT PRIMARY KEY,mode TEXT,updated INTEGER,data TEXT,pdf BLOB);')
db.exec("CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, run TEXT, contents BLOB)")
const load=db.prepare('SELECT data,pdf FROM sketches WHERE id=? AND mode=?')
const save=db.prepare('INSERT OR REPLACE INTO sketches VALUES(?,?,?,?,?)')
const mode=process.env.BOX_GATEWAY?'Box':'Local'
if(mode==='Box'&&process.env.BOX_SPIKE_ACCOUNT!=='dedicated-test')throw Error('Requires dedicated test storage.')
// On a dedicated Box test account the extra materials require an explicit
// launch flag. Redrawing a course is always practice-only.
const studio=!sight&&(mode==='Local'||process.env.INK_KIT==='1')
const repairs=studio&&mode==='Local'
async function pixels(g){
 const buf=Buffer.from(g.original.split(',')[1],'base64')
 const data=await sharp(buf).removeAlpha().toColourspace('srgb').raw().toBuffer()
 if(data.length!==720*g.map.h*3)throw Error('Invalid raster size')
 return {data,h:g.map.h}
}
const api=storage({base:process.env.BOX_GATEWAY,dir:join(home,'files')})
const available=mode==='Box'?boxReady(process.env.BOX_GATEWAY):null
const random=()=>randomBytes(24).toString('hex')
const busy=new Set()
db.exec("CREATE TABLE IF NOT EXISTS starts(id INTEGER PRIMARY KEY, created INTEGER)")
const limit=Number(process.env.INK_LIMIT||6)
if(!Number.isSafeInteger(limit)||limit<1||limit>30)throw Error('Use a small test limit.')
function admit(){
 return !!db.prepare('INSERT INTO starts(created) SELECT ? WHERE (SELECT COUNT(*) FROM starts) < ?').run(Date.now(),limit).changes
}
async function json(req,limit){
 let bytes=0,all=[]
 for await(const b of req){
   bytes+=b.length
   if(bytes>limit)throw Error('Input too large')
   all.push(b)
 }
 return JSON.parse(Buffer.concat(all).toString())
}
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
 const send=(code,v,type='application/json')=>res.writeHead(code,{'Content-Type':type}).end(type==='application/json'?JSON.stringify(v):v)
 const host=req.headers.host
 if(!/^(127\.0\.0\.1|localhost):[0-9]+$/.test(host))return send(403,{})
 const sid=req.headers.cookie?.match(/(?:^|; *)ink=([a-f0-9]{48})(?:;|$)/)?.[1]
 const get=req.method==='GET'
 if(get&&req.url==='/'){
   if(!sid)res.setHeader('Set-Cookie','ink='+random()+'; HttpOnly; SameSite=Strict; Path=/')
   return send(200,html,'text/html; charset=utf-8')
 }
 if(get&&req.url==='/sample.png')return send(200,sample,'image/png')
 if(get&&req.url==='/mode')return send(200,{storage:mode,model:name,studio})
 if(!sid)return send(403,{})
 if(get&&req.url==='/session'){
   const stored=load.get(sid,mode)
   if(!stored)return send(200,null)
   const g=JSON.parse(stored.data)
   return send(200,g.planner===name?await view(g):null)
 }
 if(get&&req.url==='/game'){
   const stored=db.prepare("SELECT contents FROM games JOIN sketches USING(id) WHERE id=? AND mode=? AND json_extract(data,'$.run')=run").get(sid,mode)
   if(!stored)return send(404,{})
   res.setHeader('Content-Disposition','attachment; filename="Play Pip.html"')
   return send(200,stored.contents,'application/octet-stream')
 }
 if(get&&req.url==='/card'){
   const stored=load.get(sid,mode)
   if(!stored?.pdf)return send(404,{})
   res.setHeader('Content-Disposition','attachment; filename="thanks_for_the_pencils.pdf"')
   return send(200,stored.pdf,'application/pdf')
 }
 if(req.method!=='POST'||!['/start','/turn','/preview','/repair'].includes(req.url))return send(404,{})
 if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return send(403,{})
 if(busy.has(sid))return send(409,{error:'This drawing is already running.'})
 busy.add(sid)
 let g
 try{
   const body=await json(req,req.url==='/turn'?512:13500000)
   let pdf=null
   if(req.url==='/repair'){
     if(!repairs)return send(404,{})
     const row=load.get(sid,mode)
     if(!row)return send(409,{})
     const prev=JSON.parse(row.data)
     if(prev.run!==body?.run||prev.steps.length!==body.turn||prev.planner!==name||
        prev.stage!=='stuck'||!prev.suggestion||prev.edit||prev.declined)
       return send(409,{error:'This drawing changed. Start again to try another ledge.'})
     // A player can approve only the proposal tested for this exact run.
     const raw=await pixels(prev)
     const changed=applyLine(raw,prev.suggestion)
     const input=await sharp(changed,{raw:{width:720,height:raw.h,channels:3}}).png().toBuffer()
     g=await start(input,api,{kit:prev.kit===true})
     g.map.image=prev.map.image
     g.edit=prev.suggestion
     g.original=prev.original
     g.planner=name
     g.run=random()
     db.prepare('DELETE FROM games WHERE id=?').run(sid)
   }else if(req.url!=='/turn'){
     if(typeof body?.image!=='string'||!body.image.startsWith('data:image/png;base64,'))return send(400,{})
     const input=Buffer.from(body.image.split(',')[1],'base64')
     if(req.url==='/preview')return send(200,await preview(input))
     if(available&&!await available())return send(503,{error:'This Box connection is unavailable. Try again shortly. Your drawing is still here.'})
     if(mode==='Box'&&!admit())return send(429,{error:'This Box demo has reached its run limit.'})
     g=await start(input,api,{kit:studio&&body.kit===true})
     if(g.stage!=='invalid'){
       // Store the exact 720px raster used for perception. Never attach a raw camera file.
       const normalized=await sharp(input,{limitInputPixels:18e6}).rotate().flatten({background:'white'}).resize({width:720}).png().toBuffer()
       g.original='data:image/png;base64,'+normalized.toString('base64')
     }
     g.run=random()
     g.planner=name
     db.prepare('DELETE FROM games WHERE id=?').run(sid)
   }else{
     const row=load.get(sid,mode)
     if(!row)return send(409,{})
     g=JSON.parse(row.data)
     if(g.run!==body?.run||g.planner!==name)return send(409,{error:'This drawing changed in another tab. Reload to continue.'})
     if(g.steps.length!==body.turn||!['waiting','thinking'].includes(g.stage))return send(200,await view(g))
     if(g.stage==='waiting'?!['yes','no'].includes(body.approval):body.approval!==null)return send(400,{})
     const image=sight&&g.stage==='thinking'?await picture(g):null
     await turn(g,api,{approval:body.approval})
     if(image && g.steps.at(-1)?.proof)g.steps.at(-1).annotation='data:image/jpeg;base64,'+image.toString('base64')
     if(repairs&&g.stage==='stuck'&&!g.edit&&!g.declined&&g.original){
       try{g.suggestion=await suggestRepair(g,await pixels(g))}
       catch(e){console.error('Ledge search:',e.message?.slice(0,120))}
     }
     if(g.stage==='solved'){
       pdf=await makeReceipt(g,mode)
       await api.finish(g.rec,pdf)
       try{
         const attachment=await keep(seal(template,g,mode),g.rec,process.env.BOX_GATEWAY,join(home,'files'))
         db.prepare('INSERT OR REPLACE INTO games VALUES (?,?,?)').run(sid,g.run,attachment)
         g.playable=true
       }catch(e){console.error('Playable file:',e.message.slice(0,100))}
     }
   }
   save.run(sid,mode,Date.now(),JSON.stringify(g),pdf)
   send(200,await view(g))
 }catch(e){
   console.error('Pip:',e.message?.slice(0,160))
   if(!g)return send(422,{error:'Could not read the course or open file storage.'})
   if(g.stage==='solved'){g.reason='Pip reached the flag, but saving the receipt failed.'}
   else{
     g.stage='error'
     g.reason=e.message?.startsWith('Box')?'File sync failed. The game has paused.':!sight?'Pip couldn’t finish this move. Try a simpler path.':'No verified reply. Check that Ollama and qwen3.5:9b are running.'
   }
   save.run(sid,mode,Date.now(),JSON.stringify(g),null)
   return send(200,await view(g))
 }finally{busy.delete(sid)}
})
server.listen(Number(process.env.PORT||7836),'127.0.0.1',()=>{
 const url='http://127.0.0.1:'+server.address().port+'/'
 console.log('Pip ready',url,mode,name)
 console.log('Keep this window open while you play. Press Ctrl+C to stop.')
 if(process.env.INK_OPEN==='1'&&process.platform==='win32'&&mode==='Local'){
   execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},err=>{if(err)console.log('Open the address above to play.')})
 }
})
