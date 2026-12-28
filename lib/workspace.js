/**
 * 聊天附件清道夫 · 工作区巡检（0.5.0）
 *
 * 只做四件事：
 *  1. 按 DSH 登记的工作区，找出名字像临时/备份/缓存/构建中间产物的目录和散落文件；
 *  2. 纯本地「看内容再说话」：统计里面装的是正式文档、源码还是打包运行库碎片，
 *     跟「交付」目录和指定来源目录对账有没有成品/源码备份，结合最后改动时间给出大白话建议和理由；
 *     （只看文件名、扩展名、目录结构和时间，不读文件正文、不联网、不调模型。）
 *  3. 记住主人给每一项标的「保留 / 可删除」；
 *  4. 只有已经标成「可删除」、且扫描后没再变过的项，才允许主人手动送进系统回收站。
 *
 * 软件建议（recommendation）只作提示，永远不会自动变成主人的标记（decision）。
 * 不碰依赖目录内部（node_modules / .git / site-packages 等）的符号链接。
 */
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'

export const WORKSPACE_CANDIDATE_LIMIT = 300
export const WORKSPACE_TREE_FILE_LIMIT = 400_000
export const WORKSPACE_RECENT_DAYS = 3
export const WORKSPACE_DELETE_MIN_AGE_DAYS = 14
export const WORKSPACE_VERIFIED_COPY_MIN_AGE_DAYS = 7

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

// —— 0.5.0 纯本地「看内容再说话」判定（只看名字/扩展名/目录结构/时间，不读正文、不联网） ——

const FORMAL_DOC_EXT = new Set([
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.pdf', '.wps', '.et', '.dps',
  '.dwg', '.dxf', '.step', '.stp', '.igs', '.iges',
])
const CODE_EXT = new Set([
  '.py', '.pyw', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.c', '.cpp', '.cc', '.h', '.hpp',
  '.cs', '.java', '.go', '.rs', '.sh', '.sql', '.vue',
])
const SCRIPT_EXT = new Set(['.ps1', '.bat', '.cmd', '.url', '.lnk'])
const RUNTIME_BIN_EXT = new Set([
  '.exe', '.dll', '.pyd', '.pyz', '.pyc', '.pyo', '.whl', '.so', '.dylib', '.lib', '.a', '.pak',
])
const PY_CACHE_EXT = new Set(['.pyc', '.pyo'])
const DEBRIS_EXT = new Set(['.tmp', '.temp', '.log', '.bak~', '.crdownload', '.part', '.partdownload'])
const ARCHIVE_EXT = new Set(['.zip', '.7z', '.rar', '.tar', '.gz'])
const MEDIA_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.mp4', '.mov', '.wav', '.mp3', '.svg', '.ico'])

