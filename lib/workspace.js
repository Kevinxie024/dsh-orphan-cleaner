/**
 * 附件清道夫 · 工作区巡检（0.4.0）
 *
 * 只做四件事：
 *  1. 按 DSH 登记的工作区，找出名字像临时/备份/缓存/构建中间产物的目录和散落文件；
 *  2. 把候选和大小、最近改动列成清单，不自动搬运、不自动删除；
 *  3. 记住主人给每一项标的「保留 / 可删除」；
 *  4. 只有已经标成「可删除」、且扫描后没再变过的项，才允许主人手动送进系统回收站。
 *
 * 不碰依赖目录内部（node_modules / .git / site-packages 等）和符号链接。
 */
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'

export const WORKSPACE_CANDIDATE_LIMIT = 300
export const WORKSPACE_TREE_FILE_LIMIT = 400_000

const PRUNE_DIRS = new Set([
  'node_modules', '.git', '.hg', '.svn', '.venv', 'venv', 'site-packages',
  '.pnpm-store', '.yarn', '.next', '.nuxt', '.turbo', '.parcel-cache',
])

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.tif', '.tiff', '.svg', '.psd'])
const PREVIEW_RE = /^(?:preview|预览)(?:$|[\s._-])/i
const BACKUP_NAME_RE = /(?:^|[\s._-])(?:backup|bak)(?:$|[\s._-]|\d)/i

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function toPosix(p) {
  return p.split(sep).join('/')
}

function isInside(root, file) {
  const rel = relative(root, file)
  return !!rel && !rel.startsWith('..') && !rel.includes(':') && resolve(root, rel) === resolve(file)
}

function isInsideOrSame(root, file) {
  const a = resolve(root)
  const b = resolve(file)
  if (a.toLowerCase() === b.toLowerCase()) return true
  return isInside(a, b)
}

function isSensitiveRoot(root) {
  const resolved = resolve(root)
  if (dirname(resolved) === resolved) return true
  const home = resolve(homedir())
  if (resolved.toLowerCase() === home.toLowerCase()) return true
  const win = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows'
  const low = resolved.toLowerCase()
  if (low === resolve(win).toLowerCase()) return true
  if (/^[a-z]:\\(?:program files(?: \(x86\))?|programdata|users)$/i.test(resolved)) return true
  return false
}

/** 目录分类：返回 null 表示不把整个目录当候选。 */
export function classifyDirName(name) {
  const raw = String(name || '')
  const n = raw.toLowerCase()
  if (!n) return null

  if (/^_?backups?(?:$|[-_.\s\d])/i.test(raw) || /(?:^|[-_.\s])备份(?:$|[-_.\s\d])/.test(raw)) {
    return { category: 'backup', reason: '名字像备份目录，删前多看一眼' }
  }
  if (/^_?(?:tmp|temp|temporary)(?:$|[-_.\s\d])/i.test(raw) || /^_tmp/i.test(raw)) {
    return { category: 'temp', reason: '名字带 tmp / temp，像临时目录' }
  }
  if (/^(?:__pycache__|\.[a-z0-9_-]*cache[a-z0-9_-]*|cache|caches|\.pnpm-store|\.yarn|node_modules|\.venv|venv)$/i.test(raw)) {
    return { category: 'cache', reason: '缓存或可重装的依赖目录，重建可能要花时间' }
  }
  if (/^_?(?:build|dist|out|target|coverage|gifbuild)(?:$|[-_.\s\d])/i.test(raw) || /^_work(?:$|[-_])/i.test(raw)) {
    return { category: 'build', reason: '名字像构建产物或中间工作目录，先确认成品已导出' }
  }
  if (/^_?logs?$/i.test(raw)) {
    return { category: 'log', reason: '日志目录' }
  }
  return null
}

