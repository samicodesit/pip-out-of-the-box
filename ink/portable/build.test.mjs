import {test} from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {Worker as Thread} from 'node:worker_threads'
import sharp from 'sharp'
import {render,courses} from '../controls.mjs'
import {start,display} from '../agent.mjs'
import {scoutTurn,SCOUT_MODEL} from '../scout.mjs'
import {scan,scanRGB} from '../../src/vision.ts'
import {portableScript} from './build.mjs'

const source=await portableScript()
const png=path=>render(path).then(bytes=>'data:image/png;base64,'+bytes.toString('base64'))
const cursor=game=>({run:game.run,turn:game.steps.length})
async function play(local,game) {
  while (game.stage==='thinking') {
    assert.ok(game.steps.length<19)
    game=await local('/turn',{...cursor(game),approval:null})
  }
  return game
}

test('raw RGB scans match the native photo pipeline without re-encoding the background',async ()=>{
  const bytes=await render(courses.hill)
  const native=await scan(bytes)
  const {data,info}=await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true})
  const pixels={data:new Uint8Array(data),h:info.height}
  assert.deepEqual(scanRGB(pixels),{...native,image:''})
  assert.deepEqual(scanRGB({...pixels,image:native.image}),native)
  assert.throws(()=>scanRGB({...pixels,data:data.subarray(3)}),/Invalid RGB/)
})

// Exercise the actual emitted client and Blob worker payload without a DOM.
// Fixtures are opaque 720px controls. Decoding them needs no resampling.
function client(t,useWorker=true) {
  class Image {
    async decode() {
      const file=sharp(Buffer.from(this.src.split(',')[1],'base64'))
      const {data,info}=await file.ensureAlpha().raw().toBuffer({resolveWithObject:true})
      this.naturalWidth=info.width
      this.naturalHeight=info.height
      this.data=data
    }
  }
  const document={
    createElement() {
      let image
      return {
        getContext:()=>({
          fillRect(){},
          drawImage(photo,x,y,w,h) {
            assert.equal(w,photo.naturalWidth)
            assert.equal(h,photo.naturalHeight)
            image=photo
          },
          getImageData:()=>image
        }),
        toDataURL:()=>image.src
      }
    }
  }
  let workerStarted=false
  class Worker {
    constructor(url) {
      this.thread=new Thread(`
        const {parentPort}=require('node:worker_threads')
        globalThis.self=globalThis
        self.postMessage=value=>parentPort.postMessage(value)
        parentPort.on('message',data=>self.onmessage({data}));
        ${url.source}
      `,{eval:true})
      this.thread.on('message',data=>{workerStarted=true;this.onmessage({data})})
      this.thread.on('error',err=>{t.diagnostic(String(err));this.onerror(err)})
      t.after(()=>this.terminate())
    }
    postMessage(data,transfer) {this.thread.postMessage(data,transfer)}
    terminate() {return this.thread.terminate()}
  }
  const window={}
  runInNewContext(source,{
    window,document,Image,performance,structuredClone,setTimeout,clearTimeout,
    Worker:useWorker?Worker:undefined,
    Blob:class {constructor([source]) {this.source=source}},
    URL:{createObjectURL:blob=>blob,revokeObjectURL(){}}
  })
  t.after(()=>assert.equal(workerStarted,useWorker))
  return window.pipLocal
}

test('standalone worker preserves the native Scout decisions and Matter.js frames',async t=>{
  const local=client(t)
  assert.deepEqual(await local('/mode'),{storage:'Practice',model:SCOUT_MODEL,studio:true})
  assert.equal(await local('/session'),null)
  await assert.rejects(local('/turn',{turn:0,approval:null}))
  await assert.rejects(local('/repair',{run:0,turn:0}))
  const image=await png(courses.canyon)
  const bytes=Buffer.from(image.split(',')[1],'base64')
  const history=[]
  const api={
    create(original) {history.push(original);return {version:1}},
    extract(rec,cutout) {rec.version=history.push(cutout)},
    inspect(rec) {return {available:rec.version===2,restored:rec.version===3}},
    restore(rec) {rec.version=history.push(history[0])}
  }
  const native=await start(bytes,api)
  const initial=await local('/preview',{image})
  assert.equal(initial.valid,true)
  assert.deepEqual(initial.start,native.map.start)
  assert.deepEqual(initial.goal,native.map.goal)
  let result=await local('/start',{image})
  assert.deepEqual(result.surfaces,display(native).surfaces)
  assert.equal((await local('/preview',{image:await png('M45 150 H120')})).valid,false)
  await assert.rejects(local('/turn',{turn:0,approval:'yes'}))
  while(['thinking','waiting'].includes(native.stage)) {
    const turn=native.steps.length
    assert.ok(turn<21)
    const approval=native.stage==='waiting'?'yes':null
    if(approval) await assert.rejects(local('/turn',{turn,approval:null}))
    const current=local('/turn',{turn,approval})
    const duplicate=local('/turn',{turn,approval})
    result=await current
    assert.deepEqual(await duplicate,result)
    await scoutTurn(native,api,{approval})
    assert.equal(result.stage,native.stage)
    assert.equal(result.version,native.rec.version)
    assert.equal(result.held,native.state.held)
    assert.deepEqual(result.frames,native.frames)
    assert.deepEqual(result.steps.map(s=>s.command),native.steps.map(s=>s.command))
    assert.deepEqual(result.steps.map(s=>s.scout),native.steps.map(s=>s.scout))
  }
  assert.equal(result.stage,'solved')
  assert.equal(result.version,4)
  assert.equal(result.card,false)
})

