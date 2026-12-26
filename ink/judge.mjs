// The public HTTP boundary is deliberately separate from the sketch editor.
// Only an empty start or a decision on the current turn can cause a write.
import {createServer} from 'node:http'
import {randomBytes,createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'

const expiry=60*60*1000
const minutes=60*1000
const nonce=()=>randomBytes(32).toString('hex')
const digest=s=>createHash('sha256').update(s).digest('hex')
const exact=(obj,keys)=>obj && !Array.isArray(obj) && typeof obj==='object' &&
 Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k))

async function readDecision(req){
 const n=Number(req.headers['content-length'])
 if(!Number.isSafeInteger(n)||n<2||n>256||req.headers['transfer-encoding'])return
 let body=''
 for await(const buf of req){
  body+=buf.toString('utf8')
  if(body.length>256)return
 }
 try{return JSON.parse(body)}catch{return null}
}
function records(path){
 const db=new DatabaseSync(path)
 db.exec(`
 PRAGMA journal_mode=WAL;
 PRAGMA busy_timeout=2000;
 CREATE TABLE IF NOT EXISTS starts(id TEXT PRIMARY KEY, created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS sketches(id TEXT PRIMARY KEY, mode TEXT,updated INTEGER,data TEXT,pdf BLOB,game BLOB);
 `)
 const find=db.prepare('SELECT data FROM sketches WHERE id=?')
 const prior=db.prepare('SELECT created FROM starts WHERE id=?')
 const budget=db.prepare('SELECT count(*) AS total, count(*) FILTER (WHERE created>?) AS recent FROM starts')
 const reserve=db.prepare('INSERT OR IGNORE INTO starts SELECT ?,? WHERE (SELECT COUNT(*) FROM starts)<? AND (SELECT COUNT(*) FROM starts WHERE created>?)<3')
 const save=db.prepare("INSERT OR REPLACE INTO sketches VALUES(?,'Box',?,?,?,?)")
 const card=db.prepare("SELECT pdf AS bytes FROM sketches WHERE id=?")
 const game=db.prepare("SELECT game AS bytes FROM sketches WHERE id=?")
 return {db,find,prior,budget,reserve,save,card,game}
}

