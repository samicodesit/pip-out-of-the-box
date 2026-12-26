import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { client, digest, restoreFromHistory } from '../spike/box.mjs'
import { restored } from '../spike/version.mjs'

const image = 'pencil.jpg'
const receipt = 'thanks_for_the_pencils.pdf'
const changed = 'The photo changed outside this game. Start a new run to avoid overwriting it.'
function check(ok, message = changed) {
  if (!ok) throw new Error(message)
}

// Never forward a browser-provided URL, token or redirect.
function gateway(base) {
  check(/^http:\/\/sprite\.internal\/v1\/gateway\/box\/[\w-]+$/.test(base), 'Invalid Box gateway.')
  return client(async (kind, path, options) => {
    const prefix = kind === 'upload' ? '/upload/' : '/2.0/'
    if (path === 'folders') {
      options.body = JSON.stringify({ name: 'Canyon Escape ' + randomUUID(), parent: { id: '0' } })
    }
    if (path.includes('?fields=id,file_version,sha1,etag')) path += ',parent'
    const res = await fetch(base + prefix + path, {
      ...options, signal: AbortSignal.timeout(20000), redirect: 'error'
    })
    if (res.status === 412) throw new Error(changed)
    if (!res.ok) throw new Error('Box returned HTTP ' + res.status + '.')
    return kind === 'bytes' ? Buffer.from(await res.arrayBuffer()) : res.json()
  })
}

// Local practice runs store immutable version files. The highest version
// number is current. Exclusive writes reject overwrites from stale sessions.
function practice(dir) {
  check(dir, 'A practice storage directory is required.')
  const folderPath = folder => {
    check(/^[0-9a-f-]{36}$/.test(folder))
    return join(dir, folder)
  }
  function readVersions(file) {
    const [folder, type] = file.split('.')
    check(type === 'photo' || type === 'pdf')
    const name = type === 'photo' ? image : receipt
    const base = folderPath(folder)
    return readdirSync(base).filter(v => /^v\d+$/.test(v) && (type === 'photo' || v === 'v1'))
      .sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)))
      .map(id => {
        const bytes = readFileSync(join(base, id, name))
        return { id, sha1: digest(bytes), bytes }
      })
  }
  function metadata(file) {
    const current = readVersions(file)[0]
    check(current)
    return { id: file, parent: { id: file.split('.')[0] }, file_version: { id: current.id },
      sha1: current.sha1, etag: current.id.slice(1) }
  }
  return {
    folder() {
      const id = randomUUID()
      mkdirSync(folderPath(id), { recursive: true })
      return { id }
    },
    metadata,
    versions(file) {
      return { entries: readVersions(file).slice(1).map(({ id, sha1 }) => ({ id, sha1 })) }
    },
    bytes(file, version) {
      const history = readVersions(file)
      const row = version ? history.find(v => v.id === version) : history[0]
      check(row)
      return row.bytes
    },
    upload(folder, name, bytes, previous) {
      const file = folder + (name === image ? '.photo' : '.pdf')
      if (previous) check(previous.id === file && previous.etag === metadata(file).etag)
      const version = previous ? Number(previous.etag) + 1 : 1
      const path = join(folderPath(folder), 'v' + version)
      mkdirSync(path, { recursive: true })
      writeFileSync(join(path, name), bytes, { flag: 'wx' })
      return metadata(file)
    }
  }
}

// The server owns every record. Keep the methods serial even when a poll
// coincides with the player clicking the restore control.
export function storage({ base, dir }) {
  const api = base == null ? practice(dir) : gateway(base.replace(/\/$/, ''))
  const queues = new Map()
  function serial(fn) {
    return async (rec, ...args) => {
      const last = queues.get(rec.file) || Promise.resolve()
      const task = last.catch(() => {}).then(() => fn(rec, ...args))
      queues.set(rec.file, task)
      try { return await task }
      finally { if (queues.get(rec.file) === task) queues.delete(rec.file) }
    }
  }
  async function current(rec) {
    const meta = await api.metadata(rec.file)
    check(meta.id === rec.file && meta.parent?.id === rec.folder && meta.etag != null)
    return meta
  }
  function advance(rec, meta) {
    check(restored(rec, meta))
    Object.assign(rec, { current: meta.file_version.id, version: 3, phase: 'restored' })
  }
  return {
    async create(photoBytes) {
      check(Buffer.isBuffer(photoBytes) && photoBytes.length, 'A pencil photo is required.')
      const { id: folder } = await api.folder()
      check(folder)
      const first = await api.upload(folder, image, photoBytes)
      const original = first.file_version.id
      return { folder, file: first.id, original, current: original, sha1: first.sha1, version: 1, phase: 'original' }
    },
    extract: serial(async (rec, cutoutBytes) => {
      check(rec.version === 1 || rec.version === 3, 'This pencil was already extracted.')
      check(Buffer.isBuffer(cutoutBytes) && cutoutBytes.length && digest(cutoutBytes) !== rec.sha1,
        'The cutout must be different from the original photo.')
      const photo = await current(rec)
      check(photo.file_version.id === rec.current && photo.sha1 === rec.sha1)
      const result = await api.upload(rec.folder, image, cutoutBytes, photo)
      if (rec.version === 1) rec.cut = result.file_version.id
      Object.assign(rec, { current: result.file_version.id, version: rec.version + 1,
        phase: rec.version === 1 ? 'cut' : 'complete', cutSha1: result.sha1 })
      return rec
    }),
    inspect: serial(async rec => {
      if (rec.version !== 2) return { restored: rec.version === 3, available: false }
      const meta = await current(rec)
      if (meta.file_version.id !== rec.cut) {
        advance(rec, meta)
        return { restored: true, available: false }
      }
      check(meta.sha1 === rec.cutSha1)
      const { entries } = await api.versions(rec.file)
      return { restored: false, available: entries.some(v => v.id === rec.original && v.sha1 === rec.sha1) }
    }),
    restore: serial(async rec => {
      if (rec.version === 3) return rec
      check(rec.version === 2, 'The pencil is not waiting for a restore.')
      const meta = await current(rec)
      if (meta.file_version.id === rec.cut) {
        check(meta.sha1 === rec.cutSha1)
        // The helper fetches the exact V1 bytes from history and uses If-Match.
        advance(rec, await restoreFromHistory(api, rec, meta))
      } else {
        // The owner may already have used Make Current in Box.
        advance(rec, meta)
      }
      return rec
    }),
    finish: serial(async (rec, pdfBytes) => {
      if (rec.pdf) return rec.pdf
      check(Buffer.isBuffer(pdfBytes) && pdfBytes.subarray(0, 5).toString() === '%PDF-', 'Missing PDF.')
      const pdf = await api.upload(rec.folder, receipt, pdfBytes)
      check(pdfBytes.equals(await api.bytes(pdf.id)), 'The stored PDF did not pass verification.')
      rec.pdf = pdf.id
      return rec.pdf
    })
  }
}