test('fallback preserves the cutout on decline and resets between drawings',async t=>{
  const local=client(t,false)
  let game=await local('/start',{image:await png(courses.canyon)})
  while(game.stage==='thinking') game=await local('/turn',{turn:game.steps.length,approval:null})
  assert.equal(game.stage,'waiting')
  const declined=await local('/turn',{turn:game.steps.length,approval:'no'})
  assert.equal(declined.version,2)
  assert.equal(declined.held,1)
  assert.equal(declined.steps.at(-1).accepted,false)
  assert.equal(game.steps.length+1,declined.steps.length)
  const stopped=await play(local,declined)
  assert.equal(stopped.stage,'stuck')
  assert.equal(stopped.suggestion,undefined)
  assert.deepEqual(await local('/repair',cursor(stopped)),stopped)
  const invalid=await local('/start',{image:await png('M10 15 H80')})
  assert.equal(invalid.stage,'invalid')
  assert.equal(invalid.frames.length,0)
  const fresh=await local('/start',{image:await png(courses.jump)})
  assert.equal(fresh.version,1)
  assert.equal(fresh.steps.length,0)
  assert.notEqual(fresh.run,game.run)
  assert.deepEqual(await local('/turn',{turn:0,run:game.run,approval:null}),fresh)
  await assert.rejects(local('/preview',{image:'not an image'}))
})

test('the offline kit is per drawing and can use a ruler without restoring a photo',async t=>{
  const local=client(t)
  const image=await png('M24 240 H282 M436 240 H696')
  const game=await local('/start',{image,kit:true})
  assert.equal(game.kit,true)
  assert.ok(game.stock.includes('ruler'))
  const solved=await play(local,game)
  assert.equal(solved.stage,'solved')
  assert.equal(solved.version,1)
  assert.ok(solved.steps.some(s=>s.command==='extract_object ruler'))
  assert.equal((await local('/start',{image})).kit,false)
})

test('a repair uses the cached line once and still asks before restoring the pencil',async t=>{
  const local=client(t)
  const image=await png(courses.far)
  const stopped=await play(local,await local('/start',{image}))
  assert.equal(stopped.stage,'stuck')
  const {line,width,moves,requiresRestore,attempts,length}=stopped.suggestion
  assert.ok(moves>0 && attempts>0 && length>0)
  assert.equal(requiresRestore,true)
  const {run,turn}=cursor(stopped)
  await local('/preview',{image:await png(courses.jump),kit:true})
  for (const body of [{turn},{run:run-1,turn},{run,turn:turn-1}]) {
    assert.deepEqual(await local('/repair',body),stopped)
  }
  // Neither a changed UI snapshot nor a request-supplied line is trusted.
  const edit=structuredClone(stopped.suggestion)
  line.fill(0)
  const accept=()=>local('/repair',{run,turn,line,width:999,kit:true,approval:'yes'})
  const [fresh,duplicate]=await Promise.all([accept(),accept()])
  assert.deepEqual(duplicate,fresh)
  assert.deepEqual(fresh.edit,edit)
  assert.equal(fresh.image,stopped.image)
  assert.notDeepEqual(fresh.surfaces,stopped.surfaces)
  assert.notEqual(fresh.run,run)
  assert.equal(fresh.kit,false)
  assert.equal(fresh.version,1)
  assert.equal(fresh.held,0)
  assert.equal(fresh.steps.length,0)
  assert.equal(fresh.suggestion,undefined)
  assert.deepEqual(await local('/repair',cursor(fresh)),fresh)
  const next=await play(local,fresh)
  assert.deepEqual(next.edit,edit)
  assert.equal(next.stage,'waiting')
  assert.equal(next.version,2)
  const solved=await play(local,await local('/turn',{...cursor(next),approval:'yes'}))
  assert.equal(solved.stage,'solved')
  assert.deepEqual(solved.edit,edit)
  const reset=await local('/start',{image})
  assert.deepEqual(reset.surfaces,stopped.surfaces)
  assert.equal(reset.edit,undefined)
  assert.deepEqual(await accept(),reset)
})

test('fallback repairs preserve the kit and start with fresh inventory',async t=>{
  const local=client(t,false)
  const image=await png('M24 240 H216 M504 240 H696')
  const first=await local('/start',{image,kit:true})
  const stopped=await play(local,first)
  assert.equal(stopped.stage,'stuck')
  assert.equal(stopped.suggestion.requiresRestore,false)
  const fresh=await local('/repair',{...cursor(stopped),kit:false})
  assert.equal(fresh.kit,true)
  assert.deepEqual(fresh.hand,[])
  assert.deepEqual(fresh.stock,first.stock)
  assert.equal(fresh.taped,false)
  assert.deepEqual(fresh.edit.line,stopped.suggestion.line)
  assert.equal((await play(local,fresh)).stage,'solved')
})

test('a drawing with no verified suggestion cannot be repaired by supplying a line',async t=>{
  const local=client(t)
  const image=await png('M24 240 H66 M655 240 H696')
  const stopped=await play(local,await local('/start',{image}))
  assert.equal(stopped.stage,'stuck')
  assert.equal(stopped.suggestion,null)
  const request={...cursor(stopped),line:[60,240,660,240],width:8}
  assert.deepEqual(await local('/repair',request),stopped)
  assert.deepEqual(await local('/turn',{...cursor(stopped),approval:null}),stopped)
})
