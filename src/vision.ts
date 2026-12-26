import sharp from 'sharp'
import {readFileSync} from 'node:fs'

export type XY=[number,number]
export type Surface={id:string,x1:number,x2:number,y1:number,y2:number, profile:number[]}
export type Block={x:number,y:number,w:number,h:number}
export type MapData={w:number,h:number,image:string,surfaces:Surface[],blocks:Block[],start:XY,goal:XY,first:string,last:string}
export const R=9, W=720
export const round=(n:number)=>Math.round(n*10)/10
export const at=(s:Surface,x:number)=>s.profile[Math.max(0,Math.min(s.profile.length-1,Math.floor((x-s.x1)/2)))]
export const middle=(a:number[])=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]
// Label 8-connected ink. Suppress isolated specks, retain floating platforms.
function denoise(mask:Uint8Array,w:number,h:number){
 const seen=new Uint8Array(mask.length)
 for(let i=0;i<mask.length;i++){
   if(!mask[i]||seen[i])continue
   const q=[i];seen[i]=1
   for(let j=0;j<q.length;j++){
    const u=q[j],x=u%w
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
     if(x+dx<0||x+dx>=w)continue
     const v=u+dx+dy*w
     if(mask[v]&&!seen[v]){seen[v]=1;q.push(v)}
    }
   }
   if(q.length<18)for(const v of q)mask[v]=0
 }
}
export async function scan(input:Buffer){
 const pic=await sharp(input).rotate().flatten({background:'white'}).resize({width:W}).removeAlpha().toColourspace('srgb').png().toBuffer()
 const {data,info}=await sharp(pic).raw().toBuffer({resolveWithObject:true})
 const image='data:image/jpeg;base64,'+(await sharp(pic).jpeg({quality:91}).toBuffer()).toString('base64')
 return scanRGB({data,h:info.height,image})
}
// Both decoded photos and Studio edits use the same normalized RGB scanner.
export function scanRGB({data,h,image=''}:{data:Uint8Array,h:number,image?:string}){
 const w=W
 if(h<90||h>1500) throw Error('Unsupported aspect ratio')
 if(!Number.isInteger(h)||data.length!==w*h*3)throw Error('Invalid RGB data')
 const gray=new Uint8Array(w*h),samples=[]
 for(let i=0;i<gray.length;i++){
   const j=i*3,lo=Math.min(data[j],data[j+1],data[j+2]),hi=Math.max(data[j],data[j+1],data[j+2])
   gray[i]=Math.round((hi+lo)/2)
   if(i%53===0)samples.push(gray[i])
 }
 const cutoff=Math.min(158,middle(samples)*.60)
 const mask=Uint8Array.from(gray,v=>v<cutoff?1:0)
 denoise(mask,w,h)
 // Rasterize every retained stroke, including ceilings, into 2px collision strips.
 // Track surfaces only where there is headroom, without filling cavities.
 const blocks:Block[]=[],tracks:{x:number,profile:number[]}[]=[]
 let lastBands=new Map<string,Block>()
 let active:typeof tracks=[]
 for(let x=0;x<w;x+=2){
   const bands=new Map<string,Block>(),next:typeof tracks=[]
   let last=-100
   const black=(y:number)=>mask[y*w+x]||mask[y*w+x+1]||mask[(y+1)*w+x]||mask[(y+1)*w+x+1]
   for(let y=0;y<h;){
     if(!black(y)){y+=2;continue}
     const top=y
     while(y<h&&black(y))y+=2
     const key=top+'-'+y
     let b=lastBands.get(key)
     if(b)b.w+=2
     else{b={x,y:top,w:2,h:y-top};blocks.push(b)}
     bands.set(key,b)
     if(top-last>=R*2+2){
       const rank=(t:typeof tracks[number])=>Math.abs(t.profile.at(-1)!-top)
       let t=active.filter(t=>!next.includes(t)&&rank(t)<=5).sort((a,b)=>rank(a)-rank(b))[0]
       if(!t){t={x,profile:[]};tracks.push(t)}
       t.profile.push(top);next.push(t)
     }
     last=y
   }
   active=next;lastBands=bands
 }
 const surfaces:Surface[]=tracks.filter(t=>t.profile.length>=10).map(({x,profile})=>({
   x1:x,x2:x+2*profile.length,y1:profile[0],y2:profile.at(-1)!,id:'',profile
 })).sort((a,b)=>a.x1-b.x1||a.y1-b.y1)
 surfaces.forEach((s,i)=>s.id='L'+(i+1))
 const stable=surfaces.filter(s=>s.x2-s.x1>=32)
 const left=stable.slice().sort((a,b)=>a.x1-b.x1||a.y1-b.y1)[0]
 const right=stable.slice().sort((a,b)=>b.x2-a.x2||a.y2-b.y2)[0]
 let error=''
 if(!left||!right||right.x2-left.x1<w*.58)error='No stable ledges spanning the page'
 const x0=left?left.x1+15:0,x1=right?right.x2-15:0
 const start:XY=[x0,left?at(left,x0):0],goal:XY=[x1,right?at(right,x1):0]
 if(!error&&(start[1]<2*R||goal[1]<2*R))error='No room at the page boundary'
 return {w,h,image,surfaces,blocks,start,goal,first:left?.id,last:right?.id,error}
}
// The prior OpenCV spike measured this shape from the public pencil photograph.
// Only object geometry is used. No course coordinates come from the fixture.
export function readPencil(){
 const {length,angle,pencil}=JSON.parse(readFileSync(new URL('../evidence/geometry.json',import.meta.url),'utf8'))
 const span=118, overlap=12, a=-angle*Math.PI/180
 const hull=pencil.map(({x,y}: {x:number,y:number})=>({
   x:(x*Math.cos(a)-y*Math.sin(a))*span/length,
   y:(x*Math.sin(a)+y*Math.cos(a))*span/length
 })) as {x:number,y:number}[]
 const heights=hull.map(v=>v.y)
 return {hull,span,overlap,width:round(Math.max(...heights)-Math.min(...heights))}
}
export const pencil=readPencil()