const RUNTIME_DIR_SEGS = new Set([
  '_internal', 'pylib', 'pyz', 'carchive', '__pycache__', '_tcl_data', 'tcl8', 'tcl8.6', 'tk8.6',
  'tcl', 'tk', 'site-packages', 'lib-dynload',
])
const DEP_DIR_SEGS = new Set(['node_modules', '.git', 'site-packages', 'venv', '.venv'])
const HASH_BLOB_RE = /^[0-9a-f]{32,}$/i
const SOURCE_REF_RE = /_src(?:\b|[-_.(])|源码|源代码|source/i
const ARCHIVE_NAME_RE = /\.(?:zip|7z|rar)$/i
const TECH_HINT_RE = /^(?:src(?:_|$)|dist(?:_|$)|build|work|pyz|carchive|_internal|pylib|v\d|xxpy|python|output|release|debug|temp|tmp)/i

function isInsideRuntimeDir(dirSegsLower) {
  for (const seg of dirSegsLower) {
    if (RUNTIME_DIR_SEGS.has(seg) || seg.endsWith('.dist-info') || seg.endsWith('.egg-info')) return true
  }
  return false
}

function isInsideDepDir(dirSegsLower) {
  for (const seg of dirSegsLower) if (DEP_DIR_SEGS.has(seg)) return true
  return false
}

/** 去掉版本号、离线版字样和标点，得到用来对账的「主干名」。 */
function stemOf(name) {
  let s = String(name || '').toLowerCase().trim()
  s = s.replace(/\.(?:zip|7z|rar|exe|spec)$/i, '')
  s = s.replace(/[_\-\s]*v?\d+\.\d+(?:\.\d+){0,2}(?:[-_]?src)?/gi, ' ')
  s = s.replace(/[_\-\s]*(?:win64|x64|win32|windows|纯离线绿色版|纯离线|离线桌面版|离线版|绿色版|免安装版|安装包|便携版)/gi, ' ')
  s = s.replace(/[_\-\s]*20\d{6}/g, ' ')
  return s.replace(/[\s_\-—–·（）()【】[\]【】、，,.:：]+/g, '').trim()
}

function extractProductHints(profile, candidateName) {
  const out = []
  const seen = new Set()
  const add = (raw) => {
    const s = String(raw || '').trim()
    if (!s || s.length < 4 || s.length > 60) return
    if (!/[\u4e00-\u9fa5]{2}/.test(s)) return
    if (TECH_HINT_RE.test(s)) return
    const st = stemOf(s)
    if (st.length < 4 || seen.has(st)) return
    seen.add(st)
    out.push({ raw: s, stem: st })
  }
  for (const n of profile.productDirNames || []) add(n)
  const base = String(candidateName || '').replace(/^_?(?:tmp|temp|build|dist)[-_]/i, '').replace(/^_+/, '')
  if (base !== candidateName) add(base)
  return out
}

/** 判断对账条目名是否跟产品主题名对得上（主干互相包含，且重叠部分至少 4 个字）。 */
function hintMatchesEntry(hint, entryName) {
  const es = stemOf(entryName)
  if (!es || es.length < 4) return false
  if (hint.stem.includes(es) || es.includes(hint.stem)) {
    return Math.min(hint.stem.length, es.length) >= 4
  }
  return false
}

function matchRefHints(hints, refs, cap = 3) {
  const out = []
  for (const ref of refs) {
    if (out.some((x) => x.label === ref.label)) continue
    if (hints.some((h) => hintMatchesEntry(h, ref.name))) {
      out.push(ref)
      if (out.length >= cap) break
    }
  }
  return out
}

function fmtBytesShort(n) {
  const num = Number(n) || 0
  if (num < 1024) return `${num} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = num
  let i = -1
  do { v /= 1024; i += 1 } while (v >= 1024 && i < units.length - 1)
  return `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`
}

/** 单次遍历同时完成体积统计与内容画像，保证文件数/字节数跟以前完全一致。 */
async function profileDir(dir, rootStat, boundaryRoot) {
  let bytes = 0
  let files = 0
  let entries = 0
  let newest = rootStat.mtimeMs
  let unreadable = 0
  let limitHit = false
  const extCounts = Object.create(null)
  let extKeyCount = 0
  let officeCount = 0
  let codeCount = 0
  let scriptCount = 0
  let exeCount = 0
  let nonScriptCodeCount = 0
  let runtimeCount = 0
  let pureJunkCount = 0
  let archiveCount = 0
  let mediaCount = 0
  const officeSamples = []
  const codeSamples = []
  const otherSamples = []
  const runtimeSamples = []
  const productDirSet = new Set()
  const sourceFolderSet = new Set()
  const topMap = new Map()
  const stack = [{ full: dir, rel: '' }]
  while (stack.length > 0) {
    const cur = stack.pop()
    let list
    try {
      list = await fs.readdir(cur.full, { withFileTypes: true })
    } catch {
      unreadable += 1
      continue
    }
    for (const dirent of list) {
      entries += 1
      if (entries > WORKSPACE_TREE_FILE_LIMIT) { limitHit = true; break }
      const name = dirent.name
      const full = join(cur.full, name)
      const rel = cur.rel ? `${cur.rel}/${name}` : name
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
        const segDepth = cur.rel ? 2 : 1
        if (segDepth === 1 && productDirSet.size < 120) productDirSet.add(name)
        if (cur.rel && (cur.rel.toLowerCase() === 'dist' || cur.rel.toLowerCase().startsWith('dist_')) && productDirSet.size < 120) {
          productDirSet.add(name)
        }
        try {
          const real = await fs.realpath(full)
          if (!isInside(boundaryRoot, real)) continue
        } catch {
          continue
        }
        stack.push({ full, rel })
      } else if (st.isFile()) {
        bytes += st.size
        files += 1
        const inSub = rel.includes('/')
        // 用完整目录段（排除最后一段文件名本身）判断运行库/依赖目录。
        const allParts = rel.toLowerCase().split('/')
        const dirParts = allParts.slice(0, -1)
        const inRuntimeDir = isInsideRuntimeDir(dirParts)
        const inDepDir = isInsideDepDir(dirParts)
        const ext = extname(name).toLowerCase()
        const extKey = ext || '(无后缀)'
        if (extKey in extCounts || extKeyCount < 300) {
          if (!(extKey in extCounts)) extKeyCount += 1
          extCounts[extKey] = (extCounts[extKey] || 0) + 1
        }
        const isCode = CODE_EXT.has(ext) && !inRuntimeDir && !inDepDir
        const isScript = SCRIPT_EXT.has(ext) && !inRuntimeDir && !inDepDir
        // 打包软件 _internal 里附带的 default.docx / template.xlsx 是库模板，不算主人的正式文档。
        const isFormal = FORMAL_DOC_EXT.has(ext) && !inRuntimeDir && !inDepDir
        const isRuntime = !isCode && (inRuntimeDir || RUNTIME_BIN_EXT.has(ext))
        const isPureJunk = PY_CACHE_EXT.has(ext) || inRuntimeDir || DEBRIS_EXT.has(ext) || (!ext && inRuntimeDir) || (!ext && HASH_BLOB_RE.test(name))
        const isArchive = ARCHIVE_EXT.has(ext)
        const isMedia = MEDIA_EXT.has(ext)
        if (isFormal) {
          officeCount += 1
          if (officeSamples.length < 8) officeSamples.push(rel)
        }
        if (isCode) {
          codeCount += 1
          nonScriptCodeCount += 1
          if (codeSamples.length < 8) codeSamples.push(rel)
        }
        if (isScript) {
          scriptCount += 1
          if (codeSamples.length < 8) codeSamples.push(rel)
        }
        if (ext === '.exe') exeCount += 1
        if (isCode && inSub && dirParts[0] && /^src/i.test(dirParts[0])) sourceFolderSet.add(rel.split('/')[0])
        if (isRuntime) runtimeCount += 1
        if (isPureJunk) pureJunkCount += 1
        if (isArchive) archiveCount += 1
        if (isMedia) mediaCount += 1
        if (!isFormal && !isCode && !isRuntime && otherSamples.length < 16) otherSamples.push(rel)
        if (isRuntime && runtimeSamples.length < 6) runtimeSamples.push(rel)

        if (inSub) {
          const topRaw = rel.split('/')[0]
          let t = topMap.get(topRaw)
          if (!t && topMap.size < 1200) {
            t = { name: topRaw, size: 0, files: 0, newestMtimeMs: st.mtimeMs, officeCount: 0, codeCount: 0, runtimeOrJunk: 0 }
            topMap.set(topRaw, t)
          }
          if (t) {
            t.size += st.size
            t.files += 1
            if (st.mtimeMs > t.newestMtimeMs) t.newestMtimeMs = st.mtimeMs
            if (isFormal) t.officeCount += 1
            if (isCode) t.codeCount += 1
            if (isPureJunk || isRuntime) t.runtimeOrJunk += 1
          }
        }
      }
    }
    if (limitHit) break
  }
  return {
    bytes, fileCount: files, newestMtimeMs: newest, unreadable, limitHit,
    extCounts, officeCount, codeCount, scriptCount, nonScriptCodeCount, exeCount, runtimeCount, pureJunkCount, archiveCount, mediaCount,
    officeSamples, codeSamples, otherSamples, runtimeSamples,
    productDirNames: [...productDirSet].filter((n) => !/backup|备份/i.test(n)),
    sourceFolders: [...sourceFolderSet],
    topFoldersRaw: [...topMap.values()],
  }
}

function topExtsText(extCounts, topN = 4) {
  return Object.entries(extCounts || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([ext, n]) => `${ext} ${n} 个`)
    .join('、')
}

/** 只读列「交付」和可选来源目录（如 D:\公司内网小程序）的一层目录名，绝不递归翻文件。 */
async function buildReferenceIndex(rootPath, options = {}) {
  const delivered = []
  const siblingPackages = []
  const siblingSources = []
  try {
    const list = await fs.readdir(join(rootPath, '交付'), { withFileTypes: true })
    for (const e of list) {
      if (e.name.startsWith('.')) continue
      delivered.push({
        name: e.name,
        label: `交付/${e.name}`,
        isArchive: ARCHIVE_NAME_RE.test(e.name),
        isSource: SOURCE_REF_RE.test(e.name),
      })
    }
  } catch {
    // 没有「交付」目录就跳过这一层对账。
  }
  const siblingRoots = Array.isArray(options.siblingRoots)
    ? options.siblingRoots
    : (process.platform === 'win32' ? ['D:\\公司内网小程序'] : [])
  const labelRootName = (p) => basename(p) || p
  for (const sib of siblingRoots) {
    const sibPath = resolve(String(sib || ''))
    if (!sib || isInsideOrSame(rootPath, sibPath) || isSensitiveRoot(sibPath)) continue
    const sibName = labelRootName(sibPath)
    let top
    try {
      top = await fs.readdir(sibPath, { withFileTypes: true })
    } catch {
      continue
    }
    const pushArchive = (name, label) => {
      if (!ARCHIVE_NAME_RE.test(name)) return
      const entry = { name, label, isArchive: true }
      if (SOURCE_REF_RE.test(name)) siblingSources.push(entry)
      else siblingPackages.push(entry)
    }
    for (const e of top.slice(0, 80)) {
      if (e.name.startsWith('.')) continue
      if (e.isFile()) {
        pushArchive(e.name, `${sibName}/${e.name}`)
      } else if (e.isDirectory()) {
        if (SOURCE_REF_RE.test(e.name)) {
          siblingSources.push({ name: e.name, label: `${sibName}/${e.name}`, isDir: true })
        }
        let sub
        try {
          sub = await fs.readdir(join(sibPath, e.name), { withFileTypes: true })
        } catch {
          continue
        }
        for (const se of sub.slice(0, 120)) {
          if (se.name.startsWith('.')) continue
          if (se.isFile()) pushArchive(se.name, `${sibName}/${e.name}/${se.name}`)
        }
      }
    }
  }
  return { delivered, siblingPackages, siblingSources }
}

function daysSinceMs(ms, nowMs) {
  if (!ms) return 0
  return Math.max(0, Math.floor((nowMs - ms) / 86_400_000))
}

function agePhrase(days, verb = '还有改动') {
  if (days <= 0) return verb === '还有改动' ? '今天还有改动' : '今天刚动过'
  if (days <= WORKSPACE_RECENT_DAYS) return `最近 ${days} 天${verb === '还有改动' ? '还有改动' : '动过'}`
  return `已经 ${days} 天没动过`
}

function buildContentsSummary(profile, nowMs) {
  const exts = Object.entries(profile.extCounts || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([ext, count]) => ({ ext, count }))
  const topFolders = (profile.topFoldersRaw || [])
    .slice()
    .sort((a, b) => b.size - a.size)
    .slice(0, 8)
    .map((t) => {
      const kindNote = t.officeCount > 0 ? '含文档/表格' : t.codeCount > 0 ? '含代码' : (t.runtimeOrJunk / Math.max(1, t.files) >= 0.8 ? '基本是运行库/缓存' : '杂项文件')
      return { name: t.name, size: t.size, files: t.files, ageDays: daysSinceMs(t.newestMtimeMs, nowMs), kindNote }
    })
  const samples = []
  const seen = new Set()
  const pushAll = (arr) => {
    for (const s of arr || []) {
      if (samples.length >= 8) return
      if (!seen.has(s)) { seen.add(s); samples.push(s) }
    }
  }
  pushAll(profile.officeSamples)
  pushAll(profile.codeSamples)
  pushAll(profile.otherSamples)
  pushAll(profile.runtimeSamples)
  return {
    extCount: profile.fileCount || 0,
    officeCount: profile.officeCount || 0,
    codeCount: profile.codeCount || 0,
    runtimePct: Math.round(((profile.runtimeCount || 0) / Math.max(1, profile.fileCount || 0)) * 100),
    topExts: exts,
    topFolders,
    samples: samples.slice(0, 8),
  }
}

/** 目录定档：核心原则——有正式文档/源码不轻言删，有可靠对账的纯运行库副本敢给明确建议，拿不准就老实说拿不准。 */
function judgeDirectory(item, profile, refIndex, nowMs, category) {
  const files = profile.fileCount || 0
  const days = daysSinceMs(item.modifiedMs ?? Date.parse(item.mtime), nowMs)
  const hints = extractProductHints(profile, item.name)
  const delHits = matchRefHints(hints, (refIndex.delivered || []).filter((r) => !r.isSource))
  const pkgHits = matchRefHints(hints, refIndex.siblingPackages || [])
  const srcHits = matchRefHints(hints, refIndex.siblingSources || [])
  const extText = topExtsText(profile.extCounts, 4)
  const recentNote = agePhrase(days)
  const contents = buildContentsSummary(profile, nowMs)
  // 软件目录里孤零零一两个「创建快捷方式.bat」只是启动器，不当源码保护；有 .py/.js 等真代码或 ≥3 个脚本才算。
  const effectiveCode = (profile.exeCount >= 1 && profile.nonScriptCodeCount === 0 && profile.scriptCount <= 2)
    ? 0
    : (profile.codeCount || 0)
  const srcFolders = profile.sourceFolders || []
  const isSourceProject = srcFolders.length > 0 || effectiveCode >= 10

  if (files === 0) {
    const del = days >= WORKSPACE_VERIFIED_COPY_MIN_AGE_DAYS
    return {
      recommendation: del ? 'delete' : 'review',
      verdict: '空文件夹，里面什么都没有',
      reasons: ['一个文件都没有，不占地方', recentNote + (del ? '，删掉无影响' : '，刚建不久可以先留着')],
      contents,
    }
  }

  const pureJunkRatio = profile.pureJunkCount / files
  const runtimeRatio = profile.runtimeCount / files
  const isPureTempByName = category === 'log' || category === 'cache'

  // 1) 备份类目录优先按备份处理（避免里面的 xlsx/py 触发无关的「交付」对账）
  if (category === 'backup') {
    const parts = []
    if (profile.officeCount > 0) parts.push(`${profile.officeCount} 个文档/表格`)
    if (effectiveCode > 0) parts.push(`${effectiveCode} 个代码文件`)
    if (parts.length === 0) parts.push('各类备份文件')
    return {
      recommendation: 'keep',
      verdict: '备份文件夹，默认建议留着',
      reasons: [
        `里面存的是备份（${parts.join('、')}，共 ${fmtBytesShort(item.size)}），${recentNote}`,
        '备份的价值就是以防万一；确认正主文件都好好的、不需要这份备份时，再手动标「可删除」',
      ],
      contents,
    }
  }

  // 2) 纯缓存 / 日志 / Python 拆包缓存碎片（无正式文档、无自有代码）
  if ((isPureTempByName || pureJunkRatio >= 0.9) && profile.officeCount === 0 && effectiveCode === 0) {
    const logCount = (profile.extCounts?.['.log'] || 0) + (profile.extCounts?.['.dmp'] || 0)
    const logDominant = category === 'log' || logCount / files >= 0.7
    const minDays = logDominant
      ? WORKSPACE_DELETE_MIN_AGE_DAYS
      : (pureJunkRatio >= 0.9 ? WORKSPACE_VERIFIED_COPY_MIN_AGE_DAYS : WORKSPACE_DELETE_MIN_AGE_DAYS)
    const oldEnough = days >= minDays
    const verifiedElsewhere = pkgHits.length > 0 || delHits.length > 0
    const whereLabel = pkgHits[0]?.label || delHits[0]?.label || ''
    const pureVerdict = verifiedElsewhere && !logDominant
      ? '软件解包副本，原版压缩包还在别处，可删'
      : (logDominant ? '日志/调试记录残留，不是资料' : '纯拆包缓存碎片，删了不影响软件和资料')
    return {
      recommendation: oldEnough ? 'delete' : 'review',
      verdict: pureVerdict,
      reasons: [
        logDominant
          ? `主要是日志/调试记录（${extText}），不是文档也不是代码`
          : `${Math.round(pureJunkRatio * 100)}% 是缓存或打包运行库散件（${extText}），没有文档和代码`,
        ...(verifiedElsewhere ? [`原版压缩包在：「${whereLabel}」，删了重新解压就能恢复`] : []),
        recentNote,
        oldEnough
          ? (logDominant ? '删掉不影响软件和资料；要是还在报错，新的日志会自己再生成' : (verifiedElsewhere ? '确认是解压副本后就可以放心删' : '删了不影响软件和资料，要用时系统或软件会自动重建'))
          : (logDominant ? `日志满 ${minDays} 天没动再清更稳妥，现在还不到天数` : `这类纯缓存满 ${minDays} 天没动就建议清，现在还不到天数，先留几天`),
      ],
      contents,
    }
  }

  // 3) 成规模的软件源码（有 src* 源码目录，或 ≥10 个代码文件且没有大批正式文档）→ 不当垃圾删
  if (isSourceProject && (profile.officeCount === 0 || profile.officeCount < 10)) {
    const where = srcFolders.length > 0 ? `（在 ${srcFolders.slice(0, 3).join('、')} 目录里）` : `（如 ${profile.codeSamples[0] || ''}）`
    const extraDoc = profile.officeCount > 0 ? `另外还带 ${profile.officeCount} 个文档（如 ${profile.officeSamples[0]}），也建议留好` : ''
    if (srcHits.length > 0 && days >= WORKSPACE_DELETE_MIN_AGE_DAYS) {
      return {
        recommendation: 'review',
        verdict: `里面有软件源码，但别处找到了源码备份`,
        reasons: [
          `找到 ${effectiveCode} 个代码文件${where}`,
          ...(extraDoc ? [extraDoc] : []),
          `在「${srcHits[0].label}」找到了对应的源码包/交接目录`,
          `${recentNote}；源码不比成品，确认两边一致、这边没单独改过再手动标「可删除」`,
        ],
        contents,
      }
    }
    const pkgNote = pkgHits.length > 0 || delHits.length > 0
      ? `打包好的软件在别处有（${(delHits[0]?.label || pkgHits[0]?.label)}），但没核实到单独的源码压缩包（_src / 源码包）备份`
      : '在「交付」和来源目录里都没核实到这份代码的源码备份'
    return {
      recommendation: 'review',
      verdict: '里面有软件源码，别当垃圾删',
      reasons: [
        `找到 ${effectiveCode} 个代码文件${where}，不只是打包垃圾`,
        ...(extraDoc ? [extraDoc] : []),
        pkgNote,
        recentNote + '；建议标「保留」，除非你确认这些源码早就合并归档到别处了',
      ],
      contents,
    }
  }

  // 4) 有正式办公文档 / 表格 / PDF / 图纸（非打包库自带模板）→ 建议保留
  if (profile.officeCount > 0) {
    const eg = profile.officeSamples.slice(0, 2).join('、')
    const reasons = [`里面有 ${profile.officeCount} 个文档/表格/PDF/图纸，比如：${eg}`]
    if (effectiveCode > 0) reasons.push(`另外还有 ${effectiveCode} 个代码文件，不像纯打包垃圾`)
    reasons.push('正规文件混在临时/工作目录里，别整批删；确认这些文档都另存好了再手动处理')
    return { recommendation: 'keep', verdict: '里面有文档/表格/图纸，建议保留', reasons, contents }
  }

  // 5) 少量零散临时脚本（脚本占目录主体、无 src 目录、无正式文档）→ 平静说明是脚本，不夸大成「软件源码」
  if (effectiveCode > 0 && (effectiveCode / files >= 0.4 || files <= 6)) {
    const oldEnough = days >= WORKSPACE_DELETE_MIN_AGE_DAYS
    const scriptFiles = effectiveCode + (profile.scriptCount || 0)
    return {
      recommendation: 'review',
      verdict: days <= WORKSPACE_RECENT_DAYS ? '里面有最近刚用的小脚本，先留着' : '只有几个零散小脚本，没有别的资料',
      reasons: [
        `一共只有 ${scriptFiles} 个代码/脚本文件（如 ${profile.codeSamples[0] || ''}），更像一次性处理/测试脚本，不是整套软件源码`,
        recentNote,
        oldEnough
          ? '如果这几个小脚本以后不用了，手动标「可删除」就行；拿不准就打开看一眼'
          : (days <= WORKSPACE_RECENT_DAYS ? '刚用没几天，建议先留着；确定不用时再手动标「可删除」' : '8~14 天没动还不算陈年老文件，拿不准脚本还要不要用就看一眼再定'),
      ],
      contents,
    }
  }

  // 6) 纯打包运行库 / 构建产物（无文档、无代码）
  const looksBuildOrRuntime = category === 'build' || runtimeRatio >= 0.5
  if (looksBuildOrRuntime) {
    const oldEnough = days >= WORKSPACE_DELETE_MIN_AGE_DAYS
    const copyOldEnough = days >= WORKSPACE_VERIFIED_COPY_MIN_AGE_DAYS
    // 原版压缩包明确还在（交付或公司内网小程序）的纯运行库副本：7 天没动就可以放心建议删
    if (pkgHits.length > 0 && copyOldEnough) {
      return {
        recommendation: 'delete',
        verdict: '软件解包副本，原版压缩包还在别处，可删',
        reasons: [
          `目录里基本是打包运行库（${extText}），没有源码和正式文档`,
          `原版压缩包还在：「${pkgHits[0].label}」`,
          `${recentNote}；万一要用，重新解压原版压缩包就能完整恢复`,
        ],
        contents,
      }
    }
    if (delHits.length > 0 && oldEnough) {
      const names = delHits.map((x) => x.name).slice(0, 2).join('、')
      const matchedAllHints = hints.every((h) => delHits.some((d) => hintMatchesEntry(h, d.name)))
      return {
        recommendation: matchedAllHints ? 'delete' : 'review',
        verdict: matchedAllHints ? '打包构建产物，「交付」里已有对应成品' : '部分打包产物对上了「交付」，其余需看一眼',
        reasons: [
          `主要装的是运行库和中间文件（${extText}），没有源码和正式文档`,
          `在「交付」目录找到了对应成品：${names}`,
          recentNote + (matchedAllHints
            ? '；以后要用重新打包就能生成'
            : '；还有些子目录没自动对上「交付」里的成品名，展开确认一下再删'),
        ],
        contents,
      }
    }
    return {
      recommendation: 'review',
      verdict: runtimeRatio >= 0.7 ? '像纯运行库/解包文件，但没找到原版备份' : '像构建中间产物，先确认一下再删',
      reasons: [
        `主要是运行库和中间文件（${extText}），没发现源码和正式文档`,
        oldEnough
          ? '在「交付」和来源目录里没按名字找到它的原版压缩包（可能改过名，或还没交付）'
          : recentNote,
        `已经 ${days} 天没动；展开「里面有啥」确认别处能找回或不再需要，再手动标「可删除」`,
      ],
      contents,
    }
  }

  // 7) 其余临时目录：新旧混杂时不给一刀切删除
  if (category === 'temp') {
    const pureEnough = (profile.topFoldersRaw || []).length === 0 || profile.pureJunkCount / files >= 0.85
    if (days >= WORKSPACE_DELETE_MIN_AGE_DAYS && pureEnough && profile.archiveCount === 0) {
      return {
        recommendation: 'delete',
        verdict: '纯临时文件目录，好久没动，可删',
        reasons: [`里面主要是临时散件（${extText}），没有文档和代码`, recentNote, '确认最近不跑相关测试/脚本就可以送回收站'],
        contents,
      }
    }
    if ((profile.topFoldersRaw || []).length <= 2 && files < 60) {
      return {
        recommendation: 'review',
        verdict: '不大的小目录，里面是一小堆零散文件',
        reasons: [
          `一共 ${files} 个文件（${extText || '类型较杂'}）`,
          recentNote,
          '没有直接命中垃圾特征，展开「里面有啥」看文件名眼熟不眼熟再决定',
        ],
        contents,
      }
    }
    return {
      recommendation: 'review',
      verdict: days <= WORKSPACE_RECENT_DAYS
        ? '最近还在用的临时工作目录，别整个删'
        : (days >= WORKSPACE_DELETE_MIN_AGE_DAYS ? '好一阵子没动的临时工作目录，展开看看再定' : '分成好几个子目录的临时工作目录'),
      reasons: [
        `共 ${files} 个文件（${extText || '类型较杂'}）`,
        (profile.topFoldersRaw || []).length > 0
          ? `顶层分了 ${profile.topFoldersRaw.length} 个子文件夹（见下方「里面有啥」），${recentNote}`
          : recentNote,
        '这种目录经常一部分早没用了、一部分还在用，建议展开「里面有啥」看子目录，别整个一把删',
      ],
      contents,
    }
  }

  return {
    recommendation: RECOMMENDATION[category] || 'review',
    verdict: '拿不准是什么，给你列了里面有啥',
    reasons: [`主要是 ${extText || '零散文件'}`, recentNote, '软件没把握时不瞎猜，点开「里面有啥」看一眼再定'],
    contents,
  }
}

function judgeFile(item, refIndex, nowMs, category) {
  const days = daysSinceMs(item.modifiedMs ?? Date.parse(item.mtime), nowMs)
  const oldEnough = days >= WORKSPACE_DELETE_MIN_AGE_DAYS
  const ageText = agePhrase(days, '刚动过')
  const ext = extname(item.name).toLowerCase()
  const sameInDelivered = (refIndex.delivered || []).find((r) => r.name.toLowerCase() === item.name.toLowerCase())
  const stemDelivered = (refIndex.delivered || []).find((r) => {
    const s = stemOf(item.name)
    return s.length >= 4 && stemOf(r.name) === s
  })
  const singleContents = { extCount: 1, officeCount: 0, codeCount: CODE_EXT.has(ext) || SCRIPT_EXT.has(ext) ? 1 : 0, runtimePct: 0, topExts: ext ? [{ ext, count: 1 }] : [], topFolders: [], samples: [] }

  if (category === 'log' || DEBRIS_EXT.has(ext) || /^~\$/.test(item.name)) {
    return {
      recommendation: oldEnough ? 'delete' : 'review',
      verdict: category === 'log' ? '日志/临时文件，不是资料' : '临时残留文件',
      reasons: [`单个文件（${fmtBytesShort(item.size)}），${ageText}`, oldEnough ? '超过 14 天没动的临时/日志文件，可以送回收站' : '刚生成不久，先留几天看看'],
      contents: singleContents,
    }
  }
  if (category === 'backup') {
    if (sameInDelivered && oldEnough) {
      return {
        recommendation: 'delete',
        verdict: '备份文件，「交付」里已有同名文件',
        reasons: [`「交付」目录里有同名文件「${sameInDelivered.name}」`, ageText, '确认两边内容一致后就可以删'],
        contents: singleContents,
      }
    }
    return {
      recommendation: 'keep',
      verdict: '备份文件，默认建议留着',
      reasons: [`带备份字样的文件（${fmtBytesShort(item.size)}），${ageText}`, '删备份前最好确认正主文件还在、还能打开'],
      contents: singleContents,
    }
  }
  if (IMAGE_EXT.has(ext)) {
    return {
      recommendation: 'review',
      verdict: '预览/截图类图片，看一眼有没有被引用',
      reasons: [
        `图片文件（${fmtBytesShort(item.size)}），${ageText}`,
        '看着像预览图，但软件不确定网页或文档有没有用到它，稳妥起见标「看一眼再定」',
      ],
      contents: singleContents,
    }
  }
  if (ARCHIVE_NAME_RE.test(item.name) && stemDelivered && oldEnough) {
    return {
      recommendation: 'delete',
      verdict: '压缩包在「交付」里已有同款',
      reasons: [`跟「交付/${stemDelivered.name}」主干名一致`, ageText, '确认两份是同一个包再送回收站'],
      contents: singleContents,
    }
  }
  const rec = RECOMMENDATION[category] || 'review'
  return {
    recommendation: rec === 'delete' && !oldEnough ? 'review' : rec,
    verdict: rec === 'keep' ? '备份类文件，建议先留着' : (rec === 'delete' && oldEnough ? '单个临时文件，可考虑删除' : '单个文件，看一眼用途再定'),
    reasons: [`文件大小 ${fmtBytesShort(item.size)}，${ageText}`, '拿不准就点右侧文件夹图标打开所在位置看一眼'],
    contents: singleContents,
  }
}

function decisionsPath(dshHome) {
  const home = dshHome ? resolve(dshHome) : resolve(process.env.DSH_HOME || join(homedir(), '.dsh'))
  // 目录名保留旧包名 dsh-orphan-cleaner：改名后仍沿用同一份标记记录，不丢用户数据。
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
    const envTable = raw?.tables?.environments || {}
    const orderedIds = Array.isArray(raw?.global?.workspaceIds) ? raw.global.workspaceIds : null
    let entries
    if (Array.isArray(table)) {
      entries = table.map((entry) => ({ entry }))
    } else if (table && typeof table === 'object') {
      const keys = []
      const used = new Set()
      for (const k of orderedIds || []) {
        if (k in table && !used.has(k)) { used.add(k); keys.push(k) }
      }
      for (const k of Object.keys(table)) {
        if (!used.has(k)) { used.add(k); keys.push(k) }
      }
      entries = keys.map((k) => ({ entry: table[k] }))
    } else {
      entries = []
    }

    const findEnv = (envId) => {
      if (typeof envId !== 'string' || !envId) return null
      if (Array.isArray(envTable)) {
        return envTable.find((e) => e && e.id === envId) || null
      }
      return envTable[envId] || null
    }
    const pathKey = (p) => (process.platform === 'win32' ? p.toLowerCase() : p)

    for (const { entry } of entries) {
      if (!entry || typeof entry !== 'object') continue
      const candidates = []
      // DSH 0.3.x（version 2）：目录直接记在 entry.path
      if (typeof entry.path === 'string' && entry.path.trim()) candidates.push(entry.path)
      // DSH 0.4.x（version 3）：目录记在默认环境 environments[defaultEnvironmentId].resources 里（可能多个）
      const envRec = findEnv(entry.defaultEnvironmentId)
      const resList = Array.isArray(envRec) ? envRec : (Array.isArray(envRec?.resources) ? envRec.resources : [])
      for (const r of resList) {
        if (r && typeof r.path === 'string' && r.path.trim() && (r.kind === undefined || r.kind === 'dir')) {
          candidates.push(r.path)
        }
      }

      const localSeen = new Set()
      const resolvedList = []
      for (const c of candidates) {
        const resolved = resolve(c)
        const k = pathKey(resolved)
        if (localSeen.has(k)) continue
        localSeen.add(k)
        resolvedList.push(resolved)
      }
      const title = String(entry.title || '').trim()
      const freshResolved = resolvedList.filter((r) => !seen.has(pathKey(r)))
      for (const resolved of freshResolved) {
        seen.add(pathKey(resolved))
        const dirName = basename(resolved) || resolved
        const name = freshResolved.length > 1
          ? `${title || '工作区'}（${dirName}）`
          : (title || dirName)
        roots.push({ path: resolved, name })
      }
    }
  } catch {
    // 没有登记表就返回空清单，不猜工作区。
  }
  return roots
}

function defaultDshHome(options) {
  return resolve(options.dshHome || process.env.DSH_HOME || join(homedir(), '.dsh'))
}

function makeCandidate({ rootInfo, root, full, relPath, type, stats, cls, mtimeMs, limitHit = false, unreadable = 0, profile = null, refIndex = null, nowMs = Date.now() }) {
  const id = sha256(`${root.toLowerCase()}\\0${toPosix(relPath)}`)
  const fileCount = type === 'file' ? 1 : (stats.fileCount || 0)
  const size = type === 'file' ? stats.size : (stats.bytes || 0)
  const modified = type === 'file' ? stats.mtimeMs : (stats.newestMtimeMs || stats.mtimeMs)
  const fingerprint = type === 'file'
    ? `file:${size}:${Math.round(stats.mtimeMs)}`
    : `dir:${size}:${fileCount}:${Math.round(stats.newestMtimeMs || stats.mtimeMs)}`
  const base = {
    name: basename(full),
    size,
    mtime: new Date(modified).toISOString(),
    modifiedMs: modified,
  }
  const judged = type === 'dir' && profile
    ? judgeDirectory(base, profile, refIndex || { delivered: [], siblingPackages: [], siblingSources: [] }, nowMs, cls.category)
    : type === 'file' && refIndex
      ? judgeFile(base, refIndex, nowMs, cls.category)
      : { recommendation: RECOMMENDATION[cls.category] || 'review', verdict: '', reasons: [cls.reason], contents: null }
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
    recommendation: judged.recommendation,
    verdict: judged.verdict,
    reasons: judged.reasons,
    contents: judged.contents,
    partial: limitHit || unreadable > 0,
    ...(limitHit ? { note: '目录太大，统计没有走完' } : unreadable > 0 ? { note: `有 ${unreadable} 处没权限读取` } : {}),
  }
}

/** 在非候选目录里浅扫散落的临时文件（最多往下两层）。 */
async function collectLooseFiles(rootInfo, root, rootEntries, foundIds, candidates, refIndex, nowMs) {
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
          refIndex, nowMs,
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
  const nowMs = typeof options.now === 'number' ? options.now : Date.now()
  const refIndexByRoot = new Map()
  const getRefIndex = (rootPath) => {
    const key = rootPath.toLowerCase()
    if (!refIndexByRoot.has(key)) refIndexByRoot.set(key, buildReferenceIndex(rootPath, options))
    return refIndexByRoot.get(key)
  }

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
    const refIndex = await getRefIndex(rootInfo.path)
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
        const stats = await profileDir(full, st, rootInfo.path)
        const candidate = makeCandidate({
          rootInfo: rootInfo, root: rootInfo.path, full,
          relPath: relative(rootInfo.path, full), type: 'dir', stats, cls,
          limitHit: stats.limitHit, unreadable: stats.unreadable,
          profile: stats, refIndex, nowMs,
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
          refIndex, nowMs,
        })
        if (foundIds.has(candidate.id)) continue
        foundIds.add(candidate.id)
        candidates.push(candidate)
      }
    }
    if (candidates.length < WORKSPACE_CANDIDATE_LIMIT) {
      await collectLooseFiles(rootInfo, rootInfo.path, rootEntries, foundIds, candidates, refIndex, nowMs)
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
    recDelete: 0, recDeleteBytes: 0, recReview: 0, recReviewBytes: 0, recKeep: 0, recKeepBytes: 0,
  }
  const items = collected.candidates.map((candidate) => {
    const saved = decisions.decisions?.[candidate.id]
    const matched = saved && saved.fingerprint === candidate.fingerprint && (saved.decision === 'keep' || saved.decision === 'delete')
    const decision = matched ? saved.decision : null
    counts.total += 1
    counts.totalBytes += candidate.size
    if (candidate.recommendation === 'delete') {
      counts.recDelete += 1
      counts.recDeleteBytes += candidate.size
    } else if (candidate.recommendation === 'keep') {
      counts.recKeep += 1
      counts.recKeepBytes += candidate.size
    } else {
      counts.recReview += 1
      counts.recReviewBytes += candidate.size
    }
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
