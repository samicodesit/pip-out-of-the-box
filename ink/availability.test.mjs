import {test} from 'node:test'
import assert from 'node:assert/strict'
import {boxReady} from './availability.mjs'
const base='http://sprite.internal/v1/gateway/box/test'
test('a late OAuth refresh only retries reads and shares pending work',async()=>{
 const waits=[]
 let reads=0
 const ready=boxReady(base,async (url,options)=>{
   assert.equal(url,base+'/2.0/folders/0?fields=id')
   assert.equal(options.method,'GET')
   assert.equal(options.redirect,'error')
   reads++
   if(reads===1)throw Error('timed out')
   if(reads===2)return new Response('unavailable',{status:500})
   return Response.json({id:'0'})
 },async ms=>waits.push(ms))
 assert.deepEqual(await Promise.all([ready(),ready()]),[true,true])
 assert.deepEqual(waits,[1000,3000])
 assert.equal(reads,3)
 assert.equal(await ready(),true)
 assert.equal(reads,4)
})
test('unavailable and denied gateways never create files',async()=>{
 let n=0
 for(const [status,count] of [[401,1],[403,1],[429,1],[503,3],[200,1]]){
  n=0
  const ready=boxReady(base,async()=>{n++;return Response.json({id:'unrelated'},{status})},async()=>{})
  assert.equal(await ready(),false)
  assert.equal(n,count)
 }
 assert.throws(()=>boxReady('https://example.com/'))
})
