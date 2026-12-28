/**
 * 聊天附件清道夫 · 扫描/隔离引擎（0.3.0）
 *
 * 覆盖 DSH 附件库里的两类对象：
 *  - 图片对象： <DSH_HOME>/attachments/v1/objects/<prefix>/<sha256>
 *  - 通用文件附件：
 *      实体     <DSH_HOME>/attachments/v1/file-objects/<prefix>/<sha256>
 *      引用别名 <DSH_HOME>/attachments/v1/files/<prefix>/<sha256>/<name>
 *      （别名是只读硬链接，带原文件名；同一份字节可能有多个名字）
 *
 * 做三件事：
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
const BARE_HEX_RE = /\b[0-9a-f]{64}\b/g
const ZSTD_MAGIC = 0xfd2fb528

const EXT_MIME = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.wps': 'application/vnd.ms-works',
  '.et': 'application/vnd.ms-excel',
  '.dps': 'application/vnd.ms-powerpoint',
  '.rtf': 'application/rtf',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.tsv': 'text/tab-separated-values',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.bz2': 'application/x-bzip2',
  '.xz': 'application/x-xz',
  '.iso': 'application/x-iso9660-image',
  '.exe': 'application/vnd.microsoft.portable-executable',
  '.msi': 'application/x-msi',
  '.bat': 'application/x-bat',
  '.cmd': 'application/x-bat',
  '.ps1': 'text/plain',
  '.apk': 'application/vnd.android.package-archive',
  '.dmg': 'application/x-apple-diskimage',
  '.deb': 'application/x-deb',
  '.rpm': 'application/x-rpm',
  '.appimage': 'application/x-executable',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.heic': 'image/heic',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.webm': 'video/webm',
  '.flv': 'video/x-flv',
}

export function resolveDshHome(env = process.env) {
  return resolve(env.DSH_HOME || join(homedir(), '.dsh'))
}

export function resolvePaths(dshHome = resolveDshHome()) {
  const home = resolve(dshHome)
  const attachments = join(home, 'attachments', 'v1')
  return {
    home,
    sessions: join(home, 'sessions'),
    backups: join(home, 'backups'),
    attachments,
    store: join(attachments, 'objects'),
    fileStore: join(attachments, 'file-objects'),
    fileRefs: join(attachments, 'files'),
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

function itemKind(item) {
  return item?.kind === 'file' ? 'file' : 'image'
}

function itemId(kind, hash) {
  return `${kind}:${hash}`
}

function safeAliasName(name) {
  const text = String(name || '')
  if (!text || text === '.' || text === '..' || text.includes('/') || text.includes('\\') || text.includes('\0')) return null
  return text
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
  // Frame_Content_Size 字段：flag=0 时只有 singleSegment 才有 1 字节；1/2/3 分别是 2/4/8 字节。
  p += fcsFlag === 0 ? (singleSegment ? 1 : 0) : (1 << fcsFlag)
  p += [0, 1, 2, 4][dictFlag]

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
    // 会话和旧备份里都可能出现不带 sha256: 前缀的裸 attachment id、或 files/<hash>/ 路径；
    // 按裸 64 位 hex 保守匹配。误匹配最多让我们少清一个，不会误删。
    BARE_HEX_RE.lastIndex = 0
    while ((match = BARE_HEX_RE.exec(text)) !== null) into.add(match[0])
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
      extractRefs(text, refs, { bare: true })
      const cwd = extractCwd(text)
      if (cwd) cwds.add(cwd)
    } catch (error) {
      console.warn('[attachment-cleaner] 读取会话失败', file, error?.message)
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

/** 通用文件先按原文件名的扩展名认类型（.docx/.xlsx 都是 zip 壳，不能被 sniff 成 zip）；认不出再看文件头。 */
function mediaForName(name, head) {
  const ext = extname(String(name || '')).toLowerCase()
  if (ext && EXT_MIME[ext]) return { mime: EXT_MIME[ext], ext }
  const sniff = detectMediaType(head)
  if (sniff.mime !== 'application/octet-stream') return sniff
  return { mime: 'application/octet-stream', ext: ext && ext.length <= 16 ? ext : '' }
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
        out.push({ kind: 'image', hash: name, path: file, size: stat.size, mtimeMs: stat.mtimeMs, ...media })
      } catch {
        // 跳过读不到的单个对象。
      }
    }
  }
  return out
}

/**
 * 列出通用文件附件：实体（file-objects）和带名字的硬链接别名（files）都收进来，
 * 按 hash 聚成一项；同一份字节的多个名字会一起隔离、一起还原。
 */