export function judgeServer({origin,path,html,engine,limit=20,now=Date.now,enabled=()=>true}){
 const url=new URL(origin)
 const local=url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!!url.port
 if(url.origin!==origin||(!local&&url.protocol!=='https:')||!Number.isInteger(limit)||limit<1||limit>20)
  throw Error('Invalid demo configuration.')
 const jar=local?'pip-test':'__Host-pip'
 const db=records(path)
 // Only started games occupy persistent space. Refreshing or crawling the
 // landing page creates no files in Box and no rows in SQLite.
 const pending=new Map(),busy=new Map()
 const used=id=>id?db.prior.get(id):undefined
 const server=createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:8000},async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Cross-Origin-Opener-Policy','same-origin')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  const send=(code,v,type='application/json')=>{
   if(res.destroyed)return
   res.writeHead(code,{'Content-Type':type})
   res.end(type==='application/json'?JSON.stringify(v):v)
  }
  const fail=(code,error)=>send(code,{error})
  const unavailable=()=>fail(503,'Live Box is unavailable. You can still play in practice.')
  const missing=()=>fail(403,'Session expired. Reload the live page to start again.')
  const limitHit=()=>fail(429,'All live crossings have been used. You can still play in practice.')
  const slow=()=>fail(429,'Several crossings just started. Try again in a minute.')
  let lock
  try{
   if(req.headers.host!==url.host)return fail(403,'Wrong host.')
   const get=req.method==='GET'
   const matches=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(jar+'='))
   const key=matches.length===1?matches[0].slice(jar.length+1):''
   let id=/^[a-f0-9]{64}$/.test(key)?digest(key):null
   const t=now()
   const record=used(id)
   if(!(record?.created>t-expiry||pending.get(id)>t-expiry))id=null
   if(get&&req.url==='/'){
    if(!id){
     const key=nonce()
     pending.set(digest(key),t)
     if(pending.size>256)pending.delete(pending.keys().next().value)
     // Allow a return from the static site. Writes still require an exact
     // Origin, a same-origin JSON POST, and the current game and turn.
     res.setHeader('Set-Cookie',jar+'='+key+'; Path=/; Max-Age=3600; HttpOnly; SameSite=Lax'+(local?'':'; Secure'))
    }
    return send(200,html,'text/html; charset=utf-8')
   }
   if(get&&req.url==='/mode')return send(200,{storage:'Box',model:engine.model,studio:true,judge:true})
   if(!id)return missing()
   const load=()=>{const r=db.find.get(id);return r?JSON.parse(r.data):null}
   if(get&&req.url==='/session'){
    const g=busy.get(id)||load()
    return send(200,g?engine.view(g):null)
   }
   if(get&&(req.url==='/game'||req.url==='/card')){
    const game=req.url==='/game'
    const bytes=(game?db.game:db.card).get(id)?.bytes
    if(!bytes)return fail(404,'File unavailable.')
    res.setHeader('Content-Disposition',game?'attachment; filename="Play Pip.html"':'attachment; filename="thanks_for_the_pencils.pdf"')
    return send(200,bytes,'application/octet-stream')
   }
   if(req.method!=='POST'||!['/start','/turn'].includes(req.url))return fail(404,'Not found.')
   if(req.headers.origin!==origin||req.headers['content-type']!=='application/json'||
      req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return fail(403,'Same-origin requests only.')
   const body=await readDecision(req)
   const start=req.url==='/start'
   if(!exact(body,start?[]:['turn','run','approval']))return fail(400,'Invalid request.')
   if(!enabled())return unavailable()
   if(busy.has(id))return fail(409,'This crossing is already running.')
   if(busy.size>=4)return slow()
   lock=id
   busy.set(id,null)
   let g=load(),pdf,game
   if(start){
    // Duplicate starts can recover a saved response, never allocate another file.
    if(g)return send(200,engine.view(g))
    if(used(id))return unavailable()
    const counts=db.budget.get(t-minutes)
    if(counts.total>=limit)return limitHit()
    if(counts.recent>=3)return slow()
    if(!await engine.ready()||!enabled())return unavailable()
    const stamp=now()
    if(!pending.has(id)||pending.get(id)<=stamp-expiry)return missing()
    if(!db.reserve.run(id,stamp,limit,stamp-minutes).changes)return slow()
    pending.delete(id)
    // An ambiguous Box write consumes a slot. Never retry a write on timeout.
    g=await engine.start()
    g.run=nonce()
   }else{
    if(!g||body.run!==g.run||!Number.isSafeInteger(body.turn)||body.turn<0)return fail(409,'Reload this crossing.')
    if(body.turn!==g.steps.length||!['waiting','thinking'].includes(g.stage))return send(200,engine.view(g))
    if(g.stage==='waiting'?!['yes','no'].includes(body.approval):body.approval!==null)
     return fail(400,'Invalid decision.')
    // If the process disappears between a Box write and the SQLite commit,
    // leave the game stopped. Replaying a possibly completed write is unsafe.
    busy.set(id,load())
    const stopped={...g,stage:'error',reason:'Box could not verify this step. This live crossing has stopped.'}
    db.save.run(id,now(),JSON.stringify(stopped),null,null)
    try{
     await engine.turn(g,body.approval)
     if(g.stage==='solved'){
      pdf=await engine.postcard(g)
      game=await engine.game(g)
      g.playable=true
     }
    }catch{
     // Never expose an upstream error, record, URL, filename or account detail.
     g=load()
     pdf=game=null
    }
   }
   db.save.run(id,now(),JSON.stringify(g),pdf??null,game??null)
   return send(200,engine.view(g))
  }catch{return unavailable()}
  finally{if(lock)busy.delete(lock)}
 })
 server.maxConnections=32
 server.keepAliveTimeout=3000
 server.on('close',()=>db.db.close())
 return server
}
