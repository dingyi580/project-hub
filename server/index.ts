import { type IncomingMessage, type ServerResponse, createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { loadConfig } from './config'
import { type Project, type RepoRef, openStore, parseRepoRef, repoFullName, serializeRepo } from './store'
import { Auth } from './auth'
import { commitText, createSyncer } from './git-sync'
import { createGiteeProvider } from './providers/gitee'
import { createGithubProvider } from './providers/github'
import type { GitProvider } from './providers/types'

/**
 * project-hub 独立服务：
 *  GET  / + /main.js + /favicon.svg        静态面板（登录页由前端渲染）
 *  POST /api/auth/login|logout|password    账号密码会话（其余 /api 均需登录）
 *  GET  /api/health                        探活（公开）
 *  ……业务 API 见下方路由表。
 */

const API_PREFIX = '/api'
const BODY_LIMIT = 1024 * 1024
const COOKIE_NAME = 'ph_session'

const cfg = loadConfig()
const store = openStore(cfg.dataDir)
const auth = new Auth(cfg.dataDir, cfg.authUser, cfg.authPassword, cfg.sessionTtlHours * 3600 * 1000)

const providers: Partial<Record<string, GitProvider>> = {
  gitee: createGiteeProvider(cfg.giteeToken, cfg.giteeApi),
  github: createGithubProvider(cfg.githubToken, cfg.githubApi),
}
const syncer = createSyncer(cfg, providers)

// ═══ 小帮手 ═══

function send(res: ServerResponse, code: number, body: unknown, extraHeaders: Record<string, string> = {}): void {
  const payload = JSON.stringify(body)
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders,
  })
  res.end(payload)
}

const ok = (res: ServerResponse, body: Record<string, unknown> = {}, extra?: Record<string, string>): void =>
  send(res, 200, { ok: true, ...body }, extra)
const fail = (res: ServerResponse, code: number, message: unknown): void =>
  send(res, code, { ok: false, error: String(message instanceof Error ? message.message : message) })

function readBody(req: IncomingMessage): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > BODY_LIMIT) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        resolve({})
      }
    })
    req.on('error', (e) => reject(e))
  })
}

function readCookie(req: IncomingMessage, name: string): string | undefined {
  const raw = req.headers.cookie
  if (!raw) return undefined
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim()
  }
  return undefined
}

function clientKey(req: IncomingMessage): string {
  if (cfg.trustProxy) {
    const real = req.headers['x-real-ip']
    if (typeof real === 'string' && real.trim()) return real.trim()
  }
  return req.socket.remoteAddress || 'unknown'
}

function sessionCookie(token: string, maxAge: number): string {
  const parts = [`${COOKIE_NAME}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`]
  if (cfg.cookieSecure) parts.push('Secure')
  return parts.join('; ')
}

const clearCookie = `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`

// ═══ 静态文件 ═══

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

function serveStatic(req: IncomingMessage, res: ServerResponse): boolean {
  if (req.method !== 'GET') return false
  const path = (req.url ?? '/').split('?')[0]
  let file: string | null = null
  if (path === '/' || path === '/index.html') file = 'index.html'
  else if (path === '/main.js') file = 'main.js'
  else if (path === '/favicon.svg') file = 'favicon.svg'
  else if (path === '/health' || path === '/api/health') {
    // /api/health 在路由层处理，这里只兜 /health 别名
  }
  if (!file) return false
  const full = join(cfg.webDir, file)
  if (!existsSync(full)) return false
  const ext = file.slice(file.lastIndexOf('.'))
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'same-origin',
  })
  res.end(readFileSync(full))
  return true
}

// ═══ 同步编排 ═══

interface ProjectSyncReport {
  id: string
  name: string
  added: number
  outcomes: Array<{ provider: string; fullName: string; scanned: number; added: number; ok: boolean; error?: string }>
}

async function syncProject(p: Project, opts: { full?: boolean } = {}): Promise<ProjectSyncReport> {
  const known = store.knownHashes(p.id)
  const { commits, outcomes } = await syncer.collect(p, known, opts)
  for (const c of commits) {
    try {
      store.addLog(p.id, commitText(c), 'git-commit', c)
    } catch { /* 项目可能刚被删 */ }
  }
  if (p.repos.length > 0) {
    store.update(p.id, { lastGitSyncAt: new Date().toISOString() })
  }
  return { id: p.id, name: p.name, added: commits.length, outcomes }
}

