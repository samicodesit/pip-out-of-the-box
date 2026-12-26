import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { storage } from './storage.mjs'
import { digest } from '../spike/box.mjs'

const original = readFileSync(new URL('../fixtures/Unsharpened_Pencil.jpg', import.meta.url))
const cutout = readFileSync(new URL('../evidence/v2.jpg', import.meta.url))
const pdf = readFileSync(new URL('../ink/proof/thanks_for_the_pencils.pdf', import.meta.url))
function local(t) {
  const dir = mkdtempSync(join(tmpdir(), 'canyon-storage-'))
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }))
  return { dir, api: storage({ base: null, dir }) }
}

test('Four immutable local versions, a resumed session and one verified PDF', async t => {
  const { dir, api } = local(t)
  let rec = await api.create(original)
  const file = rec.file
  await api.extract(rec, cutout)
  assert.deepEqual(await api.inspect(rec), { restored: false, available: true })
  assert.equal(rec.cut, rec.current)
  await assert.rejects(api.extract(rec, cutout), /already extracted/)
  const resumed = storage({ base: null, dir })
  rec = JSON.parse(JSON.stringify(rec))
  await Promise.all([resumed.restore(rec), resumed.restore(rec), resumed.inspect(rec)])
  assert.equal(rec.version, 3)
  assert.deepEqual(await resumed.inspect(rec), { restored: true, available: false })
  await resumed.extract(rec, cutout)
  assert.equal(rec.file, file)
  assert.equal(rec.version, 4)
  assert.deepEqual(await resumed.inspect(rec), { restored: false, available: false })
  await assert.rejects(resumed.restore(rec))
  await assert.rejects(resumed.finish(rec, cutout), /Missing PDF/)
  const ids = await Promise.all([resumed.finish(rec, pdf), resumed.finish(rec, pdf)])
  assert.equal(ids[0], ids[1])
  assert.equal(rec.pdf, ids[0])
  for (const [i, expected] of [original, cutout, original, cutout].entries()) {
    assert(expected.equals(readFileSync(join(dir, rec.folder, 'v' + (i + 1), 'pencil.jpg'))))
  }
  assert(pdf.equals(readFileSync(join(dir, rec.folder, 'v1', 'thanks_for_the_pencils.pdf'))))
})

test('Owner restore detected on next poll without issuing a second write', async t => {
  const { dir, api } = local(t)
  const rec = await api.create(original)
  await api.extract(rec, cutout)
  const next = join(dir, rec.folder, 'v3')
  mkdirSync(next)
  writeFileSync(join(next,'pencil.jpg'), original)
  const [observed] = await Promise.all([api.inspect(rec), api.restore(rec)])
  assert(observed.restored)
  assert.equal(rec.current,'v3')
  assert.equal(rec.version,3)
  await api.extract(rec,cutout)
  assert.equal(rec.version,4)
})

test('Unrelated new version or damaged history cannot create a pencil', async t => {
  const { dir, api } = local(t)
  const rec = await api.create(original)
  await api.extract(rec, cutout)
  writeFileSync(join(dir, rec.folder, 'v1', 'pencil.jpg'), Buffer.from('wrong photo'))
  assert.deepEqual(await api.inspect(rec), { restored: false, available: false })
  await assert.rejects(api.restore(rec), /V1 missing/)
  mkdirSync(join(dir, rec.folder, 'v3'))
  writeFileSync(join(dir, rec.folder, 'v3', 'pencil.jpg'), Buffer.from('external edit'))
  await assert.rejects(api.inspect(rec), /outside this game/)
  await assert.rejects(api.restore(rec), /outside this game/)
  assert.equal(rec.version,2)
})

test('Fly gateway request contract, verified version restore and guarded write', async t => {
  const base = 'http://sprite.internal/v1/gateway/box/test'
  assert.throws(() => storage({ base: 'https://example.org' }))
  const service = storage({ base })
  const history = []
  let downloaded = false
  let moved = false
  const meta = i => ({ id:'123',parent:{id:moved?'moved':'789'},file_version:{id:String(i+1)},etag:String(i),sha1:digest(history[i]) })
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.redirect,'error')
    assert(url.startsWith(base + '/'))
    const path = url.slice(base.length)
    if (path === '/2.0/folders') return Response.json({ id:'789' })
    if (path === '/upload/files/content' || path === '/upload/files/123/content') {
      const body = opts.body
      assert.deepEqual([...body.keys()], ['attributes','file'])
      const file = body.get('file')
      if (file.name.endsWith('.pdf')) return Response.json({ entries:[{id:'333',file_version:{id:'pdf'},sha1:digest(pdf)}] })
      if (history.length) assert.equal(opts.headers['If-Match'], String(history.length-1))
      const bytes = Buffer.from(await file.arrayBuffer())
      assert(bytes.equals(history.length%2 ? cutout : original))
      history.push(bytes)
      return Response.json({ entries:[meta(history.length-1)] })
    }
    if (path.startsWith('/2.0/files/123?fields=')) {
      assert(path.endsWith(',parent'))
      return Response.json(meta(history.length-1))
    }
    if (path.startsWith('/2.0/files/123/versions?')) return Response.json({entries:[{id:'1',sha1:digest(history[0])}]})
    if (path === '/2.0/files/123/content?version=1') {
      downloaded=true
      return new Response(history[0])
    }
    if (path === '/2.0/files/333/content') return new Response(pdf)
    throw Error('Unexpected mocked route '+path)
  })
  const rec=await service.create(original)
  moved=true
  await assert.rejects(service.extract(rec,cutout), /outside this game/)
  moved=false
  await service.extract(rec,cutout)
  await service.restore(rec)
  assert(downloaded)
  await service.extract(rec,cutout)
  assert.equal(rec.version,4)
  assert.equal(rec.file,'123')
  assert.equal(await service.finish(rec,pdf),'333')
})
