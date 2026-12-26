import {attempt,comparison,paths} from './compare.mjs'
import {bind,ledge,stationery} from './stationery.mjs'
import {mismatch} from './measure.mjs'
import {pip} from './pip.mjs'
import {cameraInput} from './camera.mjs'
const $ = id => document.getElementById(id)
const page = $('page'), ctx = page.getContext('2d')
const world = $('world'), overlay = world.getContext('2d')
const judge=window.PIP_JUDGE===true
const souvenir=window.PIP_RECORD && location.hash==='#box'
const savedBox=window.PIP_RECORD?.storage==='Box'
const trial=location.hash.match(/^#try-(\d{2})-(kit|classic)$/)
const practicePage=trial&&window.REPLAYS?.find(r=>r.id===trial[1]&&r.ink)
const runs = judge||practicePage?null:souvenir?[window.PIP_RECORD]:window.REPLAYS
const offline = Array.isArray(runs)
const paired=offline && !!runs[0]?.original
const field=paired && runs[0].variant==='studio'
let amended=false
const comparingSight=paired && runs[0].variant==='sight'
const comparingPlans=paired && runs[0].variant==='lookahead'
let drawingIndex=0, useOriginal=false
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const fps = 30
const $text = (id, value) => { $(id).textContent = value }
const show = (id, visible) => { $(id).hidden = !visible }
const fail = message => $text('error', message)
const clamp = (x, max) => Math.min(max, Math.max(x, 0))
const decode = async src => {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}
const focus = el => el.focus({preventScroll:true})
function resize(width, height) {
  page.width = width
  page.height = height
  $('surface').style.setProperty('--ratio',width/height)
  ctx.fillStyle = 'white'
  ctx.fillRect(0,0,width,height)
}
function flag(c,x,y,side=1) {
  c.save()
  c.translate(x,y)
  const size=page.clientWidth<540?1.22:1
  c.scale(side*size,size)
  c.strokeStyle = '#172827'
  c.lineWidth = 2.2
  c.lineJoin = c.lineCap = 'round'
  c.beginPath()
  c.moveTo(0,0)
  c.lineTo(0,-62)
  c.stroke()
  c.fillStyle = '#fc5329'
  c.beginPath()
  c.moveTo(0,-60)
  c.quadraticCurveTo(10,-62,26,-52)
  c.lineTo(0,-43)
  c.closePath()
  c.stroke()
  c.fill()
  c.restore()
}
// Save strokes rather than a copy of the full photo on every pen lift.
let draft = {image:null, lines:[]}
const history = []
let sample, connected = false, drawing = false, loading = false
let pointer, line, cursor
let studio=false,kit=false
function chooseKit(on){
  kit=studio && !!on
  $('kit').setAttribute('aria-pressed',String(kit))
  $('kit').setAttribute('aria-label','Ruler and eraser')
  $('kit').title=kit?'Put the ruler and eraser away':'Add a ruler and an eraser'
  show('supplies',kit && drawing)
}
function toolState() {
  const blank = !draft.lines.length && !draft.image
  $('start').disabled = loading || !connected || blank || !!line
  $('undo').disabled = loading || !history.length
  $('clear').disabled = loading || blank
  $('sample').disabled = loading || !sample
  $('upload').disabled = loading
  $('kit').disabled=loading||!!line
}
function ink(points) {
  if(!points.length) return
  const size = Math.max(2,page.width / 110)
  ctx.lineWidth = size
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = ctx.fillStyle = '#141918'
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const pt of points) ctx.lineTo(...pt)
  if (points.length === 1) {
    ctx.arc(...points[0], size/2, 0, Math.PI*2)
    ctx.fill()
  } else ctx.stroke()
}
function previewCourse({w,h,start,goal}) {
  setupOverlay(w,h)
  goalFlag(goal,w)
  drawPip(start[0],start[1],0,0,false,'')
}
function paint() {
  const img = draft.image
  resize(img?.naturalWidth || img?.width || 1440, img?.naturalHeight || img?.height || 832)
  if(img) ctx.drawImage(img,0,0,page.width,page.height)
  draft.lines.forEach(ink)
  if(cursor) {
    ctx.lineWidth = page.width/250
    ctx.strokeStyle = '#e94720'
    ctx.beginPath()
    ctx.arc(...cursor, page.width/70, 0, Math.PI*2)
    ctx.stroke()
  }
  const preview=img && img.layout && !draft.lines.length && !line
  $('surface').className=img?.layout?'scene':img && img!==sample?'photo':''
  show('world',preview)
  if(preview) {
    previewCourse(img.layout)
    headline(img===sample||img.name==='Your drawing'?'Can Pip cross?':img.name, img===sample?'Draw on the page or let Pip try the canyon with just this photo.':img.name==='Your drawing'?'Try the canyon or draw a new route across the page.':'Add a line to change the route, or let Pip try it as is.')
  } else {
    headline('Draw a way out',img?'Pip goes from the leftmost ledge to the rightmost.':'Draw ledges from left to right. Leave small gaps for Pip to jump.')
  }
  if(preview&&img.name==='Your drawing'&&savedBox){
    headline('Draw something Pip can’t solve.','Change a line, or let him try this page.')
  }else if(preview&&img.layout===practicePage){
    $text('reason','This is the original drawing. Change a line or let Pip try it again.')
  }else if(kit && preview) {
    $text('reason',img?.name==='Your drawing'&&savedBox?'Try the Box drawing in practice. Pip picks the tools.':'Pip can use a ruler, an eraser and the pencil in the photo.')
  }
  toolState()
}
function save() {
  history.push(draft)
  if(history.length > 100) history.shift()
}
function replace(image) {
  previous=null
  save()
  line = pointer = cursor = null
  draft = {image,lines:[]}
  fail('')
  paint()
}
function finishStroke() {
  if(line) {
    save()
    draft = {...draft,lines:[...draft.lines,line]}
  }
  pointer = line = cursor = null
  paint()
}
function point(e) {
  const rect = page.getBoundingClientRect()
  return [clamp((e.clientX-rect.left)*page.width/rect.width,page.width),
          clamp((e.clientY-rect.top)*page.height/rect.height,page.height)]
}
let previous,compare
function hideComparison(){
 compare=null
 show('compare',false)
}
function compareDraft(){
 const now=attempt(draft,result)
 compare=comparison(previous,now)
 if(now)previous=now
 if(!compare)return
 $text('oldMoves','Before · '+compare.before.moves+' moves')
 $text('newMoves','Now · '+compare.after.moves)
 $('oldMoves').setAttribute('aria-label',compare.before.moves+' moves before')
 $('newMoves').setAttribute('aria-label',compare.after.moves+' moves now')
 $('paths').setAttribute('aria-pressed','true')
 $text('paths','Hide paths')
 show('compare',true)
 if(!box||result.playable&&result.card)headline('Pip made it!',compare.detail)
 display(last)
}
$('paths').onclick=()=>{
 if(!compare)return
 const on=$('paths').getAttribute('aria-pressed')!=='true'
 $('paths').setAttribute('aria-pressed',String(on))
 $text('paths',on?'Hide paths':'Show paths')
 display(last)
}
function edit() {
  hideComparison()
  drawing = true
  result=null
  chooseKit(kit)
  show('proposal',false)
  show('recording',!!window.PIP_RECORD)
  for(const name of ['tools','start']) show(name,true)
  for(const name of ['approval','end','world','trail','resume']) show(name,false)
  inventory({version:1,held:0})
  moves()
  page.tabIndex=0
  page.setAttribute('aria-label','Draw black lines here')
  fail('')
  paint()
}
function pageOption(pic){
  const button=document.createElement('button')
  const name=document.createElement('span')
  name.textContent=pic.name
  pic.alt=''
  pic.draggable=false
  button.append(pic,name)
  if(pic.kit) button.className='packed'
  button.onclick=()=>{chooseKit(pic.kit);replace(pic);$('examples').close()}
  $('pages').append(button)
}
function drawingInputs() {
  $('photo').disabled=false
  page.setAttribute('aria-describedby','keyboard')
  $('kit').onclick=()=>{chooseKit(!kit);paint()}
  page.onpointerdown = e => {
    if(!drawing || loading || e.button !== 0 || !e.isPrimary || pointer != null) return
    e.preventDefault()
    if(cursor) finishStroke()
    pointer = e.pointerId
    page.setPointerCapture(pointer)
    line = [point(e)]
    paint()
    ink(line)
  }
  page.onpointermove = e => {
    if(e.pointerId !== pointer) return
    const prev = line.length-1
    const events = e.getCoalescedEvents?.()
    for(const p of events?.length ? events : [e]) line.push(point(p))
    ink(line.slice(prev))
  }
  page.onpointerup = e => {
    if(e.pointerId !== pointer) return
    line.push(point(e))
    finishStroke()
  }
  page.onlostpointercapture = e => { if(e.pointerId === pointer) finishStroke() }
  page.onkeydown = e => {
    if(!drawing || loading || pointer != null) return
    const direction = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
    if(!direction && e.key !== ' ') return
    e.preventDefault()
    cursor ||= [page.width*.1,page.height*.65]
    if(direction) {
      cursor = direction.map((dir,i) => clamp(cursor[i]+dir*page.width/(e.shiftKey?24:144),i?page.height:page.width))
      if(line) line.push(cursor)
    } else if(!e.repeat) {
      if(line) { const here=cursor; finishStroke(); cursor=here }
      else line=[cursor]
    }
    paint()
    if(line) ink(line)
  }
  page.onblur = () => { if(cursor) finishStroke() }
  $('undo').onclick = () => {
    if(!history.length) return
    line = pointer = cursor = null
    draft = history.pop()
    if(previous?.base!==draft.image)previous=null
    paint()
  }
  $('clear').onclick = () => replace(null)
  const openCamera=cameraInput(api,replace,pip,flag)
  $('sample').onclick = () => {$('examples').showModal();focus($('sampleTitle'))}
  $('cancelSamples').onclick=()=>$('examples').close()
  $('examples').onclose=()=>focus($('sample'))
  $('upload').onclick = () => $('photo').click()
  $('photo').onchange = async () => {
    const file = $('photo').files[0]
    if(!file) return
    $('photo').value=''
    const url = URL.createObjectURL(file)
    loading = true
    toolState()
    try {
      const img=await decode(url)
      const scale=Math.min(1,1700/Math.max(img.naturalWidth,img.naturalHeight))
      // Keep only the resized page in undo history, never a full camera image.
      const base=document.createElement('canvas')
      base.width=Math.max(1,Math.round(img.naturalWidth*scale))
      base.height=Math.max(1,Math.round(img.naturalHeight*scale))
      const c=base.getContext('2d')
      c.fillStyle='white'
      c.fillRect(0,0,base.width,base.height)
      c.drawImage(img,0,0,base.width,base.height)
      openCamera(base)
    }
    catch { fail('Couldn’t open that photo. Try a JPEG or PNG.') }
    finally {
      URL.revokeObjectURL(url)
      loading = false
      toolState()
    }
  }
}