/** 文件分类：返回 null 表示不是候选。 */
export function classifyFileName(name) {
  const raw = String(name || '')
  const n = raw.toLowerCase()
  const ext = extname(n)
  if (!n) return null

  if (ext === '.log' || n === 'debug.log') return { category: 'log', reason: '日志文件，多是排查记录' }
  if (/\.(?:bak|bak\d+|old|orig|save)$/.test(n) || /~$/.test(n) || /(?:^|[-_.\s])backup(?:$|[-_.\s\d])/.test(n) || /备份/.test(raw)) {
    return { category: 'backup', reason: '备份或旧副本，删前多看一眼' }
  }
  if (/^\~\$/.test(raw) || /\.(?:tmp|temp|part|partial|crdownload|download|swp|swo|stackdump)$/.test(n) || /^thumbs\.db$/i.test(raw) || /^\.ds_store$/i.test(raw)) {
    return { category: 'temp', reason: '临时或残留文件' }
  }
  if (ext === '.pyc' || ext === '.pyo') return { category: 'cache', reason: 'Python 编译缓存，下次运行会再生成' }
  if (ext === '.dmp') return { category: 'log', reason: '转储文件，多用于排查' }
  if (PREVIEW_RE.test(raw) && IMAGE_EXT.has(ext)) return { category: 'build', reason: '文件名像预览图 / 中间稿，成品还在确认一下' }
  if (IMAGE_EXT.has(ext) && /(?:^|[-_.\s])(?:preview|预览|临时|temp|tmp)(?:$|[-_.\s])/i.test(raw)) {
    return { category: 'build', reason: '文件名像预览图 / 中间稿' }
  }
  return null
}

const RECOMMENDATION = {
  temp: 'delete',
  log: 'delete',
  cache: 'review',
  build: 'review',
  backup: 'keep',
}

function decisionsPath(dshHome) {
  const home = dshHome ? resolve(dshHome) : resolve(process.env.DSH_HOME || join(homedir(), '.dsh'))
  return join(home, 'dsh-orphan-cleaner', 'workspace-decisions.json')
}

async function readDecisions(dshHome) {
  try {
    const raw = JSON.parse(await fs.readFile(decisionsPath(dshHome), 'utf8'))
    if (raw && typeof raw === 'object' && raw.decisions && typeof raw.decisions === 'object') return raw
  } catch {
    // 没有或坏了都当空记录；不因为决策文件坏了挡住巡检。
  }
  return { version: 1, updatedAt: null, decisions: {} }
}

async function writeJsonAtomic(file, value) {
  await fs.mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  try {
    await fs.rename(tmp, file)
  } catch (error) {
    if (error && error.code === 'EEXIST') {
      await fs.rm(file, { force: true }).catch(() => {})
      await fs.rename(tmp, file)
    } else {
      await fs.rm(tmp, { force: true }).catch(() => {})
      throw error
    }
  }
}

async function registeredRoots(dshHome) {
  const roots = []
  const seen = new Set()
  try {
    const raw = JSON.parse(await fs.readFile(join(resolve(dshHome), 'storages', 'workspace.json'), 'utf8'))
    const table = raw?.tables?.workspaces
    const list = Array.isArray(table) ? table : Object.values(table || {})
    for (const entry of list) {
      const p = entry?.path
      if (typeof p !== 'string' || !p.trim()) continue
      const resolved = resolve(p)
      const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved
      if (seen.has(key)) continue
      seen.add(key)
      roots.push({ path: resolved, name: String(entry?.title || basename(resolved) || resolved) })
    }
  } catch {
    // 没有登记表就返回空清单，不猜工作区。
  }
  return roots
}

function defaultDshHome(options) {
  return resolve(options.dshHome || process.env.DSH_HOME || join(homedir(), '.dsh'))
}

/** 递归量一个目录的体积、文件数和最近改动；跳过符号链接，防环。 */
async function measureDir(dir, rootStat, boundaryRoot) {
  let bytes = 0
  let files = 0
  let entries = 0
  let newest = rootStat.mtimeMs
  let unreadable = 0
  let limitHit = false
  const stack = [dir]
  while (stack.length > 0) {
    const current = stack.pop()
    let list
    try {
      list = await fs.readdir(current, { withFileTypes: true })
    } catch {
      unreadable += 1
      continue
    }
    for (const dirent of list) {
      entries += 1
      if (entries > WORKSPACE_TREE_FILE_LIMIT) {
        limitHit = true
        break
      }
      const full = join(current, dirent.name)
      let st
      try {
        st = await fs.lstat(full)
      } catch {
        unreadable += 1
        continue
      }
      if (st.isSymbolicLink()) continue
      if (st.mtimeMs > newest) newest = st.mtimeMs
      if (st.isDirectory()) {
        // 双保险：即使宿主把目录联接（junction）报成普通目录，也不跟到工作区外。
        try {
          const real = await fs.realpath(full)
          if (!isInside(boundaryRoot, real)) continue
        } catch {
          continue
        }
        stack.push(full)
      } else if (st.isFile()) {
        bytes += st.size
        files += 1
      }
    }
    if (limitHit) break
  }
  return { bytes, fileCount: files, newestMtimeMs: newest, unreadable, limitHit }
}

