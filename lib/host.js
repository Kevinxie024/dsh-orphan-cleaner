/**
 * 附件清道夫 · Host 端
 *
 * 在 DSH 本机 HTTP 服务上挂一组只读/搬运接口，页面用同源 fetch 调。
 * 不注册 Typert Remote，避免跟 DSH 版本生成器绑定。
 */
import { execFile } from 'node:child_process'
import { promises as fs, createReadStream } from 'node:fs'
import {
  purge,
  quarantine,
  resolveAttachmentFile,
  resolveDshHome,
  resolvePaths,
  restore,
  scan,
} from './engine.js'

export const inject = ['webServer']

const PREFIX = '/dsh-orphan-cleaner'
const STATE_TTL_MS = 15_000
const BODY_LIMIT = 512 * 1024

const MIME_FALLBACK = 'application/octet-stream'

function sendJson(res, status, value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8')
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function fail(res, status, message, extra = {}) {
  sendJson(res, status, { ok: false, error: message, ...extra })
}

/**
 * 打开隔离夹。DSH 以管理员身份运行的时候，直接 spawn explorer.exe 往往不会
 * 弹窗（explorer 拒绝在提权上下文里开新窗口），所以先走 DSH 原生命令，
 * 再退到 Electron shell，最后才用 explorer.exe。
 */
async function openFolder(dir) {
  try {
    const native = await import('@deepseek-ai/dsh-native-command')
    if (typeof native.revealNativePath === 'function') {
      await native.revealNativePath(dir)
      return { ok: true, via: 'native-command' }
    }
  } catch {
    // 原生命令不存在或被裁剪，继续走后备方案
  }

  try {
    const electron = await import('electron')
    const shell = electron?.shell ?? electron?.default?.shell
    if (shell?.openPath) {
      const message = await shell.openPath(dir)
      if (!message) return { ok: true, via: 'electron-shell' }
    }
  } catch {
    // 非 Electron 宿主，继续走后备方案
  }

  try {
    await new Promise((resolve, reject) => {
      // 关键：windowsHide 必须为 false。设成 true 时 Explorer 的窗口会被
      // 以 SW_HIDE 创建——看起来就是“点了没反应”，其实进程已经起来了。
      execFile('explorer.exe', [dir], { windowsHide: false, timeout: 4000 }, (error) => {
        // Explorer 把请求交给已有桌面进程后会以退出码 1 结束，这是成功。
        if (!error || error.code === 1) resolve()
        else reject(error)
      })
    })
    return { ok: true, via: 'explorer' }
  } catch (error) {
    return { ok: false, via: 'none', error: error.message }
  }
}

async function readJsonBody(req, limit = BODY_LIMIT) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('body-too-large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('bad-json')
  }
}

function parseRequestUrl(req) {
  try {
    return new URL(req.url || '/', 'http://127.0.0.1')
  } catch {
    return new URL('http://127.0.0.1/')
  }
}

function cleanState(state) {
  // 页面只读需要的字段；对象绝对路径不发给浏览器。
  const strip = (item) => {
    const { path, file, originalPath, entityPath, ...rest } = item
    return rest
  }
  return {
    ...state,
    orphans: state.orphans.map(strip),
    quarantine: { ...state.quarantine, items: state.quarantine.items.map(strip) },
  }
}

export function apply(ctx) {
  let cache = { at: 0, data: null, promise: null }

  const invalidate = () => {
    cache.at = 0
    cache.data = null
  }

  const getState = async (force = false) => {
    if (!force && cache.data && Date.now() - cache.at < STATE_TTL_MS) return cache.data
    if (!force && cache.promise) return cache.promise
    const promise = scan()
      .then((data) => {
        cache = { at: Date.now(), data, promise: null }
        return data
      })
      .catch((error) => {
        cache.promise = null
        throw error
      })
    cache.promise = promise
    return promise
  }

  const handler = async (req, res) => {
    const url = parseRequestUrl(req)
    const path = url.pathname
    if (!path.startsWith(PREFIX)) {
      fail(res, 404, 'not-found')
      return
    }
    const sub = path.slice(PREFIX.length).replace(/\/+$/, '') || '/'
    const method = (req.method || 'GET').toUpperCase()

    try {
      if (sub === '/api/state' && method === 'GET') {
        const state = await getState(false)
        sendJson(res, 200, { ok: true, state: cleanState(state) })
        return
      }

      if (sub === '/api/scan' && method === 'POST') {
        const state = await getState(true)
        sendJson(res, 200, { ok: true, state: cleanState(state) })
        return
      }

      if (sub === '/api/quarantine' && method === 'POST') {
        const body = await readJsonBody(req)
        // 0.3.0 起按 {hash, kind} 定位附件；旧调用方只传 hashes 时仍兼容。
        const targets = Array.isArray(body.items) && body.items.length > 0 ? body.items : (body.hashes || [])
        const result = await quarantine(targets, { dshHome: resolveDshHome() })
        invalidate()
        const state = await getState(true)
        sendJson(res, 200, { ok: true, result, state: cleanState(state) })
        return
      }

      if (sub === '/api/restore' && method === 'POST') {
        const body = await readJsonBody(req)
        const result = await restore(body.items || [], { dshHome: resolveDshHome() })
        invalidate()
        const state = await getState(true)
        sendJson(res, 200, { ok: true, result, state: cleanState(state) })
        return
      }

      if (sub === '/api/purge' && method === 'POST') {
        const body = await readJsonBody(req)
        const result = await purge(body.items || [], { dshHome: resolveDshHome(), all: body.all === true })
        invalidate()
        const state = await getState(true)
        sendJson(res, 200, { ok: true, result, state: cleanState(state) })
        return
      }

      if (sub === '/api/reveal' && method === 'POST') {
        const paths = resolvePaths(resolveDshHome())
        await fs.mkdir(paths.quarantine, { recursive: true })
        if (process.platform !== 'win32') {
          fail(res, 501, 'unsupported-platform')
          return
        }
        const opened = await openFolder(paths.quarantine)
        sendJson(res, 200, { ...opened, path: paths.quarantine })
        return
      }

      if (sub === '/api/thumb' && method === 'GET') {
        const hash = url.searchParams.get('hash') || ''
        const scope = url.searchParams.get('scope') === 'quarantine' ? 'quarantine' : 'store'
        const batch = url.searchParams.get('batch') || undefined
        const kind = url.searchParams.get('kind') || undefined
        const found = await resolveAttachmentFile(hash, { scope, batch, kind, dshHome: resolveDshHome() })
        if (!found) {
          fail(res, 404, 'not-found')
          return
        }
        res.writeHead(200, {
          'content-type': found.mime || MIME_FALLBACK,
          'content-length': String(found.size),
          'cache-control': 'private, max-age=600',
        })
        createReadStream(found.file).on('error', () => res.destroy()).pipe(res)
        return
      }

      fail(res, 404, 'not-found')
    } catch (error) {
      const message = error?.message || 'internal-error'
      const status = message === 'bad-json' || message === 'body-too-large' ? 400 : 500
      console.warn('[orphan-cleaner] 请求失败', method, sub, message)
      fail(res, status, message)
    }
  }

  ctx.effect(
    () => ctx.webServer.register({ kind: 'prefix', path: PREFIX, handler }),
    'orphan-cleaner: HTTP routes',
  )
  console.log('[orphan-cleaner] 已挂载', PREFIX)
}

// 方便本地测试：不经 DSH 直接起一个最小服务时可以复用 handler 逻辑。
export const _internal = { sendJson, readJsonBody, cleanState }
