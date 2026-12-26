import {createHmac,timingSafeEqual} from 'node:crypto';
export function acceptHook(headers,raw,keys){
  const time=headers['box-delivery-timestamp'];
  if(!(Math.abs(Date.parse(time)-Date.now())<=600000))return null;
  const verified=keys.some((key,i)=>{
    const mac=headers['box-signature-'+(i?'secondary':'primary')];
    if(!mac||!key)return false;
    const digest=createHmac('sha256',key).update(raw).update(time).digest();
    const actual=Buffer.from(mac,'base64');
    return actual.length===digest.length&&timingSafeEqual(actual,digest);
  });
  if(!verified)return null;
  const event=JSON.parse(raw);
  if(event.trigger!=='FILE.UPLOADED'||event.source?.type!=='file'||!event.id||!event.source.id)return null;
  return event;
}
export function restored(state,meta){
  return state.phase==='cut' && meta.id===state.file &&
    !!meta.file_version?.id && ![state.original,state.cut].includes(meta.file_version.id)
    && !!state.sha1 && meta.sha1===state.sha1;
}
export const pollMs=3000;
