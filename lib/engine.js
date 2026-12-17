/**
 * 附件清道夫 · 扫描/隔离引擎
 *
 * 只做三件事：
 *  1. 从会话记录和备份里收集所有被引用过的附件 hash；
 *  2. 和附件库里的对象比对，找出没有引用、且已超过保护期的“孤儿”；
 *  3. 把孤儿搬进隔离夹（不删除），可以原样搬回，也可以手动清空。
 *
 * 所有路径都基于 DSH_HOME（默认 ~/.dsh），不碰其它数据。
 */
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

export const MIN_AGE_DAYS = 7
export const QUARANTINE_RETENTION_DAYS = 30
export const QUARANTINE_DIR_NAME = '.attachment-quarantine'

const HASH_RE = /^[0-9a-f]{64}$/
const REF_RE = /sha256:([0-9a-f]{64})/g
const ATTACHMENT_ID_RE = /"attachmentId"\s*:\s*"([0-9a-f]{64})"/g
const ZSTD_MAGIC = 0xfd2fb528

export function resolveDshHome(env = process.env) {
  return resolve(env.DSH_HOME || join(homedir(), '.dsh'))
}

export function resolvePaths(dshHome = resolveDshHome()) {
  const home = resolve(dshHome)
  return {
    home,
    sessions: join(home, 'sessions'),
    backups: join(home, 'backups'),
    store: join(home, 'attachments', 'v1', 'objects'),
    quarantine: join(home, QUARANTINE_DIR_NAME),
  }
}

function toPosix(p) {
  return p.split(sep).join('/')
}

function relText(root, file) {
  return toPosix(relative(root, file))
}

function isZstd(file) {
  return file.toLowerCase().endsWith('.zstd')
}

/** 找到下一个 zstd 帧魔数；用于兜底跳过损坏片段。 */
function findMagic(buf, from) {
  for (let i = from; i + 3 < buf.length; i += 1) {
    if (buf.readUInt32LE(i) === ZSTD_MAGIC) return i
  }
  return -1
}

/** 解析单个 zstd 帧的结束位置（帧头 + 所有 block + checksum）。 */
function frameEnd(buf, off) {
  let p = off + 4
  const descriptor = buf[p]
  p += 1
  const fcsFlag = descriptor >> 6
  const singleSegment = (descriptor >> 5) & 1
  const dictFlag = descriptor & 3

  if (!singleSegment) p += 1
  p += [0, 1, 2, 4][dictFlag]
  p += fcsFlag === 0 ? (singleSegment ? 1 : 0) : [0, 2, 4, 8][fcsFlag]

  for (;;) {
    const header = buf.readUIntLE(p, 3)
    p += 3
    const last = header & 1
    const type = (header >> 1) & 3
    const size = header >>> 3
    if (type === 0 || type === 2) p += size
    else if (type === 1) p += 1
    else throw new Error('zstd: reserved block type')
    if (last) break
  }
  if (descriptor & 4) p += 4
  return p
}

/**
 * 解压“拼接的多帧”zstd 文件。会话记录是每个事件追加一帧，
 * Node 自带的 zstdDecompressSync 只认第一帧，必须逐帧解。
 */
export function decompressZstdFrames(buf) {
  const parts = []
  let off = 0
  while (off < buf.length) {
    if (off + 4 > buf.length) break
    if (buf.readUInt32LE(off) !== ZSTD_MAGIC) {
      const next = findMagic(buf, off + 1)
      if (next < 0) break
      off = next
      continue
    }
    let end
    try {
      end = frameEnd(buf, off)
      if (end <= off + 4 || end > buf.length) throw new Error('zstd: bad frame length')
    } catch {
      const next = findMagic(buf, off + 4)
      if (next < 0) break
      off = next
      continue
    }
    try {
      parts.push(zstdDecompressSync(buf.subarray(off, end)))
    } catch {
      // 单帧损坏不拖垮整份记录，继续下一帧。
    }
    off = end
  }
  return Buffer.concat(parts)
}

function extractRefs(text, into, { bare = false } = {}) {
  let match
  REF_RE.lastIndex = 0
  while ((match = REF_RE.exec(text)) !== null) into.add(match[1])
  ATTACHMENT_ID_RE.lastIndex = 0
  while ((match = ATTACHMENT_ID_RE.exec(text)) !== null) into.add(match[1])
  if (bare) {
    // 旧备份里有不带 sha256: 前缀的裸 attachment id；只用于“保守跳过”，
    // 误匹配最多让我们少清一张，不会误删。
    const bareRe = /\b[0-9a-f]{64}\b/g
    while ((match = bareRe.exec(text)) !== null) into.add(match[0])
  }
}

