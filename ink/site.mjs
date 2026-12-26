// Build only the static judge site. Do not copy any server state or credentials.
// The byte-verified Box export remains untouched at the repository root.
import { readFileSync as file, writeFileSync as write, copyFileSync as copy, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const base=file('demo/studio.html','utf8')
function replaceOnce(text,marker,content){
 if(text.split(marker).length!==2)throw Error('Missing or ambiguous '+marker)
 return text.replace(marker,()=>content)
}
// A loopback-only preview must never end up in the Pages directory.
const trial=process.argv.includes('--preview-live')
const out=trial?'.state/live-test/site':'docs'
const live=trial?'http://127.0.0.1:17873/':'https://pip--ootb-spike-26dec--default--sami-299.sprites.app/'
mkdirSync(out,{recursive:true})
const trigger=`<button id="watch" type="button" aria-label="Watch the 45 second demo" aria-haspopup="dialog">
<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M10 8l6 4-6 4z" fill="currentColor"/></svg><span>Watch </span>45s</button>`
const dialog=`<dialog id="film" aria-labelledby="filmTitle">
<div class="row"><h2 id="filmTitle" tabindex="-1" autofocus>One pencil, twice.</h2>
<button type="button" aria-label="Close demo" id="exitFilm"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button></div>
<video preload="none" muted playsinline controls width="1280" height="720" data-src="Pip.mp4" aria-label="Pip playtests a drawing on a Fly Sprite. Silent with captions."></video>
<div class="transport">
<button id="toggleFilm" type="button" aria-label="Play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l12 8-12 8z" fill="currentColor"/></svg></button>
<input id="scrubFilm" type="range" min="0" max="44.8" step="0.1" value="0" aria-label="Demo position">
<span id="filmTime">0:00</span>
<button type="button" id="expandFilm" aria-label="Full screen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/></svg></button>
</div>
<nav aria-label="Explore the runs"><a href="Box.html" target="_blank" rel="noopener">Box files</a><a href="drawings.html" target="_blank" rel="noopener">16 first tries</a><a href="https://github.com/samicodesit/pip-out-of-the-box" target="_blank" rel="noopener">Source</a></nav>
</dialog>
<script>
{
 const film=document.getElementById('film'),watch=document.getElementById('watch'),movie=film.querySelector('video')
 const toggle=document.getElementById('toggleFilm'),scrub=document.getElementById('scrubFilm'),expand=document.getElementById('expandFilm')
 const label=document.getElementById('filmTime')
 // Native control bars can cover the captions and the photo version strip.
 movie.controls=false
 function update(){
  const t=movie.currentTime
  scrub.value=t
  label.textContent='0:'+String(Math.floor(t)).padStart(2,'0')
  scrub.setAttribute('aria-valuetext',label.textContent)
 }
 function transport(){
  const paused=movie.paused
  toggle.setAttribute('aria-label',paused?'Play':'Pause')
  toggle.querySelector('path').setAttribute('d',paused?'M7 4l12 8-12 8z':'M6 4h3v16H6zM15 4h3v16h-3z')
 }
 movie.onloadedmetadata=()=>{scrub.max=movie.duration;update()}
 movie.onplay=movie.onpause=transport
 movie.ontimeupdate=update
 toggle.onclick=movie.onclick=()=>movie.paused?movie.play().catch(()=>{}):movie.pause()
 scrub.oninput=()=>{movie.currentTime=Number(scrub.value);update()}
 expand.hidden=!(movie.requestFullscreen||movie.webkitEnterFullscreen)
 expand.onclick=async()=>{
   try {
    if(movie.requestFullscreen)await movie.requestFullscreen()
    else movie.webkitEnterFullscreen()
   } catch {window.open(movie.src,'_blank','noopener')}
 }
 document.addEventListener('fullscreenchange',()=>{movie.controls=document.fullscreenElement===movie})
 function launch(){
  if(film.open)return
  film.showModal()
  document.getElementById('filmTitle').focus({preventScroll:true})
  // Give the dialog a painted frame before attaching the media. WebKit
  // can advance its clock without painting when playback begins hidden.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(!film.open)return
   if(!movie.hasAttribute('src'))movie.src=movie.dataset.src
   movie.currentTime=0
   movie.play().catch(()=>{})
  }))
 }
 watch.onclick=launch
 function dismiss(){movie.pause();film.close()}
 film.oncancel=()=>movie.pause()
 document.getElementById('exitFilm').onclick=dismiss
 film.addEventListener('click',e=>{
   const b=film.getBoundingClientRect()
   if(e.target===film&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))dismiss()
 })
 film.addEventListener('close',()=>{
   if(film.open)return
   movie.pause()
   if(location.hash==='#film')history.replaceState(null,'',location.pathname+location.search)
   watch.focus({preventScroll:true})
 })
 if(location.hash==='#film')launch()
}
</script>`
const style=`
#watch{color:var(--blue);gap:0;padding:0 6px}
#watch svg{margin-right:7px}
#watch span{white-space:pre}
#film{width:min(94vw,1050px,calc((100dvh - 148px) * 1.7778));max-width:96vw;max-height:96dvh;padding:4px 12px 0;background:var(--warm);color:var(--ink);border:0;border-radius:8px;box-shadow:0 15px 70px #10252355}
#film::backdrop{background:#132524ac}
#film video{display:block;width:100%;height:auto;aspect-ratio:16/9;background:#172827}
#film .transport{display:flex;align-items:center;gap:8px;background:var(--ink);color:var(--warm);font-size:14px}
#film .transport button{width:44px}
#film .transport :focus-visible{outline:2px solid #ffc849;outline-offset:-3px}
#film input{accent-color:#ff854c;min-width:0;flex:1}
#filmTime{font-variant-numeric:tabular-nums;margin-right:5px}
#film h2{font-size:clamp(21px,3vw,30px);margin:7px 0 10px}
#film nav{display:flex;gap:12px;justify-content:center;align-items:center}
#film a{font-size:15px;text-underline-offset:3px;color:var(--blue)}
#exitFilm{width:44px}
@media(max-width:740px){#watch span{display:none}#watch{font-size:14px;padding:0 1px}#watch svg{margin-right:4px}.links{gap:10px}}
@media(max-width:520px){#mode{position:absolute;left:4.5%;top:52px;font-size:11px}header{padding-bottom:10px}#film nav{gap:6px;justify-content:space-around}#film a{padding:0 2px;font-size:14px}}
@media(max-width:380px){.brand h1{font-size:18px}.links{gap:6px}#watch{font-size:13px}#watch svg{width:17px}#notes{font-size:13px}#mode{top:49px}}
@media(max-width:520px){#mode{left:calc(4% + 43px);top:47px}}
@media(max-width:380px){#mode{left:calc(4% + 33px);top:45px}}
@media(max-height:360px) and (orientation:landscape){#film{width:min(96vw,calc((100dvh - 64px) * 1.7778))}#film nav{display:none}#film h2{font-size:19px}}
`
let page=replaceOnce(base,"default-src 'none';","default-src 'none'; media-src 'self';")
page=replaceOnce(page,'</head>', '<meta name="description" content="Draw a platform game. Watch Pip test your gaps, borrow a pencil from Box history and find another way when you change a line."><style>'+style+'</style></head>')
page=replaceOnce(page,'<button id="notes"',trigger+'<button id="notes"')
page=replaceOnce(page,'</body>',dialog+'</body>')
if(live){
 const play='<a id="liveBox" target="_blank" rel="noopener noreferrer" href="'+live+'" aria-label="Try the live Box crossing in a new tab">Try live Box <span aria-hidden="true">↗</span></a>'
 const replay='<button id="recording" hidden>Watch the Box run</button>'
 page=replaceOnce(page,replay,'<div class="boxOptions">'+play+replay+'</div>'+
   '<script>if(Date.now()>=Date.parse("2027-01-08T08:00:00Z"))document.getElementById("liveBox").remove()</script>')
 page=replaceOnce(page,'</head>',`<style>
 .boxOptions{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;column-gap:16px;margin-top:8px}
 .boxOptions:has(#recording[hidden]){display:none}
 .boxOptions #recording,.boxOptions #liveBox{margin:0;font-size:15px;white-space:nowrap;color:var(--blue)}
 #liveBox{gap:4px;padding:0 10px;border:1px solid currentColor}
 #liveBox:hover{background:#e5f2ea}
 #liveBox span{font:18px system-ui}
 </style></head>`)
 page=page.replaceAll('Watch the Box run','Watch replay')
}
write(out+'/index.html',page)
write(out+'/.nojekyll','')
copy('demo/Box.html',out+'/Box.html')
copy('demo/field-test.html',out+'/drawings.html')
copy('demo/Pip-in-45.mp4',out+'/Pip.mp4')
