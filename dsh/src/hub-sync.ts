/**
 * 中枢同步 —— dsh 插件把本机的用量与项目推到自建服务端。
 *
 * 约定：
 *  - 凭证只在入网那一次用：URL + 账号密码换一枚绑定本机设备码的长期令牌，
 *    落地的只有令牌，密码不写盘
 *  - 设备码本机生成一次并持久化，服务端只认码不认名；换了码就是一台新设备
 *  - 用量按字节游标增量推，事件 id 全局唯一，服务端幂等，重推不会重复计账
 *  - 项目分两类：有远端的交给 RepoRef 跨设备合并，无远端的靠 (设备码, 路径)
 *    留在本机名下。介意路径上服务器的，把 pushLocalPath 关掉推哈希
 */
import { createHash, randomBytes } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'

export interface HubState {
  /** 服务端地址，如 https://hub.example.com。空 = 未配置，同步整体关闭。 */
  baseUrl: string
  /** 设备会话令牌。入网后由服务端签发，密码不留。 */
  token: string
  /** 本机设备码，生成一次就不变。 */
  deviceCode: string
  /** 上报给服务端的机器显示名（服务端可在面板改，不回写这里）。 */
  hostname: string
  /** 用量事件文件已推到的字节位置。 */
  usageOffset: number
  lastUsageAt: string | null
  lastProjectAt: string | null
  lastError: string | null
  /** 无远端项目是否把本地全路径推上去；false 则推路径哈希，服务端只当不透明键。 */
  pushLocalPath: boolean
}

const EMPTY: HubState = {
  baseUrl: '', token: '', deviceCode: '', hostname: '',
  usageOffset: 0, lastUsageAt: null, lastProjectAt: null, lastError: null,
  pushLocalPath: false,
}

const BATCH = 500
/** 单次同步最多推多少条，免得首轮把一切都堵住——剩下的下一轮继续。 */
const MAX_PER_RUN = 20_000
const READ_CHUNK = 4 << 20
const HTTP_TIMEOUT_MS = 60_000

export function loadHub(file: string): HubState {
  try { return { ...EMPTY, ...JSON.parse(readFileSync(file, 'utf8')) } } catch { return { ...EMPTY } }
}

export function saveHub(file: string, state: HubState): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  renameSync(tmp, file)
}

export function ensureDeviceCode(state: HubState): string {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(state.deviceCode)) state.deviceCode = randomBytes(12).toString('hex')
  return state.deviceCode
}

export function pathKey(path: string, pushLocalPath: boolean): string {
  if (pushLocalPath) return path
  // 只给服务端一个稳定的不透明键：目录名 + 全路径哈希前 12 位
  return `${basename(path)}#${createHash('sha256').update(path).digest('hex').slice(0, 12)}`
}

// ─── 远端识别 ───

const REMOTE_RE = /(?:https?:\/\/|git@|ssh:\/\/git@)(github\.com|gitee\.com)[/:]([^/\s]+)\/([^/\s]+?)(?:\.git)?(?:\s|$)/i

/** 从 git remote 里认出 github / gitee 仓库。认不出来（自建 git、无 remote）就返回空。 */
export function remoteRefs(repo: string, git: (repo: string, args: string[]) => string | null): string[] {
  const out = new Set<string>()
  for (const line of (git(repo, ['remote', '-v']) ?? '').split('\n')) {
    const m = REMOTE_RE.exec(line.trim())
    if (!m) continue
    out.add(`${m[1].toLowerCase() === 'gitee.com' ? 'gitee' : 'github'}:${m[2]}/${m[3]}`)
  }
  return [...out]
}

// ─── HTTP ───

async function hubFetch(state: HubState, path: string, init: RequestInit = {}): Promise<any> {
  const base = state.baseUrl.replace(/\/+$/, '')
  const res = await fetch(base + path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(state.token ? { authorization: `Bearer ${state.token}` } : {}),
      ...(init.headers as Record<string, string> | undefined),
    },
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  })
  const body: any = await res.json().catch(() => ({}))
  if (!res.ok || body?.ok === false) {
    const msg = body?.error?.message ?? body?.error ?? `HTTP ${res.status}`
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg))
  }
  return body
}

/**
 * 只读转发：面板要看服务端的汇总数据，但浏览器没有设备令牌，
 * 由插件带令牌代取。白名单限死在只读接口上，不做通用代理。
 */
const PROXY_OK = /^\/(usage-analytics\/(overview|hierarchy|timeseries|heatmap|devices|catalog|pricing|health|workspaces)|api\/state)$/

export async function hubGet(state: HubState, path: string, query: string): Promise<any> {
  if (!state.baseUrl || !state.token) throw new Error('尚未入网')
  if (!PROXY_OK.test(path)) throw new Error('不允许转发的路径: ' + path)
  return hubFetch(state, path + (query ? '?' + query : ''), { method: 'GET' })
}

