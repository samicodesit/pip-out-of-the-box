import {createHash,randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {restored,pollMs} from './version.mjs';
import assert from 'node:assert/strict';

export const digest=bytes=>createHash('sha1').update(bytes).digest('hex');
export function store(db){
  db.exec(`
    PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS watched(file TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY,file TEXT,ts INTEGER);
    CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY,msg TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS inventory(file TEXT,slot INTEGER,version TEXT,PRIMARY KEY(file,slot),UNIQUE(file,version));
  `);
  return {
    track(file){db.prepare('INSERT INTO watched VALUES (?)').run(file)},
    event(msg){db.prepare('INSERT INTO events(msg) VALUES(?)').run(msg)},
    award(file,slot,id){return db.prepare('INSERT OR IGNORE INTO inventory VALUES(?,?,?)').run(file,slot,id).changes===1},
    receipts(file){return db.prepare('SELECT count(*) AS n FROM receipts WHERE file=?').get(file).n},
    inventory(file){return db.prepare('SELECT slot,version FROM inventory WHERE file=? ORDER BY slot').all(file)}
  };
}
export function client(request){
  async function upload(parent,name,bytes,previous){
    const attrs=previous?{name}:{name,parent:{id:parent}};
    const form=new FormData();
    form.append('attributes',JSON.stringify(attrs));
    form.append('file',new Blob([bytes],{type:name.endsWith('.pdf')?'application/pdf':'image/jpeg'}),name);
    const path=previous?'files/'+previous.id+'/content':'files/content';
    const result=await request('upload',path,{method:'POST',body:form,headers:previous?{'If-Match':previous.etag}:{}});
    assert.equal(result.entries?.length,1);
    const file=result.entries[0];
    assert(file.id && file.file_version?.id);
    assert.equal(file.sha1,digest(bytes));
    if(previous){
      assert.equal(file.id,previous.id);
      assert.notEqual(file.file_version.id,previous.file_version.id);
    }
    return file;
  }
  return {
    folder:()=>request('api','folders',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:'Canyon spike '+randomUUID(),parent:{id:'0'}})}),
    metadata:file=>request('api','files/'+file+'?fields=id,file_version,sha1,etag',{method:'GET'}),
    versions:file=>request('api','files/'+file+'/versions?fields=id,sha1',{method:'GET'}),
    bytes:(file,version)=>request('bytes','files/'+file+'/content'+(version?'?version='+encodeURIComponent(version):''),{method:'GET'}),
    promote:(file,id)=>request('api','files/'+file+'/versions/current',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({type:'file_version',id})}),
    upload
  };
}
// A history download followed by a guarded version upload. Never reconstruct
// V1 from local fixtures or substitute the current version for missing history.
export async function restoreFromHistory(api,state,current){
  assert.equal(current.id,state.file);
  assert.equal(current.file_version.id,state.cut);
  assert(current.etag!=null);
  const history=await api.versions(state.file);
  const original=history.entries.find(x=>x.id===state.original);
  assert(original && original.sha1===state.sha1,'V1 missing from Box history');
  const bytes=await api.bytes(state.file,original.id);
  assert.equal(digest(bytes),state.sha1,'Historical content mismatch');
  const result=await api.upload(state.folder,'pencil.jpg',bytes,current);
  assert(restored(state,result));
  return result;
}
export async function begin(api,inventory,photo,cutout){
  const folder=(await api.folder()).id;
  assert(folder);
  const name='pencil.jpg';
  const one=await api.upload(folder,name,photo);
  assert(one.etag!=null);
  inventory.track(one.id);
  const two=await api.upload(folder,name,cutout,one);
  assert.notEqual(one.sha1,two.sha1);
  inventory.award(one.id,1,one.file_version.id);
  inventory.event('First pencil extracted');
  return {phase:'cut',folder,file:one.id,original:one.file_version.id,cut:two.file_version.id,sha1:one.sha1};
}
export function reconcile(inventory,state,meta){
  if(!restored(state,meta))return false;
  const won=inventory.award(state.file,2,meta.file_version.id);
  if(won) inventory.event('Restored pencil detected');
  return won;
}
// Independent poll clock. A signed delivery can wake the reader early.
// A delivery is only a hint, never a source of inventory.
export async function observe(api,inventory,state,timeout=90000){
  const start=performance.now();
  let next=start+pollMs,seen=inventory.receipts(state.file);
  const trace=[];
  while(performance.now()-start<timeout){
    const n=inventory.receipts(state.file);
    const now=performance.now();
    const poll=now>=next, hook=n>seen;
    if(hook||poll){
      if(poll)next+=pollMs;
      seen=n;
      const meta=await api.metadata(state.file);
      const accepted=reconcile(inventory,state,meta);
      trace.push({elapsedMs:Math.round(now-start),poll,hook,accepted});
      if(accepted)return {trace,inventory:inventory.inventory(state.file),meta};
    }
    await wait(Math.min(50,Math.max(1,next-performance.now())));
  }
  throw Error('Restore timed out '+JSON.stringify(trace));
}