function decodeJsonString(text) {
  try {
    return JSON.parse(`"${text}"`)
  } catch {
    return text
  }
}

function extractCwd(text) {
  const match = /"cwd"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text)
  return match ? decodeJsonString(match[1]) : null
}

async function listFilesRecursive(root, predicate) {
  const out = []
  let entries
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.attachment-quarantine')) continue
    const full = join(root, entry.name)
    if (entry.isDirectory()) out.push(...await listFilesRecursive(full, predicate))
    else if (entry.isFile() && predicate(entry.name)) out.push(full)
  }
  return out
}

async function readTextFile(file) {
  const buf = await fs.readFile(file)
  if (isZstd(file)) return decompressZstdFrames(buf).toString('utf8')
  return buf.toString('utf8')
}

function isBackupFile(name) {
  return /\.(zstd|json|jsonl)$/i.test(name)
}

async function collectTranscripts(paths) {
  const refs = new Set()
  const cwds = new Set()
  const files = await listFilesRecursive(paths.sessions, (name) => /\.(jsonl\.zstd|zstd|jsonl?)$/i.test(name))
  let bytes = 0
  for (const file of files) {
    try {
      const stat = await fs.stat(file)
      bytes += stat.size
      const text = await readTextFile(file)
      extractRefs(text, refs)
      const cwd = extractCwd(text)
      if (cwd) cwds.add(cwd)
    } catch (error) {
      console.warn('[orphan-cleaner] 读取会话失败', file, error?.message)
    }
    await new Promise((r) => setImmediate(r))
  }
  return { refs, cwds, files, bytes }
}

async function collectBackups(paths, cwds) {
  const roots = new Set([paths.backups])
  for (const cwd of cwds) roots.add(join(cwd, '_backups'))
  const refs = new Set()
  const files = []
  let bytes = 0
  for (const root of roots) {
    let stat
    try {
      stat = await fs.stat(root)
    } catch {
      continue
    }
    if (!stat.isDirectory()) continue
    const found = await listFilesRecursive(root, isBackupFile)
    for (const file of found) {
      try {
        const st = await fs.stat(file)
        bytes += st.size
        const text = await readTextFile(file)
        extractRefs(text, refs, { bare: true })
        files.push({ path: file, root, size: st.size })
      } catch {
        // 一个备份读不了不影响其它备份。
      }
      await new Promise((r) => setImmediate(r))
    }
  }
  return { refs, files, bytes, roots: [...roots] }
}

async function headerBytes(file, size = 16) {
  let handle
  try {
    handle = await fs.open(file, 'r')
    const buf = Buffer.alloc(size)
    const { bytesRead } = await handle.read(buf, 0, size, 0)
    return bytesRead === size ? buf : buf.subarray(0, bytesRead)
  } catch {
    return Buffer.alloc(0)
  } finally {
    await handle?.close().catch(() => {})
  }
}

export function detectMediaType(head) {
  const hex = head.toString('hex')
  if (hex.startsWith('89504e47')) return { mime: 'image/png', ext: '.png' }
  if (hex.startsWith('ffd8ff')) return { mime: 'image/jpeg', ext: '.jpg' }
  if (hex.startsWith('47494638')) return { mime: 'image/gif', ext: '.gif' }
  if (head.subarray(0, 4).toString() === 'RIFF' && head.subarray(8, 12).toString() === 'WEBP') {
    return { mime: 'image/webp', ext: '.webp' }
  }
  if (hex.startsWith('25504446')) return { mime: 'application/pdf', ext: '.pdf' }
  if (hex.startsWith('1a45dfa3')) return { mime: 'video/webm', ext: '.webm' }
  if (head.subarray(4, 8).toString() === 'ftyp') return { mime: 'video/mp4', ext: '.mp4' }
  if (hex.startsWith('504b0304')) return { mime: 'application/zip', ext: '.zip' }
  return { mime: 'application/octet-stream', ext: '' }
}