/** 入网：用账号密码换一枚绑本机设备码的长期令牌。密码用完即弃，不写盘。 */
export async function enroll(state: HubState, input: { baseUrl: string; username: string; password: string; hostname: string }): Promise<{ machine: any }> {
  const next = String(input.baseUrl || '').trim().replace(/\/+$/, '')
  if (!/^https?:\/\//.test(next)) throw new Error('服务端地址要以 http:// 或 https:// 开头')
  // 换了服务端就把游标归零，重新全量推一遍。
  // 服务端按事件 id 去重，重推不会重复计账；不归零反而会漏掉换机之前的全部历史。
  if (next !== state.baseUrl) {
    state.usageOffset = 0
    state.lastUsageAt = null
    state.lastProjectAt = null
  }
  state.baseUrl = next
  state.hostname = input.hostname
  const body = await hubFetch({ ...state, token: '' }, '/usage-analytics/enroll', {
    method: 'POST',
    body: JSON.stringify({
      username: input.username,
      password: input.password,
      deviceCode: ensureDeviceCode(state),
      hostname: input.hostname,
      platform: process.platform,
    }),
  })
  state.token = String(body.token || '')
  if (!state.token) throw new Error('服务端没有返回令牌')
  state.lastError = null
  return { machine: body.machine }
}

// ─── 用量增量推送 ───

/** 从 offset 起读若干条完整事件；返回读到哪并告知是否还有剩。 */
function readEventsFrom(file: string, offset: number): { events: any[]; next: number; more: boolean } {
  let size = 0
  try { size = statSync(file).size } catch { return { events: [], next: 0, more: false } }
  // 文件被压缩过（变短了）→ 游标作废，从头来
  const start = offset > size ? 0 : offset
  if (start >= size) return { events: [], next: size, more: false }
  const fd = openSync(file, 'r')
  const events: any[] = []
  let pos = start
  let carry = ''
  try {
    const chunk = Buffer.allocUnsafe(READ_CHUNK)
    while (pos < size && events.length < MAX_PER_RUN) {
      const read = readSync(fd, chunk, 0, Math.min(READ_CHUNK, size - pos), pos)
      if (read <= 0) break
      const text = carry + chunk.subarray(0, read).toString('utf8')
      const cut = text.lastIndexOf('\n')
      pos += read
      if (cut < 0) { carry = text; continue }
      carry = text.slice(cut + 1)
      for (const line of text.slice(0, cut).split('\n')) {
        if (!line.trim()) continue
        try {
          const e = JSON.parse(line)
          if (e && typeof e.id === 'string') events.push(e)
        } catch { /* 损坏行跳过 */ }
      }
    }
  } finally { closeSync(fd) }
  // 只认到最后一个完整行为止：carry 是半行，下轮从它的起点重读
  const consumed = pos - Buffer.byteLength(carry, 'utf8')
  return { events, next: consumed, more: consumed < size }
}

export async function pushUsage(state: HubState, eventsFile: string): Promise<{ sent: number; accepted: number; duplicated: number; more: boolean }> {
  if (!state.baseUrl || !state.token) throw new Error('尚未入网')
  if (!existsSync(eventsFile)) return { sent: 0, accepted: 0, duplicated: 0, more: false }
  const { events, next, more } = readEventsFrom(eventsFile, state.usageOffset)
  let accepted = 0
  let duplicated = 0
  for (let i = 0; i < events.length; i += BATCH) {
    const body = await hubFetch(state, '/usage-analytics/ingest', {
      method: 'POST',
      body: JSON.stringify(events.slice(i, i + BATCH)),
    })
    accepted += Number(body?.data?.accepted ?? 0)
    duplicated += Number(body?.data?.duplicated ?? 0)
  }
  // 整批成功才推进游标；中途失败下轮从原位重来，服务端幂等兜底
  state.usageOffset = next
  state.lastUsageAt = new Date().toISOString()
  return { sent: events.length, accepted, duplicated, more }
}

// ─── 项目推送 ───

export interface LocalProject {
  /** 本机项目 id（PH-n）。无远端项目靠它 + 设备码确定身份，比路径可靠。 */
  localId: string
  name: string
  description?: string
  status?: string
  progress?: number
  /**
   * 可以代表这个项目身份的 git 仓库绝对路径。
   * 只能是「显式绑定的」或「工作区下唯一的那一个」——
   * 宽泛工作区（比如 ~/Downloads）自动探测出的一堆仓库不算数，
   * 否则毫不相干的项目会因为共享一个父目录而在服务端并成一个。
   */
  identityRepoPaths: string[]
  /** 展示用的落脚路径，不参与身份判定。 */
  fallbackPath?: string
  log?: any[]
}

export function projectPayload(p: LocalProject, state: HubState, git: (repo: string, args: string[]) => string | null): any | null {
  const refs = new Set<string>()
  for (const repo of p.identityRepoPaths) for (const r of remoteRefs(repo, git)) refs.add(r)
  const repos = [...refs]
  const home = p.identityRepoPaths[0] || p.fallbackPath || ''
  if (!p.localId) return null
  const log = (p.log ?? []).map((entry) => {
    if (!entry?.commit || state.pushLocalPath) return entry
    // 提交记录里的 repo 是本地绝对路径，隐私模式下只留仓库名
    return { ...entry, commit: { ...entry.commit, repo: basename(String(entry.commit.repo ?? '')) } }
  })
  return {
    name: p.name,
    description: p.description ?? '',
    status: p.status,
    progress: p.progress,
    repos,
    // 无远端项目的身份是 (设备码, localId)；路径只作展示，重名/搬家都不影响
    localId: p.localId,
    localPath: home ? pathKey(home, state.pushLocalPath) : undefined,
    log,
  }
}

export async function pushProjects(state: HubState, payloads: any[]): Promise<any> {
  if (!state.baseUrl || !state.token) throw new Error('尚未入网')
  const body = await hubFetch(state, '/api/project/device-sync', {
    method: 'POST',
    body: JSON.stringify({ projects: payloads }),
  })
  state.lastProjectAt = new Date().toISOString()
  return body
}
