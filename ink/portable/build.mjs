import {build} from '../../node_modules/esbuild/lib/main.js'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {install} from './browser.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
const read=path=>readFileSync(path,'utf8')

// Fail at build time on changed import boundaries. Only image decoding,
// immutable fixture reads and the training CLI are platform-dependent.
function adapt(source,pattern,replacement) {
  if (!pattern.test(source)) throw Error('Review the browser build boundary '+pattern)
  return source.replace(pattern,()=>replacement)
}

function portableVision(path) {
  const {length,angle,pencil}=JSON.parse(read(new URL('../../evidence/geometry.json',import.meta.url)))
  let text=adapt(read(path),/^import sharp from 'sharp'\r?\nimport \{readFileSync\} from 'node:fs'/,'')
  text=adapt(text,/^export async function scan\(input:Buffer\)\{[\s\S]*?^\}/m,'')
  return adapt(text,/^ const \{length,angle,pencil\}=JSON\.parse\(readFileSync\([^\n]+/m,
    ' const {length,angle,pencil}='+JSON.stringify({length,angle,pencil}))
}
const browserParts={
  name:'practice',
  setup(builder) {
    builder.onResolve({filter:/^\.\/model\.mjs$/},()=>({path:fileURLToPath(new URL('./model.mjs',import.meta.url))}))
    builder.onLoad({filter:/[/\\]vision\.ts$/},({path})=>({
      contents:portableVision(path),loader:'ts'
    }))
    builder.onLoad({filter:/[/\\]agent\.mjs$/},({path})=>({
      contents:adapt(read(path),/^import \{readFileSync as read\} from 'node:fs'\r?\nconst pencil=read\([^\n]*\nconst cutout=read\([^\n]*/m,
        'const pencil=0,cutout=1')
    }))
    builder.onLoad({filter:/[/\\]scout-training\.mjs$/},({path})=>({
      contents:adapt(read(path),/^if\(import\.meta\.main\) \{[\s\S]*$/m,'')
    }))
  }
}

export async function portableScript() {
  const result=await build({
    absWorkingDir:root,entryPoints:['engine.mjs'],bundle:true,format:'iife',globalName:'Practice',
    platform:'browser',target:'es2022',write:false,minify:true,legalComments:'inline',plugins:[browserParts]
  })
  const code=result.outputFiles[0].text
  return (';('+install.toString()+')(function(){'+code+'\nreturn Practice.createEngine()});\n')
    .replace(/<\/script/gi,'<\\/script')
}