function pencil(points) {
  if(points.length<3) return
  const path = new Path2D()
  let max = 0, a, angle
  for(const [i,p] of points.entries()) {
    if(i===0) path.moveTo(...p)
    else path.lineTo(...p)
    const q = points[(i+1)%points.length]
    const dx = q[0]-p[0], dy = q[1]-p[1]
    if(Math.hypot(dx,dy)>max) {
      max = Math.hypot(dx,dy)
      a = p
      angle = Math.atan2(dy,dx)
    }
  }
  if(!max) return
  path.closePath()
  const c = overlay
  c.save()
  c.fillStyle='#ffb439'
  c.strokeStyle='#172827'
  c.lineWidth=1.6
  c.stroke(path)
  c.fill(path)
  c.clip(path)
  c.translate(...a)
  c.rotate(angle)
  c.fillStyle='#ffe278'
  c.fillRect(-10,-3,max+20,6)
  c.fillStyle='#ed5b33'
  c.fillRect(max-11,-40,42,80)
  c.fillStyle='#172827'
  c.fillRect(max-12,-40,2,80)
  c.restore()
}


let tracking=false, session=null, result, frame, last, timer, generation = 0, busy = false
let activeMove = -1, track = [], box = false
const seek = $('seek')
const notebook = $('notebook')
const starter = {held:0,version:1,taped:false}
function clock(n) { return (n/fps).toFixed(1)+'s' }
function setupOverlay(w,h) {
  world.width=w*2
  world.height=h*2
  overlay.scale(2,2)
}
function goalFlag([x,y],w) {
  flag(overlay,x,y,x+(page.clientWidth<540?35:28)>w?-1:1)
}
function drawPip(x,y,t,v,jumping,mood) {
  const scale=page.clientWidth<540?1.32:1.04
  overlay.save()
  overlay.translate(x,y)
  overlay.scale(v<-.05?-scale:scale,scale)
  pip(overlay,0,-10,t,v,jumping,mood,false)
  overlay.restore()
}
function headingFor(step) {
  if(!step) return 'Pip is thinking'
  const {action:a,accepted,feedback}=step
  if(accepted){
    if(step.command==='extract_object eraser')return 'An eraser!'
    if(step.command==='extract_object ruler')return 'A longer reach'
    if(step.stepUp)return 'A step up'
  }
  if(!accepted) {
    if(a==='human') return 'Kept the cutout'
    if(a==='stop') return 'Pip stopped'
    if(feedback.includes('already tested')) return 'Trying again'
    if(shortfall(step)) return 'Too short!'
    if(feedback.includes('Bridge fell')) return 'It won’t hold'
    if(feedback.includes('Already joined')) return 'Already taped'
    return ({place_object:'No bridge yet',jump:'Missed the jump',walk:'No way through',extract_object:'Can’t take another',tape_objects:'Can’t tape those',push:'It won’t budge',list_versions:'History checked',ask_restore:'Can’t restore yet'})[a] || 'Trying again'
  }
  return ({
    extract_object:'Got a pencil!', tape_objects:'Taped together!', place_object:'Building a bridge',
    jump:'Taking a leap', walk:'On the move', push:'A little push',
    list_versions:feedback.includes('Found')?'Found the original':'Checking past versions',
    ask_restore:'Restore the photo?',human:'The pencil’s back!'
  })[a] || 'Pip is thinking'
}
// A rejected rollout has no committed trajectory. Compare the measured span
// with the facing edges only when the supporting platform is unambiguous.
function shortfall(step) {
  if(result.kit)return
  if(step?.action!=='place_object' || step.accepted || !step.feedback.includes('Bridge fell')) return
  const entry=track.find(t=>t.step===step)
  if(!entry?.before.held) return
  const [x,y]=result.frames[step.frame]
  const supports=result.surfaces.filter(s=>x>=s.x1 && x<=s.x2 && y+9>=Math.min(s.y1,s.y2)-6 && y+9<=Math.max(s.y1,s.y2)+6)
  const [source]=supports
  const target=result.surfaces.find(s=>s.id===step.target)
  if(supports.length!==1 || !target || source===target) return
  const [left,right]=source.x1<target.x1?[source,target]:[target,source]
  const {span,overlap}=window.PREVIEW
  const length=entry.before.taped?2*span-overlap:span
  if(right.x1-left.x2<=length) return
  return {a:left.x2,b:right.x1,top:left.y2,far:right.y1,length}
}
// Show the measured mismatch only for a real failed placement preview.
function checkSpan(index){
 const event=track[index]
 if(event?.after.hand?.some(x=>x!=='pencil'))return
 if(!event || !['list_versions','ask_restore'].includes(event.step.action) || event.after.held!==1)return
 for(const item of track.slice(0,index+1).reverse()){
   const p=mismatch(item.step)
   if(p && event.step.bridge?.command!==p.command)continue
   if(!p)continue
   const dest=result.surfaces.find(s=>s.id===p.command.split(' ')[1])
   const [x,y]=result.frames[item.from]
   const here=result.surfaces.find(s=>s.x1<=x&&s.x2>=x&&Math.abs(s.x2+p.gap-dest.x1)<1)
   if(here)return {a:here.x2,b:dest.x1,top:here.y2,far:dest.y1,length:p.length}
 }
}
async function measure({a,b,top,far,length}){
  // The cutout is still in inventory. Animate the projection from its
  // actual position on the photo to the measured failed test on the paper.
  const source=$('pocket').getBoundingClientRect()
  const dest=page.getBoundingClientRect()
  const x=dest.x+(a+b)*dest.width/(2*result.w)
  const y=dest.y+Math.max(14,Math.min(top,far)-32)*dest.height/result.h
  const dx=source.x+source.width/2-x,dy=source.y+source.height/2-y
  const p=document.createElement('i')
  p.className='measure'
  const w=length*dest.width/result.w,h=Math.max(5,8*dest.width/result.w)
  Object.assign(p.style,{width:w+'px',height:h+'px',left:x-w/2+'px',top:y-h/2+'px'})
  document.body.append(p)
  try{
    await p.animate([
     {transform:'translate('+dx+'px,'+dy+'px) rotate(-12deg) scale('+source.width/w+')'},
     {transform:'translate('+dx*.45+'px,'+(dy*.45-65)+'px) rotate(10deg)',offset:.52},
     {transform:'translate(0,0) rotate(0)'}
    ],{duration:570,easing:'ease-in-out'}).finished
  }catch{}finally{p.remove()}
}
function compareSpan({a,b,top,far,length}) {
  const c=overlay
  const y=Math.max(14,Math.min(top,far)-32)
  const left=(a+b-length)/2,right=left+length
  c.save()
  c.strokeStyle='#a63617'
  c.lineWidth=2.3
  c.setLineDash([5,4])
  c.beginPath()
  c.moveTo(a,top)
  c.lineTo(a,y-10)
  c.moveTo(b,far)
  c.lineTo(b,y-10)
  c.moveTo(a,y)
  c.lineTo(b,y)
  c.stroke()
  c.restore()
  if(y>42){
    const size=page.clientWidth<540?30:21
    c.save()
    c.font=size+'px Hand, sans-serif'
    c.textAlign='center'
    c.lineJoin='round'
    c.lineWidth=7
    c.strokeStyle='#ffedcd'
    c.fillStyle='#883319'
    const text=(b-a-length)+' px short'
    c.strokeText(text,(a+b)/2,y-18)
    c.fillText(text,(a+b)/2,y-18)
    c.restore()
  }
  pencil([[left,y-4],[right,y-4],[right,y+4],[left,y+4]])
}
function noteFor(step) {
  const {action:a,target,accepted}=step
  const to=target?.startsWith('E')?' onto the eraser':target?.startsWith('L')?' to ledge '+target.slice(1):''
  if(a==='human') return accepted?'Restore the original photo':'Skip the restore'
  if(a==='stop') return 'Stopped short of the flag'
  if(a==='extract_object' && target)return 'Pick up the '+target
  if(a==='place_object'&&step.placement?.height)return 'Set down the eraser'
  if(step.stepUp)return 'Set down the eraser'
  if(a==='tape_objects'&&result?.kit)return 'Tape the pieces together'
  const name=({
    walk:'Walk'+to,jump:'Jump'+to,push:'Push '+target,extract_object:'Take a pencil from the photo',
    tape_objects:'Tape the pencils together',place_object:'Build a bridge'+to,
    list_versions:'Check the photo history',ask_restore:'Ask to restore the photo'
  })[a] || step.command
  return name+(accepted?'':' (failed)')
}
// Same-frame events (including rejected commands) each get a turn on the replay clock.
// Only recorded physics frames determine the position of Pip and the bridge.
function timeline(steps) {
  let tick=0
  let items=starter
  return steps.map(step=>{
    const {action,accepted,frame:from,end}=step
    const begin=tick
    const before=items
    items={...before,hand:[...(before.hand||[])],taken:[...(before.taken||[])]}
    if(accepted) {
      if(action==='extract_object') {
        if(!step.target)items.version++
        else items.taken.push(step.target)
        items.hand.push(step.target||'pencil')
        items.held++
      }
      if(action==='tape_objects') items.taped=true
      if(action==='place_object'){
        step.stepUp=items.hand[0]==='eraser'
        items.hand.splice(0,items.taped?2:1)
        items.held=items.hand.length
        items.taped=false
      }
      if(action==='human') items.version=3
    }
    tick+=Math.max(end-from,action==='ask_restore'?54:36)
    return {begin,until:tick,from,end,before,after:items,step}
  })
}
function revisions(n){
  const strip=$('revisions')
  if(strip.childElementCount===n)return
  while(strip.childElementCount>n)strip.lastChild.remove()
  for(let i=strip.childElementCount+1;i<=n;i++){
    const label=document.createElement('span')
    const pic=document.createElement('img')
    pic.src=window.PHOTOS[(i+1)%2]
    pic.alt=['Original','Cutout','Restored original','Second cutout'][i-1]
    label.append(pic,'v'+i)
    strip.append(label)
  }
  $text('caption',['','pencil.jpg','Pencil removed','Original restored','Two pencils taken'][n])
}
function inventory({version,held,taped,hand=[],taken=[]}) {
  const tray=$('tray')
  show('tray',result?.kit)
  if(result?.kit) {
    tray.classList.toggle('spent',taken.includes('ruler'))
    tray.classList.toggle('used',taken.includes('eraser'))
    tray.setAttribute('aria-label','Supplies left, '+(['ruler','eraser'].filter(t=>!taken.includes(t)).join(' and ')||'none'))
  }
  revisions(version)
  const cut=version>0 && version%2===0
  const photo=$('picture')
  const src=window.PHOTOS[cut?1:0]
  if(photo.dataset.tools===hand.join(',') && photo.dataset.version===String(version) && photo.dataset.held===String(held) && photo.dataset.joined===String(!!taped)) return
  photo.dataset.tools=hand.join(',')
  photo.dataset.version=version
  photo.dataset.held=held
  photo.dataset.joined=!!taped
  if(photo.src!==src) photo.src=src
  photo.alt=cut?'Pencil-shaped hole in the photo':'A yellow pencil'
  $text('version',version?'v'+version:'')
  const pocket=$('pocket')
  pocket.className=taped?'joined':held===2?'pair':''
  show('pocket',held>0)
  for(const [i,el] of [...pocket.children].entries())el.className=hand[i]||''
  pocket.setAttribute('aria-label',hand.length?hand.join(taped?' taped to ':' and '):taped?'Two pencils taped together':held===2?'Two pencils':'One pencil')
}
function highlight(index) {
  const list=$('moves')
  list.children[activeMove]?.classList.remove('active')
  activeMove=index
  list.children[index]?.classList.add('active')
}
function ending() {
  if(judge && result.stage==='stuck') {
    const skipped=result.steps.some(s=>s.action==='human'&&!s.accepted)
    return headline('Pip stopped short',skipped?'The cutout stayed in Box. Pip needed a second pencil.':'Open Notebook to see what Pip tried.')
  }
  if(judge && result.stage==='invalid')return headline('Couldn’t open Twin canyons','Try again later or play in local practice.')
  switch(result.stage) {
    case 'solved':
      if(!offline&&result.edit) return headline('Pip made it!','That one red ledge gave Pip a way across.')
      if(!offline&&result.kit&&!box) {
        const used=result.steps.filter(s=>s.accepted&&s.action==='extract_object').map(s=>s.target||'pencil')
        const names=[...new Set(used)].map(m=>m==='pencil'&&used.filter(t=>t===m).length>1?'both pencils':'the '+m).join(' and ')
        return headline('Pip made it!',used.length?'Pip used '+names+'.':'Pip left every tool untouched.')
      }
      return headline('Pip made it!',offline?'':box?(result.card?(result.playable?'Pip saved this game and a postcard in Box.':'Pip saved the postcard. The game file failed.'):'The postcard couldn’t be saved.'):result.version===4?'Add a ledge in the gap. Will Pip still need the pencil?':'Try drawing a wider gap.')
    case 'invalid': return headline('Where’s the path?',offline?'Pip couldn’t find the ledges.':result.reason.includes('boundary')?'Leave white space above the ledges.':result.reason.includes('ink')?'Crop the photo to one path. Leave out any notes.':'Draw a ledge on each side of the page.')
    case 'error': return headline('Game paused',result.reason)
    case 'stuck': {
      if(result.suggestion)return headline('One more ledge?',result.suggestion.requiresRestore?'Pip tested the red ledge. He’ll need a photo restore too.':'Pip found a way across with the red ledge. Try it?')
      const lastStep=result.steps.at(-1)
      if(!offline && lastStep?.command==='stop' && lastStep.scout){
        const tests=result.steps.reduce((n,s)=>n+(s.scout?.tested||0),0)
        const detail=tests>0 ? 'Pip found no route in '+tests+' physics '+(tests===1?'test.':'tests.') : lastStep.feedback
        return headline('Pip got stuck',detail+' See what he tried in Notebook.')
      }
      const count=result.steps.filter(s=>s.action!=='human').length
      const why=result.steps.at(-1)?.action==='stop'?'Pip stopped before the flag.':'Pip used all '+count+' moves.'
      return headline('Pip got stuck',offline?(paired?why:''):'Try adding a ledge or narrowing a gap.')
    }
  }
}
function display(n) {
  const wasAtEnd=frame===last
  frame=n
  let real=n, index=track.length-1
  if(offline) {
    seek.value=n
    seek.setAttribute('aria-valuetext',clock(n))
    $text('time',clock(n)+' / '+clock(last))
    index=n===0?-1:track.findIndex(t=>n<=t.until)
    const t=track[index]
    real=t?Math.min(t.end,t.from+n-t.begin):0
    if(n===last) ending()
    else if(index!==activeMove || !n || wasAtEnd) {
      if(!t&&field) {
        const name=result.edit?'With Pip’s ledge':result.kit?'Extra tools':'Pencil only'
        const outcome=result.stage==='solved'?'Reached the flag':result.stage==='invalid'?'Unreadable':'Stopped short'
        headline('Drawing '+runs[drawingIndex].id,name+' · '+outcome)
      }
      else if(!t) headline('Can Pip cross?',souvenir?(savedBox?'A real Box run, recorded on Fly.io. Press play.':'Press play to watch the original run.'):'Pick a drawing and press play.')
      else headline(headingFor(t.step))
    }
  }
  if(activeMove!==index) highlight(index)
  const {w,h,frames,goal,stage}=result
  const current=track[index]
  // Keep the carried pencil visible during the approach, until its body appears.
  const putting=current?.step.action==='place_object' && current.step.accepted
  const approaching=putting && frames[real]?.[2].length===frames[current.from]?.[2].length
  const items=approaching?current.before:current?.after || starter
  if(offline || approaching) inventory(items)
  else inventory({...items,version:result.version,held:result.held})
  const c=overlay
  c.clearRect(0,0,w,h)
  if(result.edit)ledge(c,result.edit,false)
  if(result.suggestion)ledge(c,result.suggestion,true)
  if(goal) goalFlag(goal,w)
  if(!frames[real]) return
  const [x,y,polygons,materials]=frames[real]
  if(current?.step.accepted&&current.step.action==='jump'&&real>current.from){
    // Leave a chalk trail along the committed flight, never an invented path.
    c.save()
    c.fillStyle='#09474599'
    for(let i=Math.max(current.from,real-22);i<real;i++){
      if(i%3)continue
      const [x0,y0]=frames[i]
      c.beginPath()
      c.arc(x0,y0,2,0,Math.PI*2)
      c.fill()
    }
    c.restore()
  }
  polygons.forEach((p,i)=>materials?.[i]&&materials[i]!=='pencil'?stationery(c,p,materials[i]):pencil(p))
  const short=shortfall(current?.step) || checkSpan(index)
  if(short && !(tracking && current?.step.action==='list_versions')) compareSpan(short)
  $('pocket').classList.toggle('measuring',!!short)
  const [px,py]=frames[Math.max(0,real-1)]
  // Tape belongs to the two shapes in one composite, even when another
  // bridge is already on the paper.
  for(let k=0;k<=index;k++){
    const t=track[k]
    if(!t?.step.accepted||t.step.action!=='place_object'||!t.before.taped)continue
    const n=frames[t.from][2].length
    if(polygons.length>=n+2)bind(c,polygons.slice(n,n+2),materials?.slice(n,n+2))
  }
  if(compare&&n===last&&$('paths').getAttribute('aria-pressed')==='true')paths(c,compare)
  const happy=stage==='solved' && n===last
  drawPip(x,y+9,happy?0:real/fps,x-px,Math.abs(y-py)>.6,happy?'happy':current?.step.accepted===false?'worry':'')
}
function pause() {
  cancelAnimationFrame(timer)
  timer=null
  $text('play',frame===last && last>0?'Replay':'Play')
}
function animate(until) {
  if(frame>=until || (!offline && reduced.matches)) {
    display(until)
    return Promise.resolve()
  }
  $text('play','Pause')
  const origin=frame
  const start=performance.now()
  return new Promise(resolve=>{
    function tick(now) {
      const n=Math.min(until,origin+Math.floor(Math.max(0,now-start)*fps/1000))
      if(n!==frame) display(n)
      if(n===until) { pause(); resolve() }
      else timer=requestAnimationFrame(tick)
    }
    timer=requestAnimationFrame(tick)
  })
}
$('play').onclick = () => {
  if(timer!=null) return pause()
  if(frame===last) display(0)
  animate(last)
}
seek.oninput=()=>{ display(Number(seek.value)); pause() }
$('notes').onclick=()=>{
  if(offline) pause()
  moves()
  notebook.showModal()
  notebook.scrollTop=0
  focus($('bookTitle'))
}
function closeNotebook() {
  notebook.close()
  focus($('notes'))
}
$('close').onclick=closeNotebook
notebook.oncancel=e=>{ e.preventDefault(); closeNotebook() }
function alternatives(step,index) {
  const panel=document.createElement('details')
  panel.className='previews'
  if(step.command==='stop')panel.open=true
  const summary=document.createElement('summary')
  summary.textContent='Preview'
  summary.setAttribute('aria-label','Alternatives for move '+(index+1))
  panel.append(summary)
  const body=document.createElement('div')
  if(step.annotation){
    const pic=document.createElement('img')
    pic.className='annotation'
    pic.alt='Drawing shown to Pip before this move, with an orange dot for Pip and a green flag at the goal.'
    pic.src=step.annotation
    pic.draggable=false
    body.append(pic)
  }
  if(step.scout){
    const why=document.createElement('p')
    why.textContent=step.scout.why
    body.append(why)
  }
  const known=step.remembered||[]
  const all=[...step.previews,...known]
  for(const p of all){
    if(p===known[0]){
      const separator=document.createElement('strong')
      separator.className='earlier'
      separator.textContent='From earlier moves'
      body.append(separator)
    }
    const row=document.createElement('div')
    const [action,target]=p.command.split(' ')
    const label=document.createElement('span')
    label.textContent=noteFor({action,target,command:p.command,accepted:true,stepUp:!!p.height})
    const status=document.createElement('span')
    const administrative=action==='ask_restore'||action==='list_versions'
    status.textContent=({blocked:'Blocked',possible:administrative?'Available':'Works',goal:'Reaches flag',loss:'Ends run'})[p.status]
    if(p.command===step.command){
      row.classList.add('picked')
      label.textContent+=' ✓'
      label.setAttribute('aria-label',label.textContent.slice(0,-2)+', chosen')
    }
    if(p.status==='blocked'||p.status==='loss') status.className='blocked'
    if(step.command==='stop' && p.status==='blocked' && p.detail)label.textContent+=' · '+p.detail
    row.append(label,status)
    body.append(row)
  }
  const key=document.createElement('small')
  key.textContent=all.some(p=>p.command===step.command)?'✓ Pip’s choice':'Pip chose an untested move.'
  body.append(key)
  panel.append(body)
  return panel
}
function moves() {
  const list=$('moves')
  const steps=result?.steps || []
  const visible=offline?steps.slice(0,activeMove+1):steps
  const guide=offline?(visible.length?'Choose a move to see it again.':'Press play to follow Pip’s moves.'):
    visible.length?'':'Pip’s moves will appear here when you start.'
  const edit=result?.edit||result?.suggestion
  const tested=edit?.moves?'Pip tested a '+edit.length+' px ledge in a copy of the drawing. It took '+edit.moves+' moves to reach the flag.':''
  $text('guide',tested||guide)
  show('guide',!!(tested||guide))
  // Append in place so a live decision cannot pull focus from the reader.
  if(!visible.length || offline) list.replaceChildren()
  visible.forEach((s,i)=>{
    if(i<list.childElementCount) return
    const li=document.createElement('li')
    if(!s.accepted) li.className='rejected'
    if(offline) {
      const button=document.createElement('button')
      button.textContent=noteFor(s)
      button.onclick=()=>{
        closeNotebook()
        display(track[i].begin+1)
        pause()
      }
      li.append(button)
    } else {
      const label=document.createElement('span')
      label.textContent=noteFor(s)
      li.append(label)
    }
    if(s.previews?.length||s.remembered?.length||s.annotation){
      li.classList.add('planned')
      li.append(alternatives(s,i))
    }
    list.append(li)
  })
  highlight(activeMove)
  $text('fingerprints',result?.history?.length&&!offline?('pencil.jpg · '+(box?'Box':'local')+' content hashes (shortened)\n'+result.history.map((v,i)=>'v'+(i+1)+'   '+v).join('\n')):'')
  $text('log',visible.map((s,i)=>{
    const trials=s.previews?.map(p=>p.command+' ('+p.status+') '+p.detail).join('\n')
    const cached=s.remembered?.map(p=>p.command+' ('+p.status+') '+p.detail).join('\n')
    return (i+1)+'. '+s.command+'\n'+s.feedback+(s.scout?'\n'+s.scout.tested+' new physics tests, '+s.scout.reused+' reused, '+s.scout.moves+' steps planned':'')+(trials?'\n\nPreviews\n'+trials:'')+(cached?'\n\nFrom earlier moves\n'+cached:'')
  }).join('\n\n'))
}
function screen() {
  hideComparison()
  drawing=false
  activeMove=-1
  track=[]
  result=null
  $('details').open=false
  for(const id of ['start','supplies','proposal','tools','approval','end','playback','world','resume','recording','trail']) show(id,false)
  moves()
  inventory(starter)
  page.tabIndex=-1
  page.setAttribute('aria-label',judge?'Twin canyons, three ledges with a flag on the right':'Submitted drawing')
  fail('')
}
function headline(title,reason='',loading=false) {
  $text('stage',title)
  $('stage').classList.toggle('busy',loading)
  $text('reason',reason)
  show('reason',!!reason)
}
async function present(next, token, initial, restored=false) {
  if(initial || next.image!==result.image) {
    const img=next.image && await decode(next.image)
    if(token!==generation) return
    const w=next.w || img?.naturalWidth || 720
    const h=next.h || img?.naturalHeight || 416
    resize(w*2,h*2)
    if(img) ctx.drawImage(img,0,0,page.width,page.height)
    setupOverlay(w,h)
    // Keep dark camera images on white. Scenery and guides never enter the submitted pixels.
    const pale=ctx.getImageData(0,0,page.width,page.height).data
    let light=0
    for(let i=0;i<pale.length;i+=388) if(Math.min(pale[i],pale[i+1],pale[i+2])>218) light++
    $('surface').className=light>pale.length/388*.8 && w/h>1?'scene':'photo'
  }
  const prior=restored?Math.max(0,next.frames.length-1):initial?0:last
  if(judge && initial)show('supplies',false)
  result=next
  track=timeline(result.steps)
  last=offline?track.at(-1)?.until || 0:Math.max(0,result.frames.length-1)
  seek.max=last
  moves()
  show('world',!!result.frames.length)
  tracking=!restored && !offline && result.steps.at(-1)?.action==='list_versions' && !reduced.matches
  display(Math.min(prior,last))
  if(offline) {
    pause()
    show('playback',!!last)
    if(souvenir||field)show('trail',true)
    if(field) {
      show('tryPage',true)
      $('tryPage').onclick=()=>{
        location.hash='try-'+runs[drawingIndex].id+'-'+(useOriginal?'classic':'kit')
        location.reload()
      }
    }
    return
  }
  const waiting=result.stage==='waiting', thinking=result.stage==='thinking'
  const step=result.steps.at(-1)
  show('trail',result.version>0)
  const gap=checkSpan(track.length-1)
  let detail=''
  if(gap)detail='One pencil won’t reach. Pip checked the file history.'
  else if(step?.action==='human'&&step.accepted)detail='The first pencil is still here.'
  else if(step?.action==='tape_objects'&&step.accepted)detail=step.scout?.why||'Two pencils, one bridge.'
  else if(step?.command==='extract_object ruler')detail=step.scout?.why||'The ruler spans 164 px.'
  else if(step?.command==='extract_object eraser')detail=step.scout?.why||'Pip can climb onto it.'
  else if(step?.action==='extract_object')detail=result.version===2?'The pencil is out of the photo.':'Same photo. Two pencils.'
  if(thinking || last>prior) headline(gap?'Too short!':headingFor(step),detail,!step&&thinking)
  if(gap && tracking){
    await measure(gap)
    tracking=false
    display(frame)
  }
  if(last>prior) await animate(last)
  show('approval',waiting)
  if(waiting) {
    if(judge) headline('Restore the photo?', 'Restoring writes a new version of pencil.jpg in Box so Pip can take a second pencil.')
    else headline('Bring it back?', 'Pip found the original in '+(box?'Box':'file history')+'. Restore it and he can take a second pencil.')
  } else if(!thinking) {
    ending()
    if(!judge) {
      $text('edit',result.edit?'Edit original':'Edit drawing')
      show('proposal',!!result.suggestion)
    }
    show('end',judge?!!(result.card||result.playable):!result.suggestion)
    show('card',!!result.card)
    show('game',!!result.playable)
    if(!judge && result.stage==='solved')compareDraft()
  }
  if(!thinking && !notebook.open && document.activeElement===document.body) focus($('stage'))
}
async function api(url, data) {
  if(judge) {
    if(!['/mode','/session','/start','/turn'].includes(url))throw Error('Unsupported request')
  } else if(window.pipLocal)return window.pipLocal(url,data)
  const res=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  if(!res.ok){
    const message=(await res.json().catch(()=>null))?.error
    throw Object.assign(Error(message||(judge?'':'Request failed')),{status:res.status})
  }
  return res.json()
}
function boxError({status,message}) {
  $('mode').classList.remove('online')
  const title=({401:'Session expired',403:'Session expired',429:'Live run limit reached',503:'Box is unavailable'})[status]
  headline(title||'Live game paused',status && message || 'Reload to check the last saved move or play in local practice.')
}
async function run(initial, approval=null, resume=null, repair=null) {
  if(busy || offline) return
  if(!initial && result?.stage!==(approval?'waiting':'thinking')) return
  busy=true
  const token=++generation
  if(initial) {
    if(judge)show('start',false)
    else screen()
    headline(judge?'Saving the sample':repair?'Adding the ledge':'Reading the drawing','',true)
  } else if(approval) {
    show('approval',false)
    headline(approval==='yes'?'Restoring the photo':'Keeping the cutout','',true)
  } else {
    show('resume',false)
    headline('Pip is thinking','',true)
  }
  try {
    let next=resume || (repair ? await api('/repair',repair) : initial ? await api('/start',judge?{}:{image:page.toDataURL('image/png'),kit})
      : await api('/turn',{turn:result.steps.length,approval,run:result.run}))
    while(token===generation) {
      await present(next,token,initial)
      initial=false
      if(next.stage!=='thinking') break
      // Short model calls can otherwise replace the outcome before it can be read.
      const step=next.steps.at(-1)
      const hold=!step||reduced.matches?0:step.frame===step.end?1450:step.end-step.frame<30?780:0
      const [reply]=await Promise.all([
        api('/turn',{turn:next.steps.length,approval:null,run:next.run}),
        new Promise(resolve=>setTimeout(resolve,hold))
      ])
      next=reply
    }
  } catch(e) {
    if(judge)boxError(e)
    else headline('Game interrupted',e.message?.startsWith('This ')?e.message:'Reload to check the last saved move.')
    show('end',!judge)
    show('card',false)
    show('game',false)
    if(!notebook.open) focus($('stage'))
  } finally { busy=false }
}
$('yes').onclick=()=>run(false,'yes')
$('no').onclick=()=>run(false,'no')

