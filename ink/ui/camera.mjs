import {scanPaper} from './paper.mjs'
const $=id=>document.getElementById(id)
const camera=$('camera'), src=$('source'), output=$('clean'), box=$('bounds')
const handles=[...box.children].slice(1)
const focus=el=>el.focus({preventScroll:true})
const bound=(n,m)=>Math.min(m,Math.max(0,Math.round(n)))
let source, quad, defaults, ready, scanToken=0, timer, active
function update(){
  const {width:w,height:h}=source
  const c=src.getContext('2d')
  c.drawImage(source,0,0)
  c.beginPath()
  c.rect(0,0,w,h)
  quad.forEach(([x,y],i)=>{
    if(!i)c.moveTo(x,y)
    else c.lineTo(x,y)
    const b=handles[i]
    b.style.left=100*x/w+'%'
    b.style.top=100*y/h+'%'
  })
  c.closePath()
  c.fillStyle='#061d20a6'
  c.fill('evenodd')
  c.lineWidth=Math.max(2,w/140)
  c.strokeStyle='#ffb535'
  c.stroke()
}
function message(text,warn=false){
 $('scanNote').textContent=text
 $('scanNote').classList.toggle('warn',warn)
}
export function cameraInput(api,replace,pip,flag){
 async function inspect(id,automatic){
   try{
     const {width:w,height:h}=source
     const raw=source.getContext('2d').getImageData(0,0,w,h)
     const scan=scanPaper(raw,automatic?{}:{corners:quad})
     if(automatic){
       quad=structuredClone(scan.corners)
       defaults=structuredClone(quad)
       update()
     }
     const {width,height,data}=scan
     const page=document.createElement('canvas')
     output.width=page.width=width
     output.height=page.height=height
     page.getContext('2d').putImageData(new ImageData(data,width,height),0,0)
     output.style.setProperty('--page-ratio',width/height)
     const c=output.getContext('2d')
     c.drawImage(page,0,0)
     if(Math.max(width,height)/Math.min(width,height)>4||height<64||width<64||height/width>2.08)
        throw Error('Pick a wider patch with room above the ledges.')
     const m=await api('/preview',{image:page.toDataURL('image/png')})
     if(id!==scanToken)return
     if(m.valid){
       c.save()
       c.scale(width/m.w,height/m.h)
       c.translate(...m.start)
       pip(c,0,-10,0,0,false,'',true)
       c.restore()
       c.save()
       c.scale(width/m.w,height/m.h)
       flag(c,...m.goal,-1)
       c.restore()
     }
     const hint=m.reason?.includes('boundary')?'Leave white space above the path.':m.reason?.includes('ink')?'Crop out notes and other drawings.':'Pip needs a ledge on both sides. You can draw them in.'
     message(scan.warning||(m.valid?'Check Pip and the flag before you play.':hint),!!scan.warning||!m.valid)
     ready=page
     $('useCrop').disabled=false
   }catch(e){
     if(id!==scanToken)return
     message(e.message==='Request failed'?'Try a smaller patch.':e.message,true)
   }
 }
 function schedule(automatic=false){
   const id=++scanToken
   clearTimeout(timer)
   ready=null
   $('useCrop').disabled=true
   message('Looking for ledges…')
   if(!automatic)update()
   timer=setTimeout(()=>inspect(id,automatic),automatic?1:155)
 }
 handles.forEach((b,i)=>{
    const move=(x,y)=>{
      quad[i]=[bound(x,source.width-1),bound(y,source.height-1)]
      schedule()
    }
    b.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      active=e.pointerId
    }
    b.onpointermove=e=>{
      if(e.pointerId!==active||!b.hasPointerCapture(e.pointerId))return
      const r=src.getBoundingClientRect()
      move((e.clientX-r.left)*src.width/r.width,(e.clientY-r.top)*src.height/r.height)
    }
    b.onlostpointercapture=()=>{active=null}
    b.onkeydown=e=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
      if(!delta)return
      e.preventDefault()
      move(...delta.map((d,k)=>quad[i][k]+d*Math.max(1,src.width/(e.shiftKey?24:220))))
    }
 })
 $('resetCrop').onclick=()=>{quad=structuredClone(defaults);schedule()}
 $('useCrop').onclick=()=>{if(ready){replace(ready);camera.close()}}
 $('cancelCamera').onclick=()=>camera.close()
 camera.onclose=()=>{
   scanToken++
   clearTimeout(timer)
   source=ready=active=null
   output.width=src.width=1
   focus($('upload'))
 }
 return canvas=>{
   source=canvas
   src.width=source.width
   src.height=source.height
   box.style.setProperty('--page-ratio',src.width/src.height)
   quad=defaults=[[0,0],[src.width-1,0],[src.width-1,src.height-1],[0,src.height-1]]
   update()
   camera.showModal()
   camera.scrollTop=0
   focus($('cameraTitle'))
   schedule(true)
 }
}