/**
 * 自动立项：把 Gitee 账号下尚未绑定到任何项目的非 fork 仓库导入为项目。
 * 用户主动解绑/销毁过的仓库在 meta.importSkip 里，不再复活。
 */
async function importMissingGitee(): Promise<string[]> {
  const provider = providers.gitee
  if (!cfg.autoImportGitee || !provider?.configured || !provider.listOwnedRepos) return []
  let owned
  try {
    owned = await provider.listOwnedRepos()
  } catch (e) {
    console.warn('[import] Gitee 仓库枚举失败:', e instanceof Error ? e.message : e)
    return []
  }
  const bound = new Set(store.all().flatMap((p) => p.repos.map(serializeRepo)))
  const skip = new Set(store.meta().importSkip ?? [])
  const created: string[] = []
  for (const r of owned) {
    if (r.isFork) continue
    const key = `gitee:${r.owner}/${r.repo}`
    if (bound.has(key) || skip.has(key)) continue
    const p = store.create({
      name: r.name || r.repo,
      description: r.description || '',
      status: 'active',
      repos: [key],
    })
    created.push(`${p.id} ${p.name} (${r.owner}/${r.repo})`)
  }
  if (created.length > 0) console.log('[import] 自 Gitee 自动立项 ' + created.length + ' 个: ' + created.join('、'))
  return created
}

async function syncAllProjects(opts: { full?: boolean } = {}): Promise<{ projects: ProjectSyncReport[]; added: number; imported: string[] }> {
  const imported = await importMissingGitee() // 新立项的仓库在同轮同步里就会拉提交
  const reports: ProjectSyncReport[] = []
  for (const p of store.all()) {
    if (p.repos.length === 0) continue
    try {
      reports.push(await syncProject(p, opts))
    } catch (e) {
      reports.push({ id: p.id, name: p.name, added: 0, outcomes: [{ provider: '-', fullName: '-', scanned: 0, added: 0, ok: false, error: String(e instanceof Error ? e.message : e) }] })
    }
  }
  store.touchMeta({ lastSyncAt: new Date().toISOString() })
  const added = reports.reduce((n, r) => n + r.added, 0)
  return { projects: reports, added, imported }
}

let timer: ReturnType<typeof setInterval> | null = null
function scheduleSync(): void {
  const anyProvider = Object.values(providers).some(Boolean)
  if (!anyProvider || cfg.syncIntervalMin <= 0) return
  const run = async (reason: string): Promise<void> => {
    if (syncer.isRunning()) return
    if (store.all().every((p) => p.repos.length === 0)) return
    syncer.setRunning(true)
    try {
      const { added } = await syncAllProjects()
      console.log(`[sync] 定时同步完成（${reason}）：新增 ${added} 条提交`)
    } catch (e) {
      console.warn('[sync] 定时同步失败:', e instanceof Error ? e.message : e)
    } finally {
      syncer.setRunning(false)
    }
  }
  setTimeout(() => void run('启动首轮'), 30_000).unref?.()
  timer = setInterval(() => void run('定时'), cfg.syncIntervalMin * 60 * 1000)
  timer.unref?.()
}

// ═══ 路由 ═══