async function liveBox() {
  // The host chooses this mode before the bundle runs. Never bind the editor
  // or expose a file picker, even if the session checks fail.
  screen()
  for(const id of ['edit','keyboard','examples','camera']) $(id).remove()
  $('tools').replaceChildren()
  $('proposal').replaceChildren()
  show('practiceLink',true)
  $text('mode','Live Box')
  $('mode').classList.add('live')
  headline('Twin canyons','Checking for a saved crossing.',true)
  try {
    const course=window.PAGES.find(p=>p.name==='Twin canyons')
    const image=await decode(course.src)
    resize(image.naturalWidth,image.naturalHeight)
    ctx.drawImage(image,0,0)
    $('surface').className='scene'
    previewCourse(course.layout)
    show('world',true)
    show('supplies',true)
    const [mode,saved]=await Promise.all([api('/mode'),api('/session')])
    if(!mode.judge || !mode.studio || mode.storage!=='Box')throw Error('Live Box unavailable')
    box=true
    $('mode').classList.add('online')
    $text('model',mode.model+' · Live Box')
    if(saved) {
      await present(saved,++generation,true,true)
      // Reloading only reads the saved frame. Further writes need a click.
      if(saved.stage==='thinking') {
        headline('Twin canyons','Pip’s last move is saved.')
        show('resume',true)
        $('resume').onclick=()=>run(false)
      }
      return
    }
    headline('Twin canyons','Starting stores one sample photo in a Box test account.')
    show('start',true)
    $('start').disabled=false
    $('start').addEventListener('click',()=>run(true),{once:true})
  } catch(e) { boxError(e) }
}
async function live() {
  drawingInputs()
  $('start').onclick=()=>run(true)
  $('accept').onclick=()=>{
    if(result?.suggestion)run(true,null,null,{run:result.run,turn:result.steps.length})
  }
  $('decline').onclick=()=>{edit();focus($('start'))}
  $('edit').onclick=()=>{ edit(); focus($('start')) }
  edit()
  loading=true
  toolState()
  const [mode,picture,saved]=await Promise.allSettled([api('/mode'),decode(window.PAGES?.[0].src||'/sample.png'),api('/session')])
  if(mode.status==='fulfilled') {
    connected=true
    const {storage,model}=mode.value
    box=storage==='Box'
    studio=!!mode.value.studio
    show('kit',studio)
    $text('mode',box?'Box':'Practice')
    $('mode').classList.add('online')
    $text('model',model+' · '+(box?'Box storage':'Local files'))
  } else {
    $text('mode','Offline')
    fail('Couldn’t reach the game server. Reconnect and reload this page.')
  }
  if(picture.status==='fulfilled'){
    draft.image=sample=picture.value
    for(const [i,page] of (window.PAGES||[{name:'Canyon',layout:window.PREVIEW}]).entries()){
      if((page.kit&&!studio)||(page.classicOnly&&studio))continue
      const pic=i?await decode(page.src):sample
      pic.kit=!!page.kit
      pic.name=page.name
      pic.layout=page.layout
      pageOption(pic)
    }
  }
  if(saved.value && ['thinking','waiting'].includes(saved.value.stage)){
    session=saved.value
    show('resume',true)
    $('resume').onclick=async()=>{
      if(busy)return
      chooseKit(session.kit)
      const img=await decode(session.image)
      draft={image:img,lines:[]}
      run(true,null,session)
    }
  }
  if(practicePage){
    chooseKit(trial[2]==='kit')
    const pic=await decode(practicePage.ink)
    pic.name='Drawing '+practicePage.id
    pic.layout=practicePage
    draft.image=pic
    show('backPage',true)
    $('backPage').onclick=()=>{location.hash=practicePage.id;location.reload()}
  }
  if(window.PIP_RECORD){
    const r=window.PIP_RECORD
    chooseKit(r.kit)
    const pic=await decode(r.original||r.image)
    pic.name='Your drawing'
    pic.layout={start:r.start,goal:r.goal,w:r.w,h:r.h}
    draft.image=pic
    previous=attempt(draft,r)
    $text('recording',savedBox?'Watch the Box run':'Watch the original run')
    show('recording',true)
    $('recording').onclick=()=>{
      const u=new URL(location.href);u.hash='box';location.assign(u.href);location.reload()
    }
  }
  loading=false
  paint()
}
async function choose(index) {
  const token=++generation
  drawingIndex=index
  pause()
  screen()
  headline('Opening drawing')
  Array.from($('picker').children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)))
  if(field){
    show('amended',!!runs[index].amended)
    if(!runs[index].amended)amended=false
    $('withMemory').setAttribute('aria-pressed',String(!amended&&!useOriginal))
    $('original').setAttribute('aria-pressed',String(useOriginal))
    $('amended').setAttribute('aria-pressed',String(amended))
    $text('model','Scout · '+(amended?'Edited course':useOriginal?'Original release':'Extra tools')+' · Recorded practice')
  }
  try { await present(amended?runs[index].amended:useOriginal?runs[index].original:runs[index],token,true) }
  catch { if(token===generation) headline('Couldn’t open this drawing') }
}
function replay() {
  $text('mode','Replay')
  $text('model','Qwen3.5 9B · '+(runs[0]?.id?'All tools':'Sketchbook')+' · Recorded decisions')
  if(souvenir){
    $text('mode',savedBox?'Box replay':'Replay')
    $text('model',window.PIP_RECORD.planner+(savedBox?' · Recorded on a Sprite with Box':' · Recorded in practice'))
    show('picker',false)
    const back=document.createElement('button')
    back.textContent='Change the drawing'
    back.className='practice'
    back.onclick=()=>{location.hash='';location.reload()}
    $('book').after(back)
    choose(0)
    return
  }
  if(paired){
    show('variants',true)
    if(field){
      $('variants').classList.add('proof')
      $('variants').setAttribute('aria-label','Recorded first attempts')
      $text('withMemory','Extra tools')
      $text('original','Pencil only')
      $('amended').onclick=()=>{if(!amended){amended=true;useOriginal=false;choose(drawingIndex)}}
    }else if(comparingSight){
      $('variants').classList.add('sight')
      $('withMemory').textContent='With drawing'
      $('original').textContent='Geometry only'
    } else if(comparingPlans) {
      $text('withMemory','Lookahead')
      $text('original','Memory only')
    }
    const changeVariant=original=>{
      amended=false
      useOriginal=original
      $('original').setAttribute('aria-pressed',String(original))
      $('withMemory').setAttribute('aria-pressed',String(!original))
      $text('model','Qwen3.5 9B · All Tools · '+(original?$('original'):$('withMemory')).textContent)
    }
    changeVariant(false)
    $('original').onclick=()=>{ if(!useOriginal){changeVariant(true);choose(drawingIndex)} }
    $('withMemory').onclick=()=>{ if(useOriginal||amended){changeVariant(false);choose(drawingIndex)} }
  }
  if(field)$('picker').className='proof'
  else if(runs[0]?.id) $('picker').style.gridTemplateColumns='repeat(5,minmax(0,1fr))'
  show('picker',true)
  runs.forEach((r,i)=>{
    const button=document.createElement('button')
    const id=r.id ?? String(i+1).padStart(2,'0')
    button.setAttribute('aria-label','Drawing '+id)
    const image=document.createElement('canvas')
    image.width=148
    image.height=88
    image.setAttribute('aria-hidden','true')
    decode(r.image).then(img=>{
      const brush=image.getContext('2d')
      brush.imageSmoothingQuality='high'
      brush.drawImage(img,0,0,image.width,image.height)
    })
    const caption=document.createElement('span')
    caption.textContent=id
    if(field){
      const mark=document.createElement('span')
      const solved=r.stage==='solved'
      mark.textContent=solved?'✓':r.amended?.stage==='solved'?'+':'×'
      mark.className=solved?'passed':'blocked'
      const outcome=solved?'reached flag':r.amended?.stage==='solved'?'needed an added ledge':'stopped'
      button.setAttribute('aria-label','Drawing '+id+', extra tools, '+outcome)
      button.title=outcome
      caption.append(' ',mark)
    }
    button.append(image,caption)
    button.onclick=()=>choose(i)
    $('picker').append(button)
  })
  const requested=Number(location.hash.slice(1))
  choose(Number.isInteger(requested)&&requested>=1&&requested<=runs.length?requested-1:0)
}
if(judge) liveBox()
else if(offline) replay()
else live()

