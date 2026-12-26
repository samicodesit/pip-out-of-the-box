import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import sharp from 'sharp'
import {perceive} from './model.mjs'
import {init} from './world.mjs'
import {scanPaper} from './ui/paper.mjs'

function rgba(width, height, paint) {
  const data = new Uint8ClampedArray(width*height*4)
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    const pixel = paint(x,y)
    if (typeof pixel === 'number') {
      data[i] = data[i+1] = data[i+2] = pixel
      data[i+3] = 255
    } else data.set(pixel,i)
  }
  return {data,width,height}
}

function camera({angle=0, perspective=0, light=0, strength=.85, desk=[115,79,41], grain=4} = {}) {
  // Synthetic 2D chart, not evidence from a phone. Sample a slanted sheet
  // with a vanishing point, a smooth brightness gradient and seeded grain.
  const cos = Math.cos(angle), sin = Math.sin(angle)
  let seed = 1939
  return rgba(960,720,(x,y) => {
    const xx = x-480, yy = y-360
    const a = xx*cos + yy*sin, b = yy*cos - xx*sin
    const z = 1 + perspective*(.4*a+b)/260
    const u = .5+a/(740*z), v = .5+b/(452*z)
    seed = (1664525*seed + 1013904223) >>> 0
    const noise = grain*(2*seed/4294967296-1)
    if (u < 0 || u > 1 || v < 0 || v > 1) {
      const streak = 12*Math.sin(y*.19) + noise
      return [...desk.map(c => c+streak),255]
    }
    const ink = (u > .055 && u < .295 && Math.abs(v-.65) < .009) ||
      (u > .43 && u < .56 && Math.abs(v-.59) < .009) ||
      (u > .68 && u < .95 && Math.abs(v-.57) < .009)
    return (235 - light*(u*.7 + v*.3)) * (ink ? 1-strength : 1) + noise
  })
}

async function parse({data,width,height}) {
  const file = await sharp(data,{raw:{width,height,channels:4}}).png().toBuffer()
  return perceive(file)
}

test('white and transparent backgrounds stay clean, including filled and floating shapes', async () => {
  const image = rgba(720,400,(x,y) => {
    if (x < 251 && y >= 210 && y < 289) return 0
    if (x > 405 && y >= 210 && y < 217) return 0
    return y > 200 ? [0,0,0,0] : 255
  })
  const before = image.data.slice()
  const page = scanPaper(image)
  assert.deepEqual(image.data,before)
  assert.deepEqual(scanPaper(image),page)
  assert.equal(page.crop,false)
  assert.equal(page.warning,null)
  assert.equal(page.data[(244*720+150)*4],0)
  assert.equal(page.data[(305*720+150)*4],255)
  const map = await parse(page)
  init(map)
  assert.equal(map.surfaces.length,2)
  assert.deepEqual(map.surfaces.map(s => s.y1),[210,210])
})

for (const options of [
  {angle:.14,perspective:.08,light:84},
  {angle:-.13,perspective:-.07,light:65,desk:[54,57,62]},
  {angle:.02,perspective:-.06,light:48,strength:.22,grain:6},
  {angle:-.065,perspective:.04,light:42,desk:[189,157,129]}
]) test('flat scan preserves all three strokes under '+JSON.stringify(options), async () => {
  const image = camera(options)
  const page = scanPaper(image)
  assert.equal(page.warning,null)
  assert.equal(page.crop,true)
  assert.ok(page.width > 690 && page.width < 785)
  assert.ok(page.height > 420 && page.height < 500)
  assert.ok(page.inkRatio > .008 && page.inkRatio < .02)
  const map = await parse(page)
  init(map)
  assert.equal(map.surfaces.length,3)
  for (const [i, line] of map.surfaces.entries()) {
    assert.ok(Math.abs(line.y1-line.y2) <= 4)
    assert.ok(Math.abs(line.x1/720 - [.055,.43,.68][i]) < .03)
    assert.ok(Math.abs(line.x2/720 - [.295,.56,.95][i]) < .03)
    assert.ok(Math.abs(line.y1/map.h - [.65,.59,.57][i]) < .03)
  }
})

test('manual crop controls the source region and rejects folded or invalid corners', () => {
  const image = rgba(240,160,(x,y) => (y === 33 || (y >= 91 && y <= 94)) ? 0 : 255)
  const corners = [[10,60],[209,60],[209,139],[10,139]]
  const page = scanPaper(image,{corners})
  assert.equal(page.crop,true)
  assert.equal(page.width,200)
  assert.equal(page.height,80)
  assert.equal(page.inkRatio,.05)
  assert.ok(page.confidence >= 0 && page.confidence <= 1)
  assert.throws(() => scanPaper(image,{corners:[corners[1],corners[0],...corners.slice(2)]}))
  assert.throws(() => scanPaper(image,{corners:[[-1,0],...corners.slice(1)]}))
  assert.throws(() => scanPaper({...image, width:241}))
  assert.throws(() => scanPaper({...image, width:1701}))
})

test('blank paper, isolated flecks, and dense annotations warn without generating a route', () => {
  const flecks = rgba(720,480,(x,y) => (x+y*720)%1307 === 0 ? 8 : 216)
  const blank = scanPaper(flecks)
  assert.equal(blank.inkRatio,0)
  assert.ok(blank.warning && blank.confidence < .5)
  const text = rgba(720,480,(x,y) => x%42 < 16 && y%45 < 9 ? 0 : 255)
  const annotations = scanPaper(text)
  assert.ok(annotations.warning && annotations.confidence < .5)
})

// Optional, local-only regression on all five previously recorded originals.
// Set PIP_PHOTO_TEST_DIR to a directory with 01.jpg through 05.jpg. Require
// exact hashes. These are annotated level plans, not known playable courses.
if (process.env.PIP_PHOTO_TEST_DIR) test('original phone photos, in manifest order', async t => {
  const manifest = JSON.parse(readFileSync(new URL('./proof/phone-five/inputs.json',import.meta.url)))
  assert.equal(manifest.length,5)
  for (const {number,sha256} of manifest) await t.test('photo '+number, async () => {
    const bytes = readFileSync(join(process.env.PIP_PHOTO_TEST_DIR,String(number).padStart(2,'0')+'.jpg'))
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256)
    const {data,info} = await sharp(bytes).rotate().resize({
      width:1700,height:1700,fit:'inside',withoutEnlargement:true
    }).ensureAlpha().raw().toBuffer({resolveWithObject:true})
    const page = scanPaper({data,width:info.width,height:info.height})
    const map = await parse(page)
    let status = 'initialized'
    try { init(map) } catch (e) { status = e.message }
    t.diagnostic(JSON.stringify({number,crop:page.crop,warning:page.warning,
      ink:page.inkRatio,ledges:map.surfaces.length,status}))
    assert.ok(page.inkRatio > .005 && page.inkRatio < .2)
    assert.ok(page.warning)
  })
})