async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const path = url.pathname.slice(API_PREFIX.length)
  const method = req.method ?? 'GET'

  // ── 公开路由 ──
  if (method === 'GET' && path === '/health') {
    return ok(res, {
      uptime: Math.floor(process.uptime()),
      providers: {
        gitee: providers.gitee?.configured ?? false,
        github: providers.github?.configured ?? false,
      },
    })
  }

  if (method === 'POST' && path === '/auth/login') {
    const key = clientKey(req)
    const locked = auth.lockRemaining(key)
    if (locked > 0) {
      return send(res, 429, { ok: false, error: `尝试过于频繁，请 ${Math.ceil(locked / 60000)} 分钟后再试` }, {
        'retry-after': String(Math.ceil(locked / 1000)),
      })
    }
    const body = await readBody(req)
    const user = String(body.username ?? '')
    const pass = String(body.password ?? '')
    const good = auth.verify(user, pass)
    auth.recordLoginResult(key, good)
    if (!good) return fail(res, 401, '用户名或密码不正确')
    const { token, maxAge } = auth.createSession()
    return ok(res, { username: user }, { 'set-cookie': sessionCookie(token, maxAge) })
  }

  // ── 以下全部需要会话 ──
  if (!auth.checkSession(readCookie(req, COOKIE_NAME))) {
    return send(res, 401, { ok: false, error: '未登录或会话已过期' })
  }

  if (method === 'POST' && path === '/auth/logout') {
    auth.dropSession(readCookie(req, COOKIE_NAME))
    return ok(res, {}, { 'set-cookie': clearCookie })
  }

  if (method === 'GET' && path === '/auth/me') {
    return ok(res, { username: auth.username })
  }

  if (method === 'POST' && path === '/auth/password') {
    const body = await readBody(req)
    auth.changePassword(String(body.oldPassword ?? ''), String(body.newPassword ?? ''))
    return ok(res)
  }

  if (method === 'GET' && path === '/state') {
    return ok(res, { projects: store.all(), meta: store.meta() })
  }

  if (method === 'GET' && path === '/providers') {
    return ok(res, {
      providers: {
        gitee: { label: 'Gitee', configured: Boolean(providers.gitee?.configured) },
        github: { label: 'GitHub', configured: Boolean(providers.github?.configured) },
      },
    })
  }

  if (method === 'POST' && path === '/project') {
    const body = await readBody(req)
    return ok(res, { project: store.create(body) })
  }

  if (method === 'POST' && path === '/project/update') {
    const body = await readBody(req)
    return ok(res, { project: store.update(String(body.id ?? ''), body) })
  }

  if (method === 'POST' && path === '/project/delete') {
    const body = await readBody(req)
    store.delete(String(body.id ?? ''))
    return ok(res)
  }

  if (method === 'POST' && path === '/project/log') {
    const body = await readBody(req)
    return ok(res, { entry: store.addLog(String(body.id ?? ''), String(body.text ?? '')) })
  }

  if (method === 'GET' && path === '/project/repos') {
    const id = String(url.searchParams.get('id') ?? '')
    const p = store.find(id)
    const summaries = await Promise.all(p.repos.map((r) => providers[r.provider]?.getRepoSummary(r)))
    return ok(res, {
      repos: summaries.filter(Boolean),
      lastGitSyncAt: p.lastGitSyncAt ?? null,
    })
  }

  if (method === 'POST' && path === '/project/sync') {
    const body = await readBody(req)
    const p = store.find(String(body.id ?? ''))
    const report = await syncProject(p, { full: Boolean(body.full) })
    return ok(res, { added: report.added, repos: report.outcomes.filter((o) => o.ok).length, outcomes: report.outcomes })
  }

  if (method === 'POST' && path === '/sync') {
    const body = await readBody(req)
    if (syncer.isRunning()) return fail(res, 409, '已有同步在进行中')
    syncer.setRunning(true)
    try {
      const { projects, added, imported } = await syncAllProjects({ full: Boolean(body.full) })
      return ok(res, { added, imported, projects })
    } finally {
      syncer.setRunning(false)
    }
  }

  if (method === 'GET' && path === '/validate-repo') {
    const raw = String(url.searchParams.get('ref') ?? '')
    const ref = parseRepoRef(raw)
    if (!ref) return fail(res, 400, `无法识别的仓库标识: ${raw}`)
    const provider = providers[ref.provider]
    if (!provider) return fail(res, 400, `${ref.provider} 来源未启用`)
    const summary = await provider.getRepoSummary(ref)
    return ok(res, { summary })
  }

  return send(res, 404, { ok: false, error: 'not found' })
}

// ═══ 装配 ═══

const server = createServer((req, res) => {
  void (async () => {
    try {
      if (serveStatic(req, res)) return
      if ((req.url ?? '').startsWith(API_PREFIX)) {
        await handleApi(req, res)
        return
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('not found')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (!res.headersSent) fail(res, 400, msg)
      else res.end()
    }
  })()
})

server.listen(cfg.port, '0.0.0.0', () => {
  console.log(`[project-hub] 已启动: http://0.0.0.0:${cfg.port}`)
  console.log(`[project-hub] 数据目录: ${cfg.dataDir}`)
  console.log(`[project-hub] Gitee 令牌: ${providers.gitee?.configured ? '已配置' : '未配置（公开仓库可用，限速）'}`)
  console.log(`[project-hub] GitHub 令牌: ${providers.github?.configured ? '已配置' : '未配置（公开仓库可用，限速）'}`)
  if (cfg.syncIntervalMin > 0) console.log(`[project-hub] 定时同步: 每 ${cfg.syncIntervalMin} 分钟`)
  scheduleSync()
})

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    if (timer) clearInterval(timer)
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000).unref()
  })
}
