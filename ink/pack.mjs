import {build as esbuild} from '../node_modules/esbuild/lib/main.js'
import {readFileSync as file,mkdirSync,writeFileSync as write,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'
import {render,courses} from './controls.mjs'
import {perceive} from './model.mjs'
import {pencil as measured} from '../src/vision.ts'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const build=options=>esbuild({absWorkingDir:process.cwd(),...options})
const data=(mime,path)=>'data:'+mime+';base64,'+file(path).toString('base64')
const font=(name,w)=>data('font/woff2','../node_modules/@fontsource/'+name+'/files/'+name+'-latin-'+w+'-normal.woff2')
let seed=17
const noise=Buffer.alloc(190*190*4)
for(let i=0;i<noise.length;i+=4){
 const n=(seed=seed*16807%2147483647)/2147483647
 noise.fill(n>.5?255:12,i,i+3);noise[i+3]=Math.floor(25*Math.abs(n-.5))
}
const grain='data:image/png;base64,'+(await sharp(noise,{raw:{width:190,height:190,channels:4}}).png().toBuffer()).toString('base64')
const art='data:image/webp;base64,'+(await sharp('../canyon/assets/alps.png').resize(1440).webp({quality:91}).toBuffer()).toString('base64')
const photos=['../fixtures/Unsharpened_Pencil.jpg','../evidence/v2.jpg'].map(path=>data('image/jpeg',path))
const sample=await render(courses.canyon)
const {start,goal,w,h}=await perceive(sample)
const pages=[]
for(const [name,path,kit=false] of [
 ['The canyon',courses.canyon],['Stepping stones',courses.chain],['The cliff',courses.hill],
 ['The ravine','M28 247 Q130 251 280 248 M429 248 Q520 248 689 254',true],
 ['High step',null,true],
 ['Twin canyons','M24 240 H130 M294 240 H400 M588 240 H696',true],
 ['The chasm','M28 250 H199 M522 250 H690',true]
]){
 const png=path===null?file('proof/first-look/drawing.png'):await render(path)
 if(name==='Twin canyons') {mkdirSync('dist',{recursive:true});write('dist/twin.png',png)}
 const {start,goal,w,h}=await perceive(png)
 pages.push({name,kit,classicOnly:path===courses.hill,src:'data:image/png;base64,'+png.toString('base64'),layout:{start,goal,w,h}})
}
const setup='window.PAGES='+JSON.stringify(pages)+';'+'window.PHOTOS='+JSON.stringify(photos)+';window.PREVIEW='+JSON.stringify({start,goal,w,h,span:measured.span,overlap:measured.overlap})+';'
const css=file('ui/style.css','utf8').replace('SCENERY',art).replaceAll('NOISE',grain).replace('FONT_HEAD',font('fraunces',900)).replace('FONT_TEXT',font('nunito-sans',700)).replace('FONT_HAND',font('kalam',700))
const b=await build({entryPoints:['ui/client.mjs'],bundle:true,format:'iife',target:'es2022',write:false,minify:true,legalComments:'inline'})
const credits=['Original paper landscape generated for this game. Pencil by CookieAreTheBest (CC0) https://commons.wikimedia.org/wiki/File:Unsharpened_Pencil.jpg',
...['nunito-sans','fraunces','kalam'].map(n=>n+'\n'+file('../node_modules/@fontsource/'+n+'/LICENSE','utf8')),
'Matter.js\n'+file('../node_modules/matter-js/LICENSE','utf8')].join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
function html(runs,extra=''){
 const js=setup+extra.replaceAll('</script','<\\/script')+'window.REPLAYS='+JSON.stringify(runs).replaceAll('<','\\u003c')+';'+b.outputFiles[0].text.replaceAll('</script','<\\/script')
 return file('ui/index.html','utf8').replace('</body>',()=>'<section hidden>'+credits+'</section></body>').replace('/*STYLE*/',()=>css).replace('/*BUNDLE*/',()=>js)
}
mkdirSync('dist',{recursive:true})
const {length,angle,pencil}=JSON.parse(file('../evidence/geometry.json'))
write('dist/geometry.json',JSON.stringify({length,angle,pencil}))
write('dist/sample.png',sample)
write('dist/168.png',await render('M24 240 H272 M448 240 H696'))
write('dist/index.html',html(null))
const {portableScript}=await import('./portable/build.mjs')
const offline=await portableScript()
const replay=null
const executable='window.PIP_RECORD='+JSON.stringify(replay).replaceAll('<','\\u003c')+';'+offline+';'
const title='<title>Out of the Box · Pip’s sketchbook</title>'
const safe='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; font-src data:; script-src \'unsafe-inline\' blob:; worker-src blob:; base-uri \'none\'; form-action \'none\'">'
const evidence='proof/studio/'
if(existsSync(evidence+'results.json')){
 const {rows}=JSON.parse(file(evidence+'results.json'))
 const paired=rows.map(({file:name})=>{
   const {id,original,kit,amended}=JSON.parse(file(evidence+'runs/'+name.replace('.png','.json')))
   return {...kit,id,original,amended,variant:'studio',ink:data('image/png',evidence+'inputs/'+name)}
 })
 write('../demo/field-test.html',html(paired,executable).replace(title,title+safe))
}
const standalone=html(null,executable).replace(title,title+safe)
write('dist/Play Pip.html',standalone)
// Preserve the actual recording from the original Box download. Only the
// viewer and the independently playable practice engine are replaced.
// index.html is the actual Box download. Rebuilding the viewer must never
// overwrite the bytes that were verified against the connector.
const source='../index.html'
if(existsSync(source)){
 const marker='window.PIP_RECORD='
 const raw=file(source,'utf8').split(marker)[1]?.split(';;(function install(')[0]
 if(!raw?.startsWith('{"stage"'))throw Error('Missing archived game')
 const record=JSON.parse(raw)
 if(record.storage!=='Box'||record.version!==4||record.stage!=='solved')throw Error('Bad recording')
 const game=standalone.replace(marker+'null;',()=>marker+raw+';')
 write('../demo/studio.html',game)
}
for(const entry of ['showcase','live'])await build({entryPoints:[entry+'.mjs'],bundle:true,format:'esm',platform:'node',external:['sharp'],define:{'import.meta.main':'false'},target:'node24',banner:{js:"import {createRequire as makeRequire} from 'node:module'; const require=makeRequire(import.meta.url)"},outfile:'dist/'+entry+'.bundle.mjs'})
// Rebuild the offline handoff from the downloaded bytes and the Sprite's audit.
// This page is separate from the playable file. It has no Box connection.
if(existsSync('proof/one-line/changed.html')){
 const root='proof/one-line/'
 const bytes=p=>file(p).toString('base64')
 const runs=['first','changed'].map(k=>({
   audit:JSON.parse(file(root+k+'.json')),
   game:bytes(k==='first'?'../index.html':root+k+'.html'),
   pdf:bytes(root+k+'.pdf')
 }))
 const logo=file('ui/index.html','utf8').match(/<svg class="logo"[\s\S]*?<\/svg>/)[0]
 const sheet=file('ui/receipt.html','utf8').replace('LOGO',()=>logo)
   .replace('FONT_HEAD',font('fraunces',900)).replace('FONT_TEXT',font('nunito-sans',700))
   .replace('FONT_HAND',font('kalam',700)).replaceAll('NOISE',grain)
   .replace('FILES',()=>JSON.stringify({runs,photos:photos.map(x=>x.split(',')[1])}).replaceAll('<','\\u003c'))
 write('../demo/Box.html',sheet)
}