function makeCandidate({ rootInfo, root, full, relPath, type, stats, cls, mtimeMs, limitHit = false, unreadable = 0 }) {
  const id = sha256(`${root.toLowerCase()}\\0${toPosix(relPath)}`)
  const fileCount = type === 'file' ? 1 : (stats.fileCount || 0)
  const size = type === 'file' ? stats.size : (stats.bytes || 0)
  const modified = type === 'file' ? stats.mtimeMs : (stats.newestMtimeMs || stats.mtimeMs)
  const fingerprint = type === 'file'
    ? `file:${size}:${Math.round(stats.mtimeMs)}`
    : `dir:${size}:${fileCount}:${Math.round(stats.newestMtimeMs || stats.mtimeMs)}`
  return {
    id,
    fingerprint,
    workspace: rootInfo.name,
    root,
    path: full,
    relPath: toPosix(relPath),
    name: basename(full),
    type,
    size,
    fileCount,
    mtime: new Date(modified).toISOString(),
    category: cls.category,
    reason: cls.reason,
    recommendation: RECOMMENDATION[cls.category] || 'review',
    partial: limitHit || unreadable > 0,
    ...(limitHit ? { note: '目录太大，统计没有走完' } : unreadable > 0 ? { note: `有 ${unreadable} 处没权限读取` } : {}),
  }
}

/** 在非候选目录里浅扫散落的临时文件（最多往下两层）。 */
async function collectLooseFiles(rootInfo, root, rootEntries, foundIds, candidates) {
  const skipTop = new Set(
    rootEntries.filter((d) => d.isDirectory() && classifyDirName(d.name)).map((d) => d.name),
  )
  const walk = async (dir, depth) => {
    let list
    try {
      list = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const dirent of list) {
      if (candidates.length >= WORKSPACE_CANDIDATE_LIMIT) return
      const full = join(dir, dirent.name)
      let st
      try {
        st = await fs.lstat(full)
      } catch {
        continue
      }
      if (st.isSymbolicLink()) continue
      if (st.isFile()) {
        const cls = classifyFileName(dirent.name)
        if (!cls) continue
        const relPath = relative(root, full)
        const candidate = makeCandidate({
          rootInfo, root, full, relPath, type: 'file', stats: st, cls, mtimeMs: st.mtimeMs,
        })
        if (foundIds.has(candidate.id)) continue
        foundIds.add(candidate.id)
        candidates.push(candidate)
      } else if (st.isDirectory() && depth > 0) {
        // 顶层已经是候选的临时/构建/备份目录，整目录算一项，不再拆它的内部文件。
        if (depth === 2 && skipTop.has(dirent.name)) continue
        if (PRUNE_DIRS.has(dirent.name.toLowerCase())) continue
        // 候选目录由顶层统一收；这里只看散落文件，避免把依赖内部翻个底朝天。
        if (depth > 1) await walk(full, depth - 1)
      }
    }
  }
  await walk(root, 2)
  // rootEntries 只为保持签名清楚：顶层目录/文件已在调用方处理。
  void rootEntries
}

