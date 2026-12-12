import { type IncomingMessage, type ServerResponse, createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { loadConfig } from './config'
import { type Project, type RepoRef, openStore, parseRepoRef, repoFullName, serializeRepo } from './store'
import { Auth } from './auth'
import { commitText, createSyncer } from './git-sync'
import { createGiteeProvider } from './providers/gitee'
import { createGithubProvider } from './providers/github'
import type { GitProvider } from './providers/types'
import { USAGE_API, createUsageHub } from './usage'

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

// 未配置令牌的源一律不注册——绝不发匿名请求
const providers: Partial<Record<string, GitProvider>> = {
  gitee: cfg.giteeToken ? createGiteeProvider(cfg.giteeToken, cfg.giteeApi) : undefined,
  github: cfg.githubToken ? createGithubProvider(cfg.githubToken, cfg.githubApi) : undefined,
}
const syncer = createSyncer(cfg, providers)

// 用量统计中枢（对齐 dsh usage-analytics）。各机凭「账号密码 + 设备码」登录换设备会话，
// 之后只带 Authorization: Bearer，密码不落地在客户端。
const usageHub = createUsageHub(cfg.dataDir)
/** 设备筛选里的特殊档：服务端从远端拉的、还没归到任何机器上的项目。 */
const UNMACHINED = '__unmachined__'
const ALL_PROJECTS = '__all__'
const DEVICE_SESSION_TTL = 365 * 24 * 60 * 60 * 1000
/** 设备会话在 /api 下只允许这几条——推自己的项目、读列表与状态（含 PR）。 */
const DEVICE_API_ROUTES = new Set(['POST /project/device-sync', 'GET /state', 'GET /health', 'GET /pulls', 'GET /project/repos'])

function bearerToken(req: IncomingMessage): string | undefined {
  const raw = String(req.headers.authorization ?? '')
  return raw.toLowerCase().startsWith('bearer ') ? raw.slice(7).trim() || undefined : undefined
}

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

// ═══ 多 UI 支持 ═══
// web/ 是默认 UI（挂在 /）；web-variants/<id>/ 下每格是一款 UI（挂在 /ui/<id>/）。
// 页面在伺服时做两件事：把绝对资源引用改写到自己前缀下、注入浮空气泡切换器。
// 不改任何 UI 的源文件。

interface UiVariant {
  id: string
  dir: string
  label: string
}

function extractTitle(html: string): string {
  const t = (html.match(/<title>([^<]+)<\/title>/i)?.[1] ?? '').trim()
  return t.split('·')[0].trim() || '未命名'
}

function listVariants(rootDir: string): UiVariant[] {
  try {
    return readdirSync(rootDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && /^[a-z0-9][a-z0-9-]*$/i.test(e.name))
      .filter((e) => existsSync(join(rootDir, e.name, 'index.html')))
      .map((e) => {
        const html = readFileSync(join(rootDir, e.name, 'index.html'), 'utf8')
        return { id: e.name.replace(/^ui-/, ''), dir: e.name, label: extractTitle(html) }
      })
  } catch {
    return []
  }
}

const uiVariants = listVariants(cfg.webVariantsDir)
const defaultUiLabel = existsSync(join(cfg.webDir, 'index.html'))
  ? extractTitle(readFileSync(join(cfg.webDir, 'index.html'), 'utf8'))
  : '默认'

/** 浮空气泡切换器（注入到每个 UI 页面底部；样式带 phvs- 前缀，避免与宿主 UI 冲突）。 */
function switcherWidget(): string {
  return `<style id="phvs-style">
.phvs-bubble{position:fixed;right:18px;bottom:18px;width:44px;height:44px;border-radius:50%;
  background:rgba(22,28,48,0.42);border:1px solid rgba(255,255,255,0.35);backdrop-filter:blur(8px);
  -webkit-backdrop-filter:blur(8px);color:#fff;font-size:19px;display:flex;align-items:center;justify-content:center;
  cursor:pointer;z-index:2147483000;opacity:.42;transition:opacity .25s,transform .25s;user-select:none;
  box-shadow:0 4px 18px rgba(0,0,0,0.35);font-family:system-ui,sans-serif}
.phvs-bubble:hover{opacity:1;transform:translateY(-2px)}
.phvs-badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;border-radius:9px;
  background:#e5484d;color:#fff;font-size:11px;font-weight:700;display:none;align-items:center;
  justify-content:center;padding:0 5px;box-shadow:0 2px 6px rgba(0,0,0,0.4)}
.phvs-badge.on{display:flex}
.phvs-menu{position:fixed;right:18px;bottom:72px;min-width:210px;max-width:340px;max-height:min(480px,64vh);overflow:auto;
  background:rgba(14,19,38,0.88);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
  border:1px solid rgba(255,255,255,0.22);border-radius:12px;padding:6px;z-index:2147483000;
  box-shadow:0 12px 40px rgba(0,0,0,0.5);display:none;font-family:system-ui,sans-serif}
.phvs-menu.open{display:block}
.phvs-menu .phvs-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;
  border-radius:8px;color:#dfe6f5;font-size:13px;cursor:pointer;white-space:nowrap}
.phvs-menu .phvs-item:hover{background:rgba(255,255,255,0.10)}
.phvs-menu .phvs-item.on{color:#f2d492;background:rgba(242,212,146,0.12);font-weight:600}
.phvs-menu .phvs-cap{padding:8px 12px 4px;font-size:10px;letter-spacing:.14em;color:#8d99bb}
.phvs-pr{display:block;padding:8px 12px;border-radius:8px;color:#dfe6f5;text-decoration:none}
.phvs-pr:hover{background:rgba(255,255,255,0.10)}
.phvs-pr .t{font-size:12.5px;line-height:1.45;white-space:normal}
.phvs-pr .m{font-size:10.5px;color:#8d99bb;margin-top:3px;display:flex;gap:8px;flex-wrap:wrap}
.phvs-div{height:1px;background:rgba(255,255,255,0.10);margin:6px 4px}
</style>
<script id="phvs-script">(function(){
  var b=document.createElement('div');b.className='phvs-bubble';b.title='界面切换 / 待审拉取请求';b.textContent='◈';
  var badge=document.createElement('span');badge.className='phvs-badge';b.appendChild(badge);
  var m=document.createElement('div');m.className='phvs-menu';
  var uis=[],pulls=[];
  function path(){return location.pathname.replace(/\\/$/,'')}
  function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function ago(iso){var s=(Date.now()-Date.parse(iso))/1000;if(s<3600)return Math.max(1,s/60|0)+' 分钟前';if(s<86400)return (s/3600|0)+' 小时前';return (s/86400|0)+' 天前'}
  function render(){
    var html='';
    if(pulls.length){
      html+='<div class="phvs-cap">待审拉取请求 · PULL REQUESTS ('+pulls.length+')</div>';
      pulls.slice(0,15).forEach(function(p){
        html+='<a class="phvs-pr" href="'+esc(p.url)+'" target="_blank" rel="noreferrer">'
          +'<div class="t">'+(p.draft?'[草稿] ':'')+esc(p.fullName)+' #'+p.number+' · '+esc(p.title)+'</div>'
          +'<div class="m"><span>'+esc(p.provider==='github'?'GitHub':'Gitee')+'</span><span>⑂ '+esc(p.branch)+'</span><span>@'+esc(p.author)+'</span><span>'+ago(p.updatedAt)+'</span></div></a>';
      });
      if(pulls.length>15)html+='<div class="phvs-cap">…另有 '+(pulls.length-15)+' 条</div>';
      html+='<div class="phvs-div"></div>';
    }
    html+='<div class="phvs-cap">界面 · UI SKINS</div>';
    var cur=path();
    uis.forEach(function(u){
      var on=cur===u.path.replace(/\\/$/,'');
      html+='<div class="phvs-item'+(on?' on':'')+'" data-p="'+esc(u.path)+'"><span>'+esc(u.label)+'</span><span style="opacity:.45;font-size:11px">'+(u.path==='/'?'默认':u.path)+'</span></div>';
    });
    m.innerHTML=html;
    m.querySelectorAll('.phvs-item').forEach(function(i){i.onclick=function(){location.href=i.getAttribute('data-p')}});
    badge.textContent=pulls.length>99?'99+':String(pulls.length);
    badge.classList.toggle('on',pulls.length>0);
  }
  fetch('/api/uis').then(function(r){return r.json()}).then(function(d){uis=d.uis||[];render()}).catch(function(){});
  function loadPulls(){fetch('/api/pulls').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){pulls=d.pulls||[];render()}).catch(function(){pulls=[];render()})}
  loadPulls();
  b.onclick=function(e){e.stopPropagation();m.classList.toggle('open');loadPulls()};
  document.addEventListener('click',function(){m.classList.remove('open')});
  m.onclick=function(e){e.stopPropagation()};
  // 挂在 documentElement 上：宿主 UI 若重写 body.innerHTML（登录流程常见）也冲不掉
  function boot(){document.documentElement.appendChild(b);document.documentElement.appendChild(m)}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();</script>`
}

/** 绝对引用改写到 variant 前缀下，并注入气泡。 */
function serveUiHtml(fullPath: string, prefix: string, res: ServerResponse): void {
  let html = readFileSync(fullPath, 'utf8')
  if (prefix) {
    html = html
      .replace(/(src|href)=(["'])\/main\.js\2/gi, `$1=$2${prefix}/main.js$2`)
      .replace(/(src|href)=(["'])\/favicon\.svg\2/gi, `$1=$2${prefix}/favicon.svg$2`)
  }
  // 页面标题统一以「项目管理面板」开头（这是它的身份），主题名只作后缀
  const rawTitle = html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? ''
  const theme = rawTitle.split('·')[0].trim()
  if (rawTitle) {
    html = html.replace(/<title>[^<]*<\/title>/i, `<title>项目管理面板 · ${theme}</title>`)
  }
  html = html.replace(/<\/body>/i, () => switcherWidget() + '</body>')
  if (!html.includes('phvs-bubble')) html += switcherWidget() // 没有 </body> 时兜底
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'same-origin',
  })
  res.end(html)
}

function serveFile(fullPath: string, res: ServerResponse): boolean {
  if (!existsSync(fullPath)) return false
  const ext = fullPath.slice(fullPath.lastIndexOf('.'))
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'same-origin',
  })
  res.end(readFileSync(fullPath))
  return true
}

function serveStatic(req: IncomingMessage, res: ServerResponse): boolean {
  if (req.method !== 'GET') return false
  const path = decodeURIComponent((req.url ?? '/').split('?')[0])

  // /ui/<id>[/...] —— 各款变体
  const vm = path.match(/^\/ui\/([a-z0-9-]+)(\/(?:index\.html|main\.js|favicon\.svg)?)?\/?$/i)
  if (vm) {
    const v = uiVariants.find((x) => x.id === vm[1])
    if (!v) return false
    const base = join(cfg.webVariantsDir, v.dir)
    const sub = (vm[2] || '/').replace(/^\//, '')
    if (sub === '' || sub === 'index.html') {
      serveUiHtml(join(base, 'index.html'), `/ui/${v.id}`, res)
      return true
    }
    return serveFile(join(base, sub), res)
  }

  // 默认 UI（/）
  if (path === '/' || path === '/index.html') {
    if (!existsSync(join(cfg.webDir, 'index.html'))) return false
    serveUiHtml(join(cfg.webDir, 'index.html'), '', res)
    return true
  }
  if (path === '/main.js' || path === '/favicon.svg' || path === '/gallery.html') {
    return serveFile(join(cfg.webDir, path.slice(1)), res)
  }
  return false
}

// ═══ 仓库状态缓存 ═══
// 面板 60s 自动刷新会反复拉 /project/repos；匿名 GitHub 限速 60 次/小时，
// 不缓存的话一个开着详情页的浏览器就能把额度烧干。成功结果缓存 10 分钟，
// 失败结果缓存 90 秒（防打转），失败但有旧的成功结果时返回旧值（标注 stale）。

const repoSummaryCache = new Map<string, { at: number; data: any }>()
const SUMMARY_TTL_OK = 10 * 60 * 1000
const SUMMARY_TTL_ERR = 90 * 1000

async function getRepoSummaryCached(ref: RepoRef): Promise<any> {
  const key = `${ref.provider}:${ref.owner}/${ref.repo}`
  const hit = repoSummaryCache.get(key)
  const ttl = hit && hit.data?.ok ? SUMMARY_TTL_OK : SUMMARY_TTL_ERR
  if (hit && Date.now() - hit.at < ttl) return hit.data
  const provider = providers[ref.provider]
  let data: any
  if (!provider) {
    data = { provider: ref.provider, fullName: `${ref.owner}/${ref.repo}`, ok: false, error: '该来源未启用' }
  } else {
    data = await provider.getRepoSummary(ref)
  }
  repoSummaryCache.set(key, { at: Date.now(), data })
  if (!data.ok && hit?.data?.ok) return { ...hit.data, stale: true }
  return data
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
  // collect 期间可能有设备推送或另一轮同步写进了同样的提交：落盘前按最新的 hash 集合再去重一次
  let fresh: Set<string>
  try {
    fresh = store.knownHashes(p.id)
  } catch {
    return { id: p.id, name: p.name, added: 0, outcomes } // 项目在同步期间被删
  }
  let added = 0
  for (const c of commits) {
    if (fresh.has(c.hash)) continue
    fresh.add(c.hash)
    try {
      store.addLog(p.id, commitText(c), 'git-commit', c)
      added += 1
    } catch { /* 项目可能刚被删 */ }
  }
  if (p.repos.length > 0) {
    store.update(p.id, { lastGitSyncAt: new Date().toISOString() })
  }
  return { id: p.id, name: p.name, added, outcomes }
}

/**
 * 自动立项：把 Gitee / GitHub 账号下尚未绑定到任何项目的非 fork 仓库导入为项目。
 * 用户主动解绑/销毁过的仓库在 meta.importSkip 里，不再复活。
 */
async function importMissing(kind: 'gitee' | 'github'): Promise<string[]> {
  const provider = providers[kind]
  const enabled = kind === 'gitee' ? cfg.autoImportGitee : cfg.autoImportGithub
  if (!enabled || !provider?.configured || !provider.listOwnedRepos) return []
  let owned
  try {
    owned = await provider.listOwnedRepos()
  } catch (e) {
    console.warn(`[import] ${kind} 仓库枚举失败:`, e instanceof Error ? e.message : e)
    return []
  }
  const bound = new Set(store.all().flatMap((p) => p.repos.map(serializeRepo)))
  const skip = new Set(store.meta().importSkip ?? [])
  const created: string[] = []
  for (const r of owned) {
    // Gitee 侧滤掉随手 fork 的他人仓库；GitHub 侧按用户要求全量进（含 fork——
    // 自己名下活跃推送的 fork 也是真实项目）
    if (r.isFork && kind === 'gitee') continue
    const key = `${kind}:${r.owner}/${r.repo}`
    if (bound.has(key) || skip.has(key)) continue
    const p = store.create({
      name: r.name || r.repo,
      description: r.description || '',
      status: 'active',
      repos: [key],
    })
    created.push(`${p.id} ${p.name} (${r.owner}/${r.repo})`)
  }
  if (created.length > 0) console.log(`[import] 自 ${provider.label} 自动立项 ${created.length} 个: ` + created.join('、'))
  return created
}

// ─── 拉取请求（PR）聚合：所有绑定仓库的开放 PR，供气泡角标与列表 ───

const pullsCache = new Map<string, { at: number; data: any[] }>()
const PULLS_TTL = 5 * 60 * 1000
const PULLS_TTL_ERR = 90 * 1000

async function pullsForRef(ref: RepoRef): Promise<any[]> {
  const key = `${ref.provider}:${ref.owner}/${ref.repo}`
  const isErr = (d: any[]): boolean => d.length === 1 && d[0]?.err === true
  const hit = pullsCache.get(key)
  if (hit && Date.now() - hit.at < (isErr(hit.data) ? PULLS_TTL_ERR : PULLS_TTL)) return hit.data
  const provider = providers[ref.provider]
  let data: any[] = []
  if (provider?.listPulls) {
    try {
      data = await provider.listPulls(ref)
    } catch (e) {
      data = [{ err: true, fullName: repoFullName(ref), provider: ref.provider, error: e instanceof Error ? e.message : String(e) }]
    }
  }
  pullsCache.set(key, { at: Date.now(), data })
  return data
}

async function pullsForRefs(refs: RepoRef[]): Promise<any[]> {
  const unique = new Map<string, RepoRef>()
  for (const r of refs) unique.set(serializeRepo(r), r)
  const lists = await Promise.all([...unique.values()].map((r) => pullsForRef(r)))
  const flat = lists.flat().filter((x: any) => !x.err)
  return flat.sort((a: any, b: any) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

async function syncAllProjects(opts: { full?: boolean } = {}): Promise<{ projects: ProjectSyncReport[]; added: number; imported: string[] }> {
  const imported = [
    ...(await importMissing('gitee')),   // 新立项的仓库在同轮同步里就会拉提交
    ...(await importMissing('github')),
  ]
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

  // 多 UI 清单（气泡切换器用；只暴露名字和路径，不含内部信息）
  if (method === 'GET' && path === '/uis') {
    return ok(res, {
      uis: [
        { label: defaultUiLabel, path: '/' },
        ...uiVariants.map((v) => ({ label: v.label, path: `/ui/${v.id}/` })),
      ],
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
    const u = auth.verify(String(body.username ?? ''), String(body.password ?? ''))
    auth.recordLoginResult(key, Boolean(u))
    if (!u) return fail(res, 401, '用户名或密码不正确')
    const { token, maxAge } = auth.createSession(u.username)
    return ok(res, { username: u.username, role: u.role }, { 'set-cookie': sessionCookie(token, maxAge) })
  }

  // ── 以下全部需要会话：面板走 Cookie，各机 dsh 走 Bearer ──
  const session = auth.checkSession(bearerToken(req) ?? readCookie(req, COOKIE_NAME))
  if (!session) {
    return send(res, 401, { ok: false, error: '未登录或会话已过期' })
  }
  const device = session.device ?? ''
  // 设备会话只能走白名单：推自己的项目、读列表。别的一概不给。
  if (device && !DEVICE_API_ROUTES.has(`${method} ${path}`)) {
    return fail(res, 403, '设备会话仅可同步项目与读取列表')
  }
  // 和用量中枢同一条规矩：设备会话永远不算管理员，哪怕是 admin 账号入的网
  const isAdmin = session.role === 'admin' && !device

  // viewer（临时账户）只读：除登出/改自己密码外的所有写入一律拒绝
  if (!isAdmin && !device && method === 'POST' && path !== '/auth/logout' && path !== '/auth/password') {
    return fail(res, 403, '临时账户为只读，仅可浏览')
  }

  if (method === 'POST' && path === '/project/device-sync') {
    if (!device) return fail(res, 403, '该接口只接受设备会话')
    const body = await readBody(req)
    const result = store.upsertFromDevice(device, Array.isArray(body.projects) ? body.projects : [])
    return ok(res, result)
  }

  if (method === 'POST' && path === '/auth/logout') {
    auth.dropSession(readCookie(req, COOKIE_NAME))
    return ok(res, {}, { 'set-cookie': clearCookie })
  }

  if (method === 'GET' && path === '/auth/me') {
    return ok(res, { username: session.username, role: session.role })
  }

  if (method === 'POST' && path === '/auth/password') {
    const body = await readBody(req)
    auth.changePassword(session.username, String(body.oldPassword ?? ''), String(body.newPassword ?? ''), readCookie(req, COOKIE_NAME))
    return ok(res)
  }

  // ── 账户管理（仅 admin）──
  if (isAdmin && method === 'GET' && path === '/users') {
    return ok(res, { users: auth.listUsers() })
  }
  if (isAdmin && method === 'POST' && path === '/users') {
    const body = await readBody(req)
    const u = auth.upsertUser(String(body.username ?? ''), String(body.password ?? ''), body.role === 'viewer' ? 'viewer' : 'admin')
    return ok(res, { user: { username: u.username, role: u.role } })
  }
  if (isAdmin && method === 'POST' && path === '/users/delete') {
    const body = await readBody(req)
    const name = String(body.username ?? '')
    if (name === session.username) return fail(res, 400, '不能删除当前登录的账户')
    auth.deleteUser(name)
    return ok(res)
  }

  // 可见边界按账号算：管理员面板看全部，其他会话（含各机的设备会话）
  // 只看自己名下机器上的项目 + 服务端自己从 Git 拉的那批。
  // /state、/pulls、/project/* 共用这一份，免得某条路由漏了过滤把别人的仓库带出去。
  const visibleProjects = (): Project[] => {
    if (isAdmin) return store.all()
    const visible = usageHub.machinesOwnedBy(session.username)
    // git 项目是服务端自己从远端拉的，算服务端的家底：viewer 账号只配看自己机器上的，
    // 别把管理员的仓库清单顺带漏出去。
    const seeServerGit = session.role === 'admin'
    return store.all().filter((p) => (seeServerGit && p.origin === 'git') || p.machines.some((m) => visible.has(m)))
  }
  /** 按 id 取一个当前会话看得见的项目；看不见的与不存在的同样报「不存在」，不泄露存在性。 */
  const findVisible = (id: string): Project => {
    const p = visibleProjects().find((x) => x.id === id)
    if (!p) throw new Error(`项目不存在: ${id}`)
    return p
  }

  if (method === 'GET' && path === '/state') {
    const mine = visibleProjects()
    // 三档，别混：
    //   ALL_PROJECTS  家底全集，落了机器的 + 服务端自己从远端拉还没落机的
    //   ''（默认）     「全部设备」——只算落到机器上的，这样它才等于各台相加
    //   UNMACHINED    只看还没落机的那批
    // 「全部设备」若把没落机的也算进去，它就永远大于各台之和，两个数对不上。
    // 但全集也得有地方看，否则那批项目在界面上凭空消失。
    const want = String(url.searchParams.get('machine') ?? '').trim()
    const onDevice = mine.filter((p) => p.machines.length > 0)
    const unmachined = mine.filter((p) => p.machines.length === 0)
    const projects = want === ALL_PROJECTS ? mine
      : want === UNMACHINED ? unmachined
      : want ? onDevice.filter((p) => p.machines.includes(want))
      : onDevice
    return ok(res, {
      projects,
      meta: store.meta(),
      machines: usageHub.machineList(isAdmin ? undefined : session.username),
      unmachinedCount: unmachined.length,
      onDeviceCount: onDevice.length,
      allCount: mine.length,
    })
  }

  if (method === 'GET' && path === '/pulls') {
    const refs = visibleProjects().flatMap((p) => p.repos)
    return ok(res, { pulls: await pullsForRefs(refs) })
  }

  if (method === 'GET' && path === '/project/pulls') {
    const id = String(url.searchParams.get('id') ?? '')
    const p = findVisible(id)
    return ok(res, { pulls: await pullsForRefs(p.repos) })
  }

  if (method === 'GET' && path === '/providers') {
    return ok(res, {
      providers: {
        gitee: { label: 'Gitee', configured: Boolean(providers.gitee?.configured) },
        github: { label: 'GitHub', configured: Boolean(providers.github?.configured) },
      },
    })
  }

  // dsh 前端兼容：工作区在服务器上不存在（项目绑的是远端仓库），返回机器列表作占位
  if (method === 'GET' && path === '/workspaces') {
    return ok(res, { workspaces: usageHub.machineList().map((m) => ({ id: m.id, path: m.id, title: m.title })) })
  }

  // dsh 前端兼容：会话归档在服务器上没有对象，空转成功
  if (method === 'POST' && path === '/archive') {
    // 已有同步在跑（定时 / 手动）就不再叠一轮，与 /sync 一样回 409
    if (syncer.isRunning()) return fail(res, 409, '已有同步在进行中')
    let git: { added: number } = { added: 0 }
    syncer.setRunning(true)
    try { git = await syncAllProjects() } catch { /* 同步失败不影响应答 */ } finally { syncer.setRunning(false) }
    return ok(res, { archived: 0, unassigned: 0, gitAdded: git.added, repos: 0, skipped: false })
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
    const p = findVisible(id)
    const summaries = await Promise.all(p.repos.map((r) => getRepoSummaryCached(r)))
    // dsh 前端兼容字段：path/name/branch/dirty/ahead/behind（dsh 客户端按这些渲染仓库卡）
    const repos = summaries.map((s: any) => ({
      ...s,
      name: s.fullName,
      path: s.htmlUrl || s.fullName,
      branch: s.defaultBranch || '',
      dirty: 0,
      ahead: 0,
      behind: 0,
    }))
    return ok(res, {
      repos,
      pinned: [],
      lastGitSyncAt: p.lastGitSyncAt ?? null,
    })
  }

  if (method === 'POST' && path === '/project/sync') {
    const body = await readBody(req)
    const p = store.find(String(body.id ?? ''))
    if (syncer.isRunning()) return fail(res, 409, '已有同步在进行中')
    syncer.setRunning(true)
    try {
      const report = await syncProject(p, { full: Boolean(body.full) })
      return ok(res, { added: report.added, repos: report.outcomes.filter((o) => o.ok).length, outcomes: report.outcomes })
    } finally {
      syncer.setRunning(false)
    }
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

      // 用量统计中枢：/usage-analytics/*（ingest 走机器令牌，其余走面板会话）
      const urlPath = (req.url ?? '/').split('?')[0]
      if (urlPath.startsWith(USAGE_API)) {
        // 设备入网：账号密码 + 自报设备码 → 换一枚绑定该设备的长期会话。
        if (req.method === 'POST' && urlPath === USAGE_API + '/enroll') {
          const key = clientKey(req)
          const locked = auth.lockRemaining(key)
          if (locked > 0) {
            return send(res, 429, { ok: false, error: `尝试过于频繁，请 ${Math.ceil(locked / 60000)} 分钟后再试` }, {
              'retry-after': String(Math.ceil(locked / 1000)),
            })
          }
          const body = await readBody(req)
          const u = auth.verify(String(body.username ?? ''), String(body.password ?? ''))
          auth.recordLoginResult(key, Boolean(u))
          if (!u) return fail(res, 401, '用户名或密码不正确')
          const reg = usageHub.registerDevice(String(body.deviceCode ?? ''), {
            owner: u.username,
            hostname: String(body.hostname ?? ''),
            platform: String(body.platform ?? ''),
          })
          if (!reg.ok) return fail(res, 403, reg.error)
          const { token, maxAge } = auth.createSession(u.username, { ttlMs: DEVICE_SESSION_TTL, device: reg.machine.id })
          return ok(res, { token, expiresIn: maxAge, machine: { id: reg.machine.id, title: reg.machine.title } })
        }
        // 面板走 Cookie，各机 dsh 走 Bearer——同一套账号，两种载体。
        const session = auth.checkSession(bearerToken(req) ?? readCookie(req, COOKIE_NAME))
        return await usageHub.handle(req, res, {
          principal: session ? { username: session.username, role: session.role, device: session.device } : null,
          revokeSessions: (device: string) => auth.dropSessionsForDevice(device),
        })
      }

      // 兼容别名：dsh 前端原生的 /dsh-project-hub/api/* → 本服务 /api/*
      if (urlPath.startsWith('/dsh-project-hub/api')) {
        req.url = '/api' + urlPath.slice('/dsh-project-hub/api'.length) + ((req.url ?? '').includes('?') ? '?' + (req.url ?? '').split('?')[1] : '')
        return await handleApi(req, res)
      }

      if (urlPath.startsWith(API_PREFIX)) {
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
  console.log(`[project-hub] Gitee 令牌: ${providers.gitee ? '已配置' : '未配置（Gitee 同步已禁用）'}`)
  console.log(`[project-hub] GitHub 令牌: ${providers.github ? '已配置' : '未配置（GitHub 同步已禁用）'}`)
  console.log(`[project-hub] 用量中枢: /usage-analytics 已挂载；已建档设备 ${usageHub.machineList().length} 台（各机凭账号密码 + 设备码入网）`)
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
