import {setTimeout as delay} from 'node:timers/promises'

// The first read after an idle period may arrive before the connector has
// refreshed. Never repeat a file write, and never charge a failed read
// against our small private demo start budget.
export function boxReady(base,request=fetch,sleep=delay){
 if(!/^http:\/\/sprite\.internal\/v1\/gateway\/box\/[\w-]+\/?$/.test(base))throw Error('Invalid Box gateway.')
 let check=null
 const probe=async()=>{
  for(const ms of [0,1000,3000]){
   if(ms)await sleep(ms)
   try{
    const reply=await request(base.replace(/\/$/,'')+'/2.0/folders/0?fields=id',
     {method:'GET',redirect:'error',signal:AbortSignal.timeout(4500)})
    if(reply.ok)return (await reply.json()).id==='0'
    await reply.body?.cancel()
    if(reply.status<500)return false
   }catch{}
  }
  return false
 }
 return ()=>check??=probe().finally(()=>{check=null})
}