async function collect(dshHome, options = {}) {
  const started = Date.now()
  const roots = Array.isArray(options.roots)
    ? options.roots.map((r) => typeof r === 'string' ? { path: resolve(r), name: basename(resolve(r)) } : { path: resolve(r.path), name: String(r.name || basename(resolve(r.path))) })
    : await registeredRoots(dshHome)
  const candidates = []
  const foundIds = new Set()
  const workspaces = []
  let truncated = false

  for (const rootInfo of roots) {
    const info = { name: rootInfo.name, path: rootInfo.path, exists: false, candidateCount: 0, candidateBytes: 0, error: null }
    workspaces.push(info)
    if (isSensitiveRoot(rootInfo.path)) {
      info.error = '系统或用户主目录，跳过'
      continue
    }
    let rootStat
    let rootEntries
    try {
      rootStat = await fs.lstat(rootInfo.path)
      if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
        info.error = '不是普通目录，跳过'
        continue
      }
      rootEntries = await fs.readdir(rootInfo.path, { withFileTypes: true })
      info.exists = true
    } catch {
      info.error = '目录不存在或读不到'
      continue
    }
    void rootStat

    const beforeCount = candidates.length
    for (const dirent of rootEntries) {
      if (candidates.length >= WORKSPACE_CANDIDATE_LIMIT) {
        truncated = true
        break
      }
      const full = join(rootInfo.path, dirent.name)
      let st
      try {
        st = await fs.lstat(full)
      } catch {
        continue
      }
      if (st.isSymbolicLink()) continue
      try {
        const real = await fs.realpath(full)
        if (!isInsideOrSame(rootInfo.path, real)) continue
      } catch {
        continue
      }
      if (st.isDirectory()) {
        const cls = classifyDirName(dirent.name)
        if (!cls) continue
        const stats = await measureDir(full, st, rootInfo.path)
        const candidate = makeCandidate({
          rootInfo: rootInfo, root: rootInfo.path, full,
          relPath: relative(rootInfo.path, full), type: 'dir', stats, cls,
          limitHit: stats.limitHit, unreadable: stats.unreadable,
        })
        if (foundIds.has(candidate.id)) continue
        foundIds.add(candidate.id)
        candidates.push(candidate)
      } else if (st.isFile()) {
        const cls = classifyFileName(dirent.name)
        if (!cls) continue
        const candidate = makeCandidate({
          rootInfo, root: rootInfo.path, full,
          relPath: relative(rootInfo.path, full), type: 'file', stats: st, cls, mtimeMs: st.mtimeMs,
        })
        if (foundIds.has(candidate.id)) continue
        foundIds.add(candidate.id)
        candidates.push(candidate)
      }
    }
    if (candidates.length < WORKSPACE_CANDIDATE_LIMIT) {
      await collectLooseFiles(rootInfo, rootInfo.path, rootEntries, foundIds, candidates)
    }
    const mine = candidates.slice(beforeCount)
    info.candidateCount = mine.length
    info.candidateBytes = mine.reduce((sum, item) => sum + item.size, 0)
  }

  candidates.sort((a, b) => b.size - a.size || a.relPath.localeCompare(b.relPath, 'zh-CN'))
  return { scannedAt: new Date(started).toISOString(), elapsedMs: Date.now() - started, workspaces, candidates, truncated, limit: WORKSPACE_CANDIDATE_LIMIT }
}

function finalize(collected, decisions, now = Date.now()) {
  const counts = {
    total: 0, totalBytes: 0, undecided: 0, undecidedBytes: 0,
    keep: 0, keepBytes: 0, delete: 0, deleteBytes: 0, byCategory: {},
  }
  const items = collected.candidates.map((candidate) => {
    const saved = decisions.decisions?.[candidate.id]
    const matched = saved && saved.fingerprint === candidate.fingerprint && (saved.decision === 'keep' || saved.decision === 'delete')
    const decision = matched ? saved.decision : null
    counts.total += 1
    counts.totalBytes += candidate.size
    if (decision === 'keep') {
      counts.keep += 1
      counts.keepBytes += candidate.size
    } else if (decision === 'delete') {
      counts.delete += 1
      counts.deleteBytes += candidate.size
    } else {
      counts.undecided += 1
      counts.undecidedBytes += candidate.size
    }
    const cat = counts.byCategory[candidate.category] || { count: 0, bytes: 0 }
    cat.count += 1
    cat.bytes += candidate.size
    counts.byCategory[candidate.category] = cat
    const { path, ...rest } = candidate
    return {
      ...rest,
      decision,
      staleDecision: !!(saved && !matched),
      ageDays: Math.max(0, Math.floor((now - new Date(candidate.mtime).getTime()) / 86400000)),
    }
  })
  const byId = new Map(collected.candidates.map((c) => [c.id, c]))
  return {
    scannedAt: collected.scannedAt,
    elapsedMs: collected.elapsedMs,
    workspaces: collected.workspaces,
    items,
    counts,
    truncated: collected.truncated,
    limit: collected.limit,
    _byId: byId,
  }
}