async function listFileAttachments(paths) {
  const map = new Map()
  const get = (hash) => {
    let entry = map.get(hash)
    if (!entry) {
      entry = { hash, entity: null, aliases: [] }
      map.set(hash, entry)
    }
    return entry
  }

  let buckets = []
  try {
    buckets = await fs.readdir(paths.fileStore, { withFileTypes: true })
  } catch {
    buckets = []
  }
  for (const bucket of buckets) {
    if (!bucket.isDirectory()) continue
    const dir = join(paths.fileStore, bucket.name)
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
        get(name).entity = { path: file, stat }
      } catch {
        // 跳过读不到的单个实体。
      }
    }
  }

  let refBuckets = []
  try {
    refBuckets = await fs.readdir(paths.fileRefs, { withFileTypes: true })
  } catch {
    refBuckets = []
  }
  for (const bucket of refBuckets) {
    if (!bucket.isDirectory()) continue
    const bucketDir = join(paths.fileRefs, bucket.name)
    let hashDirs
    try {
      hashDirs = await fs.readdir(bucketDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const hashDir of hashDirs) {
      if (!hashDir.isDirectory() || !HASH_RE.test(hashDir.name)) continue
      const aliasDir = join(bucketDir, hashDir.name)
      let aliasEntries
      try {
        aliasEntries = await fs.readdir(aliasDir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const alias of aliasEntries) {
        if (!alias.isFile()) continue
        const aliasPath = join(aliasDir, alias.name)
        try {
          const stat = await fs.stat(aliasPath)
          if (!stat.isFile()) continue
          get(hashDir.name).aliases.push({ path: aliasPath, name: alias.name, stat })
        } catch {
          // 读不到的单个别名跳过。
        }
      }
    }
  }

  const out = []
  for (const [hash, entry] of map) {
    const aliases = entry.aliases.sort((a, b) => a.name.localeCompare(b.name))
    const names = aliases.map((a) => a.name)
    const primaryStat = entry.entity?.stat ?? aliases[0]?.stat
    if (!primaryStat) continue
    const primaryPath = entry.entity?.path ?? aliases[0].path
    const mtimeMs = Math.max(entry.entity?.stat.mtimeMs || 0, ...aliases.map((a) => a.stat.mtimeMs), 0)
    const head = await headerBytes(primaryPath)
    const media = mediaForName(names[0] || '', head)
    out.push({
      kind: 'file',
      hash,
      size: primaryStat.size,
      mtimeMs,
      ...media,
      fileName: names[0] || `${hash}${media.ext}`,
      names,
      hasEntity: Boolean(entry.entity),
      entityPath: entry.entity?.path || null,
      path: primaryPath,
    })
  }
  return out
}

/** 隔离夹里某条目实际存放的候选相对路径（file 类型：实体 + 各别名）。 */
function quarantineCandidates(batchDir, item) {
  const hash = String(item.hash || '')
  if (itemKind(item) === 'file') {
    const out = []
    if (item.hasEntity !== false) out.push(join(batchDir, 'file-objects', hash.slice(0, 2), hash))
    const names = Array.isArray(item.names) ? item.names : []
    for (const raw of names) {
      const name = safeAliasName(raw)
      if (name) out.push(join(batchDir, 'files', hash.slice(0, 2), hash, name))
    }
    return out
  }
  return [join(batchDir, String(item.fileName || `${hash}${item.ext || ''}`))]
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
      try {
        for (const file of quarantineCandidates(dir, item)) {
          try {
            await fs.unlink(file)
          } catch (error) {
            if (error?.code !== 'ENOENT') throw error
          }
        }
      } catch {
        keep.push(item)
        continue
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
    const batchDir = join(paths.quarantine, batch.name)
    const manifestFile = join(batchDir, 'manifest.json')
    try {
      const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
      for (const item of manifest.items || []) {
        const hash = String(item.hash || '')
        if (!HASH_RE.test(hash)) continue
        const kind = itemKind(item)
        let found = null
        for (const candidate of quarantineCandidates(batchDir, { ...item, kind })) {
          try {
            const stat = await fs.stat(candidate)
            if (stat.isFile()) {
              found = { file: candidate, stat }
              break
            }
          } catch {
            // 试下一个候选。
          }
        }
        if (!found) continue
        items.push({
          ...item,
          kind,
          id: itemId(kind, hash),
          batch: batch.name,
          file: found.file,
          size: found.stat.size,
        })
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
  const objects = [...await listObjects(paths), ...await listFileAttachments(paths)]
  const quarantine = await readManifests(paths)

  const liveRefs = transcripts.refs
  const backupRefs = backups.refs
  const allRefs = new Set([...liveRefs, ...backupRefs])
  const now = Date.now()
  const orphans = []
  const emptyKind = () => ({ count: 0, bytes: 0, orphan: 0, orphanBytes: 0, ready: 0, readyBytes: 0, protected: 0, protectedBytes: 0, rescued: 0 })
  const kinds = { image: emptyKind(), file: emptyKind() }
  let storeBytes = 0
  let orphanBytes = 0
  let protectedCount = 0
  let readyCount = 0
  let rescuedCount = 0

  for (const object of objects) {
    const kind = itemKind(object)
    const bucket = kinds[kind]
    storeBytes += object.size
    bucket.count += 1
    bucket.bytes += object.size
    if (backupRefs.has(object.hash) && !liveRefs.has(object.hash)) {
      rescuedCount += 1
      bucket.rescued += 1
    }
    if (allRefs.has(object.hash)) continue
    const ageDays = Math.max(0, Math.floor((now - object.mtimeMs) / 86400000))
    const item = {
      id: itemId(kind, object.hash),
      kind,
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
    if (kind === 'file') {
      item.fileName = object.fileName
      item.names = object.names
      item.hasEntity = object.hasEntity
    }
    if (item.protected) {
      protectedCount += 1
      bucket.protected += 1
      bucket.protectedBytes += object.size
    } else {
      readyCount += 1
      bucket.ready += 1
      bucket.readyBytes += object.size
    }
    orphanBytes += object.size
    bucket.orphan += 1
    bucket.orphanBytes += object.size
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
      fileStore: paths.fileStore,
      fileRefs: paths.fileRefs,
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
    store: {
      count: objects.length,
      bytes: storeBytes,
      refs: liveRefs.size,
      allRefs: allRefs.size,
      images: { count: kinds.image.count, bytes: kinds.image.bytes },
      files: { count: kinds.file.count, bytes: kinds.file.bytes },
    },
    orphans,
    counts: {
      orphan: orphans.length,
      ready: readyCount,
      protected: protectedCount,
      rescued: rescuedCount,
      referenced: objects.length - orphans.length,
      quarantine: quarantine.items.length,
      kinds,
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

async function createBatchDir(paths, now = new Date()) {
  const base = batchName(now)
  await fs.mkdir(paths.quarantine, { recursive: true })
  for (let i = 0; i < 200; i += 1) {
    const batch = i === 0 ? base : `${base}-${i + 1}`
    const dir = join(paths.quarantine, batch)
    try {
      await fs.mkdir(dir)
      return { batch, dir }
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
    }
  }
  throw new Error('batch-name-exhausted')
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

function parseTargets(list) {
  const out = []
  const seen = new Set()
  for (const raw of Array.isArray(list) ? list : []) {
    const hash = typeof raw === 'string' ? raw : String(raw?.hash || '')
    if (!HASH_RE.test(hash)) continue
    const kind = typeof raw === 'object' && raw && raw.kind ? itemKind(raw) : null
    const key = `${kind || '*'}:${hash}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ hash, kind })
  }
  return out
}

/**
 * 把指定的孤儿搬进隔离夹。动作前会重新扫描引用，保护期内的不搬。
 * targets 可以是字符串 hash 数组，也可以是 [{ hash, kind }] 数组；
 * kind 为 'image' | 'file'，省略时两种都匹配。
 * @param {(string|{hash: string, kind?: string})[]} targets
 * @param {{dshHome?: string, now?: Date}} [options]
 */
export async function quarantine(targets, options = {}) {
  const wanted = parseTargets(targets)
  if (wanted.length === 0) return { moved: 0, skipped: [], errors: [], batch: null }
  const state = await scan(options)
  const matches = (item, want) => item.hash === want.hash && (!want.kind || item.kind === want.kind)
  const targetsInStore = state.orphans.filter((item) => wanted.some((want) => matches(item, want)))
  const skipped = []
  for (const want of wanted) {
    if (!state.orphans.some((item) => matches(item, want))) {
      skipped.push({ hash: want.hash, ...(want.kind ? { kind: want.kind } : {}), reason: 'not-found' })
    }
  }
  const movable = []
  for (const item of targetsInStore) {
    if (item.protected) {
      skipped.push({ hash: item.hash, kind: item.kind, reason: 'protected', ageDays: item.ageDays })
      continue
    }
    movable.push(item)
  }
  if (movable.length === 0) return { moved: 0, skipped, errors: [], batch: null }

  const paths = resolvePaths(options.dshHome)
  const now = options.now ?? new Date()
  const { batch, dir: batchDir } = await createBatchDir(paths, now)
  const manifest = { batch, createdAt: new Date(now).toISOString(), minAgeDays: MIN_AGE_DAYS, items: [] }
  const errors = []
  let moved = 0

  for (const item of movable) {
    if (item.kind === 'file') {
      const prefix = item.hash.slice(0, 2)
      const entitySrc = join(paths.fileStore, prefix, item.hash)
      const qEntity = join(batchDir, 'file-objects', prefix, item.hash)
      const aliasSrcDir = join(paths.fileRefs, prefix, item.hash)
      const movedParts = []
      const movedNames = []
      let hasEntity = false
      try {
        try {
          const stat = await fs.stat(entitySrc)
          if (stat.isFile()) hasEntity = true
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error
        }
        if (hasEntity) {
          await moveFile(entitySrc, qEntity)
          movedParts.push([entitySrc, qEntity])
        }
        for (const raw of item.names || []) {
          const name = safeAliasName(raw)
          if (!name) continue
          const src = join(aliasSrcDir, name)
          const dst = join(batchDir, 'files', prefix, item.hash, name)
          let stat
          try {
            stat = await fs.stat(src)
          } catch (error) {
            if (error?.code === 'ENOENT') continue
            throw error
          }
          if (!stat.isFile()) continue
          await moveFile(src, dst)
          movedParts.push([src, dst])
          movedNames.push(name)
        }
        if (movedParts.length === 0) {
          const error = new Error('not-found')
          error.code = 'ENOENT'
          throw error
        }
        manifest.items.push({
          kind: 'file',
          hash: item.hash,
          size: item.size,
          mime: item.mime,
          ext: item.ext,
          mtime: item.mtime,
          fileName: item.fileName || movedNames[0] || item.hash,
          names: movedNames,
          hasEntity,
          removedAt: manifest.createdAt,
          originalPath: hasEntity ? entitySrc : join(aliasSrcDir, movedNames[0] || ''),
        })
        moved += 1
      } catch (error) {
        // 搬到一半失败：把已经搬走的实体/别名原样放回，避免半截状态。
        for (let i = movedParts.length - 1; i >= 0; i -= 1) {
          try {
            await moveFile(movedParts[i][1], movedParts[i][0])
          } catch {
            // 回滚失败也先把原始错误报出去。
          }
        }
        errors.push({ hash: item.hash, kind: 'file', reason: error?.code || error?.message || 'move-failed' })
      }
      continue
    }

    const fileName = `${item.hash}${item.ext || ''}`
    const target = join(batchDir, fileName)
    const source = item.path || join(paths.store, item.hash.slice(0, 2), item.hash)
    try {
      await moveFile(source, target)
      manifest.items.push({
        kind: 'image',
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
      errors.push({ hash: item.hash, kind: 'image', reason: error?.code || error?.message || 'move-failed' })
    }
  }
  if (moved > 0) {
    await writeJsonAtomic(join(batchDir, 'manifest.json'), manifest)
  } else {
    await fs.rm(batchDir, { recursive: true, force: true })
  }
  const movedBytes = manifest.items.reduce((sum, item) => sum + (item.size || 0), 0)
  return { moved, skipped, errors, batch: moved > 0 ? batch : null, bytes: movedBytes }
}

async function locateQuarantineItem(paths, hash, batch, kind) {
  const items = await readManifests(paths)
  return items.items.find((item) => item.hash === hash && (!batch || item.batch === batch) && (!kind || item.kind === itemKind({ kind })))
}

/** 把隔离夹里的条目原样搬回附件库（图片回 objects，文件回 file-objects + 各名字的 files 硬链接）。 */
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
    const kind = entry?.kind === 'file' || entry?.kind === 'image' ? entry.kind : undefined
    const item = await locateQuarantineItem(paths, hash, entry.batch, kind)
    if (!item) {
      errors.push({ hash, ...(kind ? { kind } : {}), reason: 'not-found' })
      continue
    }
    try {
      if (item.kind === 'file') {
        const prefix = hash.slice(0, 2)
        const batchDir = join(paths.quarantine, item.batch)
        const qEntity = join(batchDir, 'file-objects', prefix, hash)
        const qAliasDir = join(batchDir, 'files', prefix, hash)
        let entityExists = false
        try {
          const stat = await fs.stat(qEntity)
          entityExists = stat.isFile()
        } catch {
          // 可能只有别名（孤立硬链接）没有实体。
        }
        let aliasNames = []
        try {
          const entries2 = await fs.readdir(qAliasDir, { withFileTypes: true })
          aliasNames = entries2.filter((e) => e.isFile()).map((e) => e.name)
        } catch {
          aliasNames = []
        }
        if (!entityExists && aliasNames.length === 0) {
          errors.push({ hash, kind: 'file', reason: 'not-found' })
          continue
        }
        const entityTarget = join(paths.fileStore, prefix, hash)
        const aliasTargetDir = join(paths.fileRefs, prefix, hash)
        let conflict = false
        if (entityExists) {
          try {
            await fs.access(entityTarget)
            conflict = true
          } catch {
            // 目标不存在，可以搬回。
          }
        }
        if (!conflict) {
          for (const name of aliasNames) {
            try {
              await fs.access(join(aliasTargetDir, name))
              conflict = true
              break
            } catch {
              // 继续检查下一个。
            }
          }
        }
        if (conflict) {
          errors.push({ hash, kind: 'file', reason: 'target-exists' })
          continue
        }
        const movedParts = []
        try {
          if (entityExists) {
            await moveFile(qEntity, entityTarget)
            movedParts.push([qEntity, entityTarget])
          }
          for (const name of aliasNames) {
            const src = join(qAliasDir, name)
            const dst = join(aliasTargetDir, name)
            await moveFile(src, dst)
            movedParts.push([src, dst])
          }
        } catch (error) {
          for (let i = movedParts.length - 1; i >= 0; i -= 1) {
            try {
              await moveFile(movedParts[i][1], movedParts[i][0])
            } catch {
              // 回滚失败也先把原始错误报出去。
            }
          }
          throw error
        }
        restored.push({ hash, kind: 'file', batch: item.batch })
      } else {
        const target = join(paths.store, hash.slice(0, 2), hash)
        try {
          await fs.access(target)
          errors.push({ hash, kind: 'image', reason: 'target-exists' })
          continue
        } catch {
          // 目标不存在，可以搬回。
        }
        await moveFile(item.file, target)
        restored.push({ hash, kind: 'image', batch: item.batch })
      }
    } catch (error) {
      errors.push({ hash, kind: item.kind, reason: error?.code || error?.message || 'restore-failed' })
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
    manifest.items = (manifest.items || []).filter((item) => !restored.some((r) => r.batch === batch && r.hash === item.hash && itemKind(item) === r.kind))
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
    const kind = entry?.kind === 'file' || entry?.kind === 'image' ? entry.kind : undefined
    const item = await locateQuarantineItem(paths, hash, entry.batch, kind)
    if (!item) {
      errors.push({ hash, ...(kind ? { kind } : {}), reason: 'not-found' })
      continue
    }
    const batchDir = join(paths.quarantine, item.batch)
    try {
      let any = false
      for (const file of quarantineCandidates(batchDir, item)) {
        try {
          await fs.unlink(file)
          any = true
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error
        }
      }
      if (!any) {
        errors.push({ hash, kind: item.kind, reason: 'not-found' })
        continue
      }
      removed += 1
      bytes += Number(item.size) || 0
      touched.add(item.batch)
    } catch (error) {
      errors.push({ hash, kind: item.kind, reason: error?.code || error?.message || 'purge-failed' })
    }
  }
  for (const batch of touched) {
    const batchDir = join(paths.quarantine, batch)
    const manifestFile = join(batchDir, 'manifest.json')
    let manifest
    try {
      manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
    } catch {
      continue
    }
    const remaining = []
    for (const item of manifest.items || []) {
      let still = false
      for (const file of quarantineCandidates(batchDir, item)) {
        try {
          const stat = await fs.stat(file)
          if (stat.isFile()) {
            still = true
            break
          }
        } catch {
          // 看下一个候选。
        }
      }
      if (still) remaining.push(item)
    }
    if (remaining.length === 0) {
      await fs.rm(batchDir, { recursive: true, force: true })
    } else {
      manifest.items = remaining
      await writeJsonAtomic(manifestFile, manifest)
    }
  }
  return { removed, bytes, errors }
}

/** 给 HTTP 层取图用：只对图片类条目返回文件路径；通用文件不提供缩略图。 */
export async function resolveAttachmentFile(hash, { scope = 'store', batch, dshHome, kind } = {}) {
  if (!HASH_RE.test(String(hash))) return null
  if (kind === 'file') return null
  const paths = resolvePaths(dshHome)
  if (scope === 'quarantine') {
    const item = await locateQuarantineItem(paths, hash, batch, 'image')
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