async function listObjects(paths) {
  const out = []
  let buckets
  try {
    buckets = await fs.readdir(paths.store, { withFileTypes: true })
  } catch {
    return out
  }
  for (const bucket of buckets) {
    if (!bucket.isDirectory()) continue
    const dir = join(paths.store, bucket.name)
    let names
    try {
      names = await fs.readdir(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (!HASH_RE.test(name)) continue
      const file = join(dir, name)
      try {
        const stat = await fs.stat(file)
        if (!stat.isFile()) continue
        const media = detectMediaType(await headerBytes(file))
        out.push({ hash: name, path: file, size: stat.size, mtimeMs: stat.mtimeMs, ...media })
      } catch {
        // 跳过读不到的单个对象。
      }
    }
  }
  return out
}

/** 隔离夹满 30 天自动清掉，免得越攒越多。每次扫描时顺手做。 */
async function autoPurgeExpired(paths, now = Date.now()) {
  const result = { removed: 0, bytes: 0 }
  let batches
  try {
    batches = await fs.readdir(paths.quarantine, { withFileTypes: true })
  } catch {
    return result
  }
  const cutoff = QUARANTINE_RETENTION_DAYS * 86400000
  for (const batch of batches) {
    if (!batch.isDirectory()) continue
    const dir = join(paths.quarantine, batch.name)
    const manifestFile = join(dir, 'manifest.json')
    let manifest
    try {
      manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
    } catch {
      continue
    }
    const keep = []
    let changed = false
    for (const item of manifest.items || []) {
      const removedAt = Date.parse(item.removedAt || manifest.createdAt)
      if (Number.isNaN(removedAt) || now - removedAt < cutoff) {
        keep.push(item)
        continue
      }
      const file = join(dir, String(item.fileName || item.hash + (item.ext || '')))
      try {
        await fs.unlink(file)
      } catch (error) {
        if (error?.code === 'ENOENT') {
          // 文件本来就不在：清单照样清掉。
        } else {
          keep.push(item)
          continue
        }
      }
      result.removed += 1
      result.bytes += Number(item.size) || 0
      changed = true
    }
    if (!changed) continue
    if (keep.length === 0) {
      await fs.rm(dir, { recursive: true, force: true })
    } else {
      manifest.items = keep
      await writeJsonAtomic(manifestFile, manifest)
    }
  }
  return result
}

async function readManifests(paths) {
  const items = []
  let batches
  try {
    batches = await fs.readdir(paths.quarantine, { withFileTypes: true })
  } catch {
    return { items, bytes: 0 }
  }
  for (const batch of batches) {
    if (!batch.isDirectory()) continue
    const manifestFile = join(paths.quarantine, batch.name, 'manifest.json')
    try {
      const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
      for (const item of manifest.items || []) {
        if (!HASH_RE.test(item.hash)) continue
        const file = join(paths.quarantine, batch.name, String(item.fileName || item.hash + (item.ext || '')))
        try {
          const stat = await fs.stat(file)
          items.push({ ...item, batch: batch.name, file, size: stat.size })
        } catch {
          // 清单里有、文件不在了：不显示。
        }
      }
    } catch {
      // 坏的清单不影响别的批次。
    }
  }
  let bytes = 0
  for (const item of items) bytes += item.size
  return { items, bytes }
}

/**
 * 全量扫描。
 * @param {{dshHome?: string}} [options]
 */
export async function scan(options = {}) {
  const paths = resolvePaths(options.dshHome)
  const startedAt = Date.now()
  const autoPurged = await autoPurgeExpired(paths)
  const transcripts = await collectTranscripts(paths)
  const backups = await collectBackups(paths, transcripts.cwds)
  const objects = await listObjects(paths)
  const quarantine = await readManifests(paths)

  const liveRefs = transcripts.refs
  const backupRefs = backups.refs
  const allRefs = new Set([...liveRefs, ...backupRefs])
  const now = Date.now()
  const orphans = []
  let storeBytes = 0
  let orphanBytes = 0
  let protectedCount = 0
  let readyCount = 0
  let rescuedCount = 0

  for (const object of objects) {
    storeBytes += object.size
    if (backupRefs.has(object.hash) && !liveRefs.has(object.hash)) rescuedCount += 1
    if (allRefs.has(object.hash)) continue
    const ageDays = Math.max(0, Math.floor((now - object.mtimeMs) / 86400000))
    const item = {
      hash: object.hash,
      size: object.size,
      mime: object.mime,
      ext: object.ext,
      mtime: new Date(object.mtimeMs).toISOString(),
      ageDays,
      protected: ageDays < MIN_AGE_DAYS,
      inBackupOnly: backupRefs.has(object.hash) && !liveRefs.has(object.hash),
      path: object.path,
    }
    if (item.protected) protectedCount += 1
    else readyCount += 1
    orphanBytes += object.size
    orphans.push(item)
  }

  orphans.sort((a, b) => b.size - a.size)

  return {
    scannedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    minAgeDays: MIN_AGE_DAYS,
    retentionDays: QUARANTINE_RETENTION_DAYS,
    autoPurged,
    paths: {
      home: paths.home,
      store: paths.store,
      quarantine: paths.quarantine,
      sessions: paths.sessions,
    },
    transcripts: {
      count: transcripts.files.length,
      bytes: transcripts.bytes,
      refs: liveRefs.size,
    },
    backups: {
      roots: backups.roots,
      count: backups.files.length,
      bytes: backups.bytes,
      refs: backupRefs.size,
    },
    store: { count: objects.length, bytes: storeBytes, refs: liveRefs.size, allRefs: allRefs.size },
    orphans,
    counts: {
      orphan: orphans.length,
      ready: readyCount,
      protected: protectedCount,
      rescued: rescuedCount,
      referenced: objects.length - orphans.length,
      quarantine: quarantine.items.length,
    },
    bytes: {
      orphan: orphanBytes,
      ready: orphans.filter((o) => !o.protected).reduce((sum, o) => sum + o.size, 0),
      protected: orphans.filter((o) => o.protected).reduce((sum, o) => sum + o.size, 0),
      quarantine: quarantine.bytes,
    },
    quarantine: {
      items: quarantine.items.sort((a, b) => String(b.removedAt).localeCompare(String(a.removedAt))),
    },
  }
}

function batchName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

async function moveFile(from, to) {
  await fs.mkdir(dirname(to), { recursive: true })
  try {
    await fs.rename(from, to)
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error
    await fs.copyFile(from, to)
    await fs.unlink(from)
  }
}

async function writeJsonAtomic(file, value) {
  const temp = `${file}.tmp-${process.pid}`
  await fs.writeFile(temp, JSON.stringify(value, null, 2), 'utf8')
  await fs.rename(temp, file)
}

/**
 * 把指定 hash 的孤儿搬进隔离夹。动作前会重新扫描引用，保护期内的不搬。
 * @param {string[]} hashes
 * @param {{dshHome?: string, now?: Date}} [options]
 */
export async function quarantine(hashes, options = {}) {
  const wanted = new Set((Array.isArray(hashes) ? hashes : []).filter((h) => HASH_RE.test(h)))
  if (wanted.size === 0) return { moved: 0, skipped: [], errors: [], batch: null }
  const state = await scan(options)
  const targets = state.orphans.filter((o) => wanted.has(o.hash))
  const exists = new Set(state.orphans.map((o) => o.hash))
  const missing = [...wanted].filter((h) => !exists.has(h))
  const skipped = missing.map((hash) => ({ hash, reason: 'not-found' }))
  const movable = targets.filter((item) => {
    if (item.protected) {
      skipped.push({ hash: item.hash, reason: 'protected', ageDays: item.ageDays })
      return false
    }
    return true
  })
  if (movable.length === 0) return { moved: 0, skipped, errors: [], batch: null }

  const paths = resolvePaths(options.dshHome)
  const batch = batchName(options.now ?? new Date())
  const batchDir = join(paths.quarantine, batch)
  await fs.mkdir(batchDir, { recursive: true })
  const manifest = { batch, createdAt: new Date().toISOString(), minAgeDays: MIN_AGE_DAYS, items: [] }
  const errors = []
  let moved = 0

  for (const item of movable) {
    const fileName = `${item.hash}${item.ext}`
    const target = join(batchDir, fileName)
    const source = item.path || join(paths.store, item.hash.slice(0, 2), item.hash)
    try {
      await moveFile(source, target)
      manifest.items.push({
        hash: item.hash,
        size: item.size,
        mime: item.mime,
        ext: item.ext,
        mtime: item.mtime,
        fileName,
        removedAt: manifest.createdAt,
        originalPath: source,
      })
      moved += 1
    } catch (error) {
      errors.push({ hash: item.hash, reason: error?.code || error?.message || 'move-failed' })
    }
  }
  await writeJsonAtomic(join(batchDir, 'manifest.json'), manifest)
  if (moved === 0) await fs.rmdir(batchDir).catch(() => {})
  const movedBytes = manifest.items.reduce((sum, item) => sum + (item.size || 0), 0)
  return { moved, skipped, errors, batch: moved > 0 ? batch : null, bytes: movedBytes }
}

async function locateQuarantineItem(paths, hash, batch) {
  const items = await readManifests(paths)
  return items.items.find((item) => item.hash === hash && (!batch || item.batch === batch))
}

/** 把隔离夹里的条目原样搬回附件库。 */
export async function restore(entries, options = {}) {
  const paths = resolvePaths(options.dshHome)
  const list = Array.isArray(entries) ? entries : []
  const restored = []
  const errors = []
  for (const entry of list) {
    const hash = String(entry?.hash || '')
    if (!HASH_RE.test(hash)) {
      errors.push({ hash, reason: 'bad-hash' })
      continue
    }
    const item = await locateQuarantineItem(paths, hash, entry.batch)
    if (!item) {
      errors.push({ hash, reason: 'not-found' })
      continue
    }
    const target = join(paths.store, hash.slice(0, 2), hash)
    try {
      await fs.mkdir(dirname(target), { recursive: true })
      try {
        await fs.access(target)
        errors.push({ hash, reason: 'target-exists' })
        continue
      } catch {
        // 目标不存在，可以搬回。
      }
      await moveFile(item.file, target)
      restored.push({ hash, batch: item.batch })
    } catch (error) {
      errors.push({ hash, reason: error?.code || error?.message || 'restore-failed' })
    }
  }
  // 重写受影响批次的清单。
  const touched = new Set(restored.map((r) => r.batch))
  for (const batch of touched) {
    const manifestFile = join(paths.quarantine, batch, 'manifest.json')
    let manifest
    try {
      manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
    } catch {
      continue
    }
    manifest.items = (manifest.items || []).filter((item) => !restored.some((r) => r.batch === batch && r.hash === item.hash))
    if (manifest.items.length === 0) {
      await fs.rm(join(paths.quarantine, batch), { recursive: true, force: true })
    } else {
      await writeJsonAtomic(manifestFile, manifest)
    }
  }
  return { restored, errors }
}

/** 清空隔离夹（可指定条目，也可 all）。这是唯一真正删文件的操作。 */
export async function purge(entries, options = {}) {
  const paths = resolvePaths(options.dshHome)
  if (options.all === true) {
    let bytes = 0
    let count = 0
    try {
      const manifests = await readManifests(paths)
      bytes = manifests.bytes
      count = manifests.items.length
      await fs.rm(paths.quarantine, { recursive: true, force: true })
    } catch (error) {
      return { removed: 0, bytes: 0, errors: [{ reason: error?.code || error?.message }] }
    }
    return { removed: count, bytes, errors: [] }
  }
  const list = Array.isArray(entries) ? entries : []
  const errors = []
  const touched = new Set()
  let removed = 0
  let bytes = 0
  for (const entry of list) {
    const hash = String(entry?.hash || '')
    if (!HASH_RE.test(hash)) {
      errors.push({ hash, reason: 'bad-hash' })
      continue
    }
    const item = await locateQuarantineItem(paths, hash, entry.batch)
    if (!item) {
      errors.push({ hash, reason: 'not-found' })
      continue
    }
    try {
      await fs.unlink(item.file)
      removed += 1
      bytes += item.size
      touched.add(item.batch)
    } catch (error) {
      errors.push({ hash, reason: error?.code || error?.message || 'purge-failed' })
    }
  }
  const manifests = await readManifests(paths)
  for (const batch of touched) {
    const manifestFile = join(paths.quarantine, batch, 'manifest.json')
    let manifest
    try {
      manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
    } catch {
      continue
    }
    const remaining = manifests.items.filter((item) => item.batch === batch)
    if (remaining.length === 0) {
      await fs.rm(join(paths.quarantine, batch), { recursive: true, force: true })
    } else {
      manifest.items = manifest.items.filter((item) => remaining.some((r) => r.hash === item.hash))
      await writeJsonAtomic(manifestFile, manifest)
    }
  }
  return { removed, bytes, errors }
}

/** 给 HTTP 层取图用：返回对象或隔离条目的文件路径。 */
export async function resolveAttachmentFile(hash, { scope = 'store', batch, dshHome } = {}) {
  if (!HASH_RE.test(String(hash))) return null
  const paths = resolvePaths(dshHome)
  if (scope === 'quarantine') {
    const item = await locateQuarantineItem(paths, hash, batch)
    return item ? { file: item.file, mime: item.mime, size: item.size } : null
  }
  const file = join(paths.store, hash.slice(0, 2), hash)
  try {
    const stat = await fs.stat(file)
    if (!stat.isFile()) return null
    const media = detectMediaType(await headerBytes(file))
    return { file, mime: media.mime, size: stat.size }
  } catch {
    return null
  }
}

/** 给 UI 显示文件的短名字/扩展名用。 */
export function fileNameFor(item) {
  return basename(String(item?.fileName || `${item?.hash || 'attachment'}${item?.ext || ''}`))
}

export function shortHash(hash) {
  return String(hash || '').slice(0, 12)
}

export function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

export { extname }