function publicState(state) {
  const { _byId, ...rest } = state
  return rest
}

/**
 * 扫描所有登记的 DSH 工作区，只读，不移动任何文件。
 * @param {{dshHome?: string, roots?: Array<string|{path:string,name?:string}>, now?: number}} [options]
 */
export async function scanWorkspace(options = {}) {
  const dshHome = defaultDshHome(options)
  const receivedAt = Date.now()
  const collected = await collect(dshHome, options)
  const decisions = await readDecisions(dshHome)
  // 用扫描开始时刻估算“多少天前”，避免大目录量完时间差偏大。
  return finalize(collected, decisions, options.now ?? receivedAt)
}

/** Host 端自用：给“打开所在位置”找候选的真实路径，不把路径交给浏览器。 */
export async function findWorkspaceItem(id, options = {}) {
  const dshHome = defaultDshHome(options)
  const collected = await collect(dshHome, options)
  return collected.candidates.find((c) => c.id === String(id || '')) || null
}

/**
 * 给一项标「keep / delete」，或传 null 清掉标记。
 * 每次都会重新扫描并核对指纹：文件变过，旧决定不算数。
 */
export async function decideWorkspace(id, decision, options = {}) {
  if (!['keep', 'delete', null].includes(decision)) throw new Error('bad-decision')
  const dshHome = defaultDshHome(options)
  const receivedAt = Date.now()
  const collected = await collect(dshHome, options)
  const candidate = collected.candidates.find((c) => c.id === String(id || ''))
  if (!candidate) throw new Error('candidate-not-found')
  const saved = await readDecisions(dshHome)
  if (decision === null) {
    delete saved.decisions[candidate.id]
  } else {
    saved.decisions[candidate.id] = {
      decision,
      fingerprint: candidate.fingerprint,
      relPath: candidate.relPath,
      decidedAt: new Date().toISOString(),
    }
  }
  saved.updatedAt = new Date().toISOString()
  await writeJsonAtomic(decisionsPath(dshHome), saved)
  return publicState(finalize(collected, saved, options.now ?? receivedAt))
}

/**
 * Windows 上不依赖 Electron 的回收站兜底：调用系统自带的
 * Microsoft.VisualBasic.FileSystem，把文件/目录整项送进系统回收站。
 * DSH 的插件宿主是纯 Node 进程，`import('electron')` 拿不到 shell，
 * 所以在真实桌面端走这条 PowerShell 5.1 路径。
 */
function recycleWithWindowsPowerShell(fullPath) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName Microsoft.VisualBasic',
    '$p = $env:OC_TRASH_PATH',
    "if ([string]::IsNullOrWhiteSpace($p)) { throw 'empty-path' }",
    'if ([System.IO.Directory]::Exists($p)) {',
    '  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs, [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin, [Microsoft.VisualBasic.FileIO.UICancelOption]::DoNothing)',
    '} elseif ([System.IO.File]::Exists($p)) {',
    '  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs, [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin, [Microsoft.VisualBasic.FileIO.UICancelOption]::DoNothing)',
    '} else { throw \'not-found\' }',
    'if ([System.IO.File]::Exists($p) -or [System.IO.Directory]::Exists($p)) { throw \'still-there\' }',
    '',
  ].join('\r\n')
  return new Promise((resolvePromise, rejectPromise) => {
    const exe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    execFile(
      exe,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      {
        env: { ...process.env, OC_TRASH_PATH: fullPath },
        timeout: 120_000,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolvePromise()
          return
        }
        if (error.killed) {
          rejectPromise(new Error('送进回收站超时了，文件可能还在原处，请刷新后确认'))
          return
        }
        const detail = String(stderr || stdout || '').replace(/\s+/g, ' ').trim()
        const reason = detail ? `（${detail.slice(0, 180)}）` : (error.code ? `（${error.code}）` : '')
        rejectPromise(new Error(`系统回收站没收下这一项${reason}`))
      },
    )
  })
}

async function defaultTrash(fullPath) {
  try {
    const electron = await import('electron')
    const shell = electron?.shell ?? electron?.default?.shell
    if (shell && typeof shell.trashItem === 'function') {
      await shell.trashItem(fullPath)
      return
    }
  } catch {
    // 纯 Node 宿主里没有 Electron shell，继续走 Windows 系统兜底。
  }
  if (process.platform === 'win32') {
    await recycleWithWindowsPowerShell(fullPath)
    return
  }
  throw new Error('系统回收站不可用')
}

/**
 * 把主人已标「可删除」的项手动送进系统回收站。
 * 服务端再次扫描并核对：没标 delete、指纹变过、缺文件、路径不在工作区里，统统跳过。
 * @param {string[]} ids
 * @param {{dshHome?: string, roots?: any[], now?: number, trash?: (fullPath: string) => Promise<void>}} [options]
 */
export async function trashWorkspaceItems(ids, options = {}) {
  const dshHome = defaultDshHome(options)
  const receivedAt = Date.now()
  const collected = await collect(dshHome, options)
  const saved = await readDecisions(dshHome)
  const state = finalize(collected, saved, options.now ?? receivedAt)
  const trash = typeof options.trash === 'function' ? options.trash : defaultTrash
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).map((id) => String(id || '')).filter(Boolean))]
  const result = { requested: wanted.length, moved: 0, bytes: 0, movedItems: [], skipped: [] }
  const rootByPath = new Map(collected.workspaces.map((w) => [w.path.toLowerCase(), w.path]))
  let changed = false

  for (const id of wanted) {
    const candidate = collected.candidates.find((c) => c.id === id)
    if (!candidate) {
      result.skipped.push({ id, reason: 'missing', message: '这一项已经不在巡检清单里了' })
      continue
    }
    const item = state.items.find((entry) => entry.id === id)
    if (!item || item.decision !== 'delete') {
      result.skipped.push({ id, relPath: candidate.relPath, reason: 'not-approved', message: '还没标成可删除，或者扫描后它变过了' })
      continue
    }
    const root = rootByPath.get(candidate.root.toLowerCase())
    if (!root || !isInside(root, candidate.path)) {
      result.skipped.push({ id, relPath: candidate.relPath, reason: 'outside-workspace', message: '路径不在登记的工作区里' })
      continue
    }
    let st
    try {
      st = await fs.lstat(candidate.path)
    } catch {
      result.skipped.push({ id, relPath: candidate.relPath, reason: 'missing', message: '文件已经不在了' })
      continue
    }
    if (st.isSymbolicLink() || (candidate.type === 'dir' ? !st.isDirectory() : !st.isFile())) {
      result.skipped.push({ id, relPath: candidate.relPath, reason: 'changed', message: '类型变了，请重新扫描' })
      continue
    }
    try {
      const real = await fs.realpath(candidate.path)
      if (!isInside(root, real)) {
        result.skipped.push({ id, relPath: candidate.relPath, reason: 'outside-workspace', message: '它不是工作区里的普通文件/目录' })
        continue
      }
    } catch {
      result.skipped.push({ id, relPath: candidate.relPath, reason: 'missing', message: '文件已经不在了' })
      continue
    }
    try {
      await trash(candidate.path)
      result.moved += 1
      result.bytes += candidate.size
      result.movedItems.push({ id, relPath: candidate.relPath, size: candidate.size, type: candidate.type })
      delete saved.decisions[id]
      changed = true
    } catch (error) {
      result.skipped.push({ id, relPath: candidate.relPath, reason: 'trash-failed', message: String(error?.message || '回收站没收下') })
    }
  }

  if (changed) {
    saved.updatedAt = new Date().toISOString()
    await writeJsonAtomic(decisionsPath(dshHome), saved)
  }
  return result
}

/** 仅用于测试/诊断：导出当前决策文件路径。 */
export function workspaceDecisionsPath(dshHome) {
  return decisionsPath(dshHome)
}
