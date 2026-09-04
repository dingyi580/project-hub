/**
 * @dsh-external/dsh-project-hub — 个人项目管理面板（host 半边）。
 *
 * 三块能力：
 *  ① 数据层：DSH_HOME/project-hub/projects.json（全局，跨工作区）
 *  ② 工具层：project_create / project_list / project_update / project_log
 *  ③ 归档 daemon：timer 驱动，每日把各工作区当日会话经 LLM 摘要后
 *     按「工作区↔项目」绑定归档进项目动态；未绑定的进未分配箱。
 *  ④ HTTP API：/dsh-project-hub/api/* 供 client 面板读写。
 */
import type { Context } from 'cordis'
import type LlmService from '@deepseek-ai/dsh-llm'
import { createUserMessage, ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { extractSessionEventText } from '@deepseek-ai/dsh-session-query'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { homedir, hostname } from 'node:os'
import type { IncomingMessage, ServerResponse } from 'node:http'
import z from 'schemastery'
import { enroll, ensureDeviceCode, hubGet, loadHub, projectPayload, pushProjects, pushUsage, saveHub, type HubState } from './hub-sync.js'
import { collectorHome, collectorStatus, findPython, provision, runCollectors } from './collectors.js'

// ═══ 数据模型 ═══

export type ProjectStatus = 'idea' | 'active' | 'paused' | 'done'

export type EntryKind = 'manual' | 'auto-archive' | 'git-commit'

/** 一条 Git 提交的归档快照——项目进展的主记录形态。 */
export interface CommitInfo {
  hash: string // 完整 sha
  short: string
  repo: string // 仓库绝对路径
  repoName: string
  branch?: string
  author: string
  at: string // 作者时间 ISO
  subject: string
  body?: string
  files: number
  insertions: number
  deletions: number
  fileList?: string[] // 最多 12 条，供详情展开
}

export interface ProgressEntry {
  id: string
  at: string // ISO
  kind: EntryKind
  source?: string // 来源工作区标题/路径
  sessionId?: string
  text: string
  commit?: CommitInfo // kind === 'git-commit' 时有
}

export interface Project {
  id: string // PH-<序号>
  name: string
  description: string
  status: ProjectStatus
  progress: number // 0-100
  workspaces: string[] // 绑定的 workspace id
  /** 显式绑定的 Git 仓库绝对路径；为空时按 workspaces 自动探测。 */
  repos?: string[]
  /** 上次 Git 同步的截止时间；下次从这里往后拉，首轮回看 lookbackDays。 */
  lastGitSyncAt?: string | null
  createdAt: string
  updatedAt: string
  log: ProgressEntry[]
}

interface UnassignedItem {
  sessionId: string
  title: string
  workspace?: string
  at: string
}

interface Store {
  seq: number
  projects: Project[]
  unassigned: UnassignedItem[]
  meta: { lastArchiveAt: string | null }
}

/** 与宿主 JsonValue 结构等价的本地别名——工具返回值必须落在这个形状里。 */
type JsonLike = string | number | boolean | null | JsonLike[] | { [key: string]: JsonLike }

const STATUSES: ProjectStatus[] = ['idea', 'active', 'paused', 'done']
const API_PREFIX = '/dsh-project-hub/api'
const HUB_SYNC_CHECK_MS = 5 * 60 * 1000
/** 一次同步最多抽多久的积压；到点就收手，剩下的下轮继续。 */
const HUB_DRAIN_BUDGET_MS = 10 * 60 * 1000 // 每 5 分钟看一次是否到点
const ARCHIVE_CHECK_MS = 30 * 60 * 1000 // 每 30 分钟检查一次是否到点

type AppContext = Context & {
  llm: LlmService
  setInterval(fn: () => void, ms: number): any
  tools: { register(def: unknown): () => void }
  webServer: { register(route: { kind: 'prefix'; path: string; handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void> }): () => void }
  sessionQuery: {
    listSessions(signal?: AbortSignal): Promise<Array<{ header: any; live: boolean }>>
    readSession(sessionId: string): Promise<{ events: unknown[] }>
    observeSessionTitle?(sessionId: string): Promise<{ title?: string } | string | undefined>
  }
  workspaceRegistry: { list(): Array<{ id: string; path: string; title: string }> }
  logger?: { info?(...a: unknown[]): void; warn?(...a: unknown[]): void }
}

export const name = '@dsh-external/dsh-project-hub'
export const inject = ['timer', 'llm', 'tools', 'webServer', 'sessionQuery', 'workspaceRegistry']

export interface Config {
  autoArchive: boolean
  archiveIntervalHours: number
  /** 同步时是否抓取绑定仓库的 Git 提交（项目进展的主记录）。 */
  gitSync: boolean
  /** 首轮 Git 同步回看天数。 */
  gitLookbackDays: number
  /** 工作区下自动探测仓库的扫描深度（1=只看工作区本身与直接子目录）。 */
  gitScanDepth: number
  /** 向自建中枢推送用量与项目的间隔（分钟）。未入网时不生效。 */
  hubSyncIntervalMin: number
  /** 装上插件就自动给 Claude Code / Codex / ZCode / Kimi 布设用量采集。 */
  autoCollectors: boolean
  /** 定时跑一遍采集器的间隔（分钟）。无回调的那几家全靠它。 */
  collectorIntervalMin: number
  /** 本机 DSH 的端口，采集器把数据投到这里。 */
  dshPort: number
}

export const Config = z.object({
  autoArchive: z.boolean().default(true),
  archiveIntervalHours: z.number().min(1).default(24),
  gitSync: z.boolean().default(true),
  gitLookbackDays: z.number().min(1).default(30),
  gitScanDepth: z.number().min(1).max(3).default(2),
  hubSyncIntervalMin: z.number().min(1).default(15),
  autoCollectors: z.boolean().default(true),
  collectorIntervalMin: z.number().min(1).default(10),
  dshPort: z.number().min(1).max(65535).default(3080),
})

// ═══ 存储 ═══

function emptyStore(): Store {
  return { seq: 0, projects: [], unassigned: [], meta: { lastArchiveAt: null } }
}

function loadStore(file: string): Store {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    return { ...emptyStore(), ...raw, meta: { lastArchiveAt: null, ...raw?.meta } }
  } catch {
    return emptyStore()
  }
}

function saveStore(file: string, store: Store): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(store, null, 2))
  renameSync(tmp, file) // 原子替换，防半写
}

function projectSummary(p: Project) {
  return { id: p.id, name: p.name, status: p.status, progress: p.progress, updatedAt: p.updatedAt, logCount: p.log.length }
}

// ═══ Git 层 ═══
// 项目进展的主记录是「仓库里发生了什么」，不是「跑过哪些会话」。
// 这一层只读，绝不写仓库：git log / status / rev-parse 三个只读命令。

const SKIP_DIRS = new Set(['node_modules', 'lib', 'dist', 'build', 'out', 'target', 'vendor', '.venv', 'venv', '__pycache__', 'Library', 'System'])
const GIT_TIMEOUT_MS = 15_000
const REC = '\x1e' // 提交记录分隔
const FLD = '\x1f' // 字段分隔

/** 只读地跑一条 git 命令；失败返回 null 而不是抛（仓库可能被删/损坏）。 */
function git(repo: string, args: string[]): string | null {
  try {
    const r = spawnSync('git', ['--no-pager', ...args], {
      cwd: repo, encoding: 'utf8', timeout: GIT_TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    })
    if (r.error || r.status !== 0) return null
    return String(r.stdout ?? '')
  } catch {
    return null
  }
}

function isRepo(dir: string): boolean {
  try { return existsSync(join(dir, '.git')) } catch { return false }
}

/**
 * 从工作区路径探测 Git 仓库。工作区本身是仓库就用它；否则往下扫 depth 层
 * （`~/Downloads` 这种「一个目录装十几个项目」的工作区必须往下看一层才有东西）。
 * 命中仓库即停，不进入仓库内部找嵌套仓库。
 */
function discoverRepos(roots: string[], depth: number): string[] {
  const found: string[] = []
  const seen = new Set<string>()
  const walk = (dir: string, left: number): void => {
    if (seen.has(dir)) return
    seen.add(dir)
    if (isRepo(dir)) { found.push(dir); return }
    if (left <= 0) return
    let entries: Array<{ name: string; isDirectory(): boolean }>
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (!e.isDirectory()) continue
      if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue
      walk(join(dir, e.name), left - 1)
    }
  }
  for (const r of roots) if (r) walk(r, depth)
  return found
}

/** 仓库当前状态：分支、未提交改动、与上游的领先/落后。用于「有没有东西没提交」。 */
function repoStatus(repo: string): { branch: string; dirty: number; ahead: number; behind: number; lastCommitAt: string | null; lastSubject: string } {
  const branch = (git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']) ?? '').trim() || '(detached)'
  const porcelain = git(repo, ['status', '--porcelain']) ?? ''
  const dirty = porcelain.split('\n').filter((l) => l.trim()).length
  let ahead = 0
  let behind = 0
  const counts = git(repo, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'])
  if (counts) {
    const [a, b] = counts.trim().split(/\s+/).map((n) => Number(n) || 0)
    ahead = a ?? 0
    behind = b ?? 0
  }
  const head = git(repo, ['log', '-1', '--date=iso-strict', '--pretty=format:%aI' + FLD + '%s'])
  let lastCommitAt: string | null = null
  let lastSubject = ''
  if (head) {
    const [at, subject] = head.split(FLD)
    lastCommitAt = at ? new Date(at).toISOString() : null
    lastSubject = subject ?? ''
  }
  return { branch, dirty, ahead, behind, lastCommitAt, lastSubject }
}

/**
 * 拉某仓库在 [since, until] 内的提交（本地所有分支，不含远端引用）。
 * 记录用 \x1e 分隔、字段用 \x1f 分隔，后面跟 --numstat 的行——提交信息里
 * 出现换行也不会串行。
 */
function repoCommits(repo: string, sinceIso: string, untilIso?: string): CommitInfo[] {
  const repoName = repo.split('/').filter(Boolean).pop() ?? repo
  const branch = (git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']) ?? '').trim() || undefined
  const args = [
    'log', '--branches', '--numstat', '--date=iso-strict',
    '--pretty=format:' + REC + '%H' + FLD + '%aI' + FLD + '%an' + FLD + '%s' + FLD + '%b' + FLD,
    '--since=' + sinceIso,
  ]
  if (untilIso) args.push('--until=' + untilIso)
  const out = git(repo, args)
  if (!out) return []
  const commits: CommitInfo[] = []
  for (const chunk of out.split(REC)) {
    if (!chunk.trim()) continue
    const cut = chunk.indexOf(FLD + '\n')
    const headPart = cut >= 0 ? chunk.slice(0, cut) : chunk
    const statPart = cut >= 0 ? chunk.slice(cut + 2) : ''
    const [hash, at, author, subject, body] = headPart.split(FLD)
    if (!hash) continue
    let insertions = 0
    let deletions = 0
    const fileList: string[] = []
    for (const line of statPart.split('\n')) {
      if (!line.trim()) continue
      const [add, del, ...pathParts] = line.split('\t')
      if (pathParts.length === 0) continue
      insertions += Number(add) || 0
      deletions += Number(del) || 0
      if (fileList.length < 12) fileList.push(pathParts.join('\t'))
    }
    const files = statPart.split('\n').filter((l) => l.includes('\t')).length
    commits.push({
      hash,
      short: hash.slice(0, 8),
      repo,
      repoName,
      branch,
      author: (author ?? '').trim(),
      at: at ? new Date(at).toISOString() : new Date().toISOString(),
      subject: (subject ?? '').trim(),
      body: (body ?? '').trim().slice(0, 600) || undefined,
      files,
      insertions,
      deletions,
      fileList: fileList.length ? fileList : undefined,
    })
  }
  return commits
}

/** 提交摘要行——时间线上直接读得懂「这次改了什么」。 */
function commitText(c: CommitInfo): string {
  const stat = c.files > 0 ? ` （${c.files} 文件 +${c.insertions}/-${c.deletions}）` : ''
  return `${c.repoName} · ${c.short} ${c.subject}${stat}`
}


// ═══ 主装配 ═══

export function apply(ctx: AppContext, config: Config): void {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const storeFile = join(dshHome, 'project-hub', 'projects.json')
  let store = loadStore(storeFile)
  const save = (): void => saveStore(storeFile, store)

  const nowIso = (): string => new Date().toISOString()

  function createProject(input: { name: string; description?: string; status?: ProjectStatus; workspaces?: string[]; progress?: number }): Project {
    const name = String(input.name ?? '').trim()
    if (!name) throw new Error('项目名称不能为空')
    store.seq += 1
    const p: Project = {
      id: 'PH-' + store.seq,
      name,
      description: String(input.description ?? '').trim(),
      status: STATUSES.includes(input.status as ProjectStatus) ? (input.status as ProjectStatus) : 'idea',
      progress: Math.max(0, Math.min(100, Number(input.progress ?? 0) || 0)),
      workspaces: Array.isArray(input.workspaces) ? input.workspaces.filter((w) => typeof w === 'string') : [],
      repos: [],
      lastGitSyncAt: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      log: [],
    }
    store.projects.push(p)
    save()
    return p
  }

  function findProject(id: string): Project {
    const p = store.projects.find((x) => x.id === id)
    if (!p) throw new Error('项目不存在: ' + id)
    return p
  }

  function updateProject(id: string, patch: Partial<Omit<Project, 'id' | 'createdAt' | 'log'>>): Project {
    const p = findProject(id)
    if (patch.name !== undefined) p.name = String(patch.name).trim() || p.name
    if (patch.description !== undefined) p.description = String(patch.description)
    if (patch.status !== undefined && STATUSES.includes(patch.status)) p.status = patch.status
    if (patch.progress !== undefined) p.progress = Math.max(0, Math.min(100, Number(patch.progress) || 0))
    if (patch.workspaces !== undefined && Array.isArray(patch.workspaces)) p.workspaces = patch.workspaces.filter((w) => typeof w === 'string')
    if (patch.repos !== undefined && Array.isArray(patch.repos)) p.repos = patch.repos.filter((r) => typeof r === 'string' && r.trim()).map((r) => r.trim())
    p.updatedAt = nowIso()
    save()
    return p
  }

  function addLog(id: string, text: string, kind: EntryKind = 'manual', source?: string, sessionId?: string, commit?: CommitInfo): ProgressEntry {
    const p = findProject(id)
    const entry: ProgressEntry = {
      id: 'E' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      // Git 条目用提交时间，别用「归档发生的时间」——时间线要按事情发生的顺序排
      at: commit?.at ?? nowIso(),
      kind,
      source,
      sessionId,
      text: String(text ?? '').trim(),
      commit,
    }
    if (!entry.text) throw new Error('动态内容不能为空')
    p.log.push(entry)
    p.updatedAt = nowIso()
    save()
    return entry
  }

  // ─── Git 同步 ───

  /** 项目实际关联的仓库：显式绑定优先，否则从绑定工作区探测。 */
  function reposOf(p: Project): string[] {
    if (p.repos && p.repos.length > 0) return p.repos.filter((r) => isRepo(r))
    const wsList = ctx.workspaceRegistry.list()
    const roots = p.workspaces
      .map((id) => wsList.find((w) => w.id === id)?.path)
      .filter((x): x is string => Boolean(x))
    return discoverRepos(roots, config.gitScanDepth)
  }

  /** 项目下每个仓库的当前状态，供面板显示「有没有东西没提交」。 */
  function repoReport(p: Project): Array<{ path: string; name: string } & ReturnType<typeof repoStatus>> {
    return reposOf(p).map((repo) => ({
      path: repo,
      name: repo.split('/').filter(Boolean).pop() ?? repo,
      ...repoStatus(repo),
    }))
  }

  /**
   * 把绑定仓库里的新提交写进项目时间线。按 commit hash 去重，所以重复点同步
   * 不会灌重复条目；首轮回看 gitLookbackDays 天。
   */
  function syncGit(p: Project, opts: { full?: boolean } = {}): { added: number; repos: number; scanned: number } {
    if (!config.gitSync) return { added: 0, repos: 0, scanned: 0 }
    const repos = reposOf(p)
    if (repos.length === 0) return { added: 0, repos: 0, scanned: 0 }
    const lookbackMs = config.gitLookbackDays * 86400000
    const since = opts.full || !p.lastGitSyncAt
      ? new Date(Date.now() - lookbackMs).toISOString()
      : p.lastGitSyncAt
    const known = new Set(p.log.map((e) => e.commit?.hash).filter(Boolean) as string[])
    let added = 0
    let scanned = 0
    const fresh: CommitInfo[] = []
    for (const repo of repos) {
      for (const c of repoCommits(repo, since)) {
        scanned += 1
        if (known.has(c.hash)) continue
        known.add(c.hash)
        fresh.push(c)
      }
    }
    fresh.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) // 老的先入，时间线才顺
    for (const c of fresh) {
      try {
        addLog(p.id, commitText(c), 'git-commit', c.repoName, undefined, c)
        added += 1
      } catch { /* 项目可能已被删 */ }
    }
    p.lastGitSyncAt = nowIso()
    p.updatedAt = nowIso()
    save()
    return { added, repos: repos.length, scanned }
  }

  // ─── 工具层（对话内可用）───

  const jsonOut = {
    schema: { type: 'json', description: 'JSON 结果' } as const,
    render: (_a: unknown, value: unknown) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] as Array<{ type: 'text'; text: string }>,
  }

  /** 工具返回值要满足 JsonValue（纯 JSON 结构）；接口对象过一遍序列化即可。 */
  const asJson = <T,>(value: T): JsonLike => JSON.parse(JSON.stringify(value))

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'project_create',
    description: '新建一个个人项目（想法/筹备中/进行中都行），进入项目面板。返回项目 id（PH-n）。',
    parameters: {
      name: { type: 'string', required: true, description: '项目名称' },
      description: { type: 'string', description: '项目描述/背景' },
      status: { type: 'string', enum: STATUSES, description: '初始状态，默认 idea' },
      workspaces: { type: 'array', items: { type: 'string' }, description: '绑定的工作区 id 列表（可选）' },
    },
    output: jsonOut,
    async execute(args) {
      return asJson(createProject(args as { name: string; description?: string; status?: ProjectStatus; workspaces?: string[] }))
    },
  })), name + ': tool project_create')

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'project_list',
    description: '列出项目面板里的项目（可按状态筛选），返回 id/名称/状态/进度/更新时间/动态数。',
    parameters: {
      status: { type: 'string', enum: STATUSES, description: '按状态筛选（可选）' },
    },
    output: jsonOut,
    async execute(args) {
      const st = (args as { status?: ProjectStatus }).status
      return store.projects.filter((p) => !st || p.status === st).map(projectSummary)
    },
  })), name + ': tool project_list')

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'project_update',
    description: '更新项目字段：状态（idea/active/paused/done）、进度 0-100、描述、绑定工作区。',
    parameters: {
      id: { type: 'string', required: true, description: '项目 id（PH-n）' },
      name: { type: 'string', description: '新名称' },
      description: { type: 'string', description: '新描述' },
      status: { type: 'string', enum: STATUSES, description: '新状态' },
      progress: { type: 'number', description: '进度 0-100' },
      workspaces: { type: 'array', items: { type: 'string' }, description: '重设绑定工作区 id 列表' },
    },
    output: jsonOut,
    async execute(args) {
      const { id, ...patch } = args as { id: string } & Partial<Project>
      return asJson(updateProject(id, patch))
    },
  })), name + ': tool project_update')

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'project_log',
    description: '给项目手动记一条进展动态（如「完成了 XXX」），会出现在项目时间线里。',
    parameters: {
      id: { type: 'string', required: true, description: '项目 id（PH-n）' },
      text: { type: 'string', required: true, description: '进展内容' },
    },
    output: jsonOut,
    async execute(args) {
      const a = args as { id: string; text: string }
      return asJson(addLog(a.id, a.text))
    },
  })), name + ': tool project_log')

  // ─── 归档 daemon ───

  // 观察面：捕获主模型路由（waterfall 必须 next() 委托）
  let lastRoute: { provider: string; model: string } | null = null
  ctx.on('llm/stream', ((options: { provider: string; model: string }, next: () => unknown) => {
    lastRoute = { provider: options.provider, model: options.model }
    return next() // waterfall 必须原样委托，否则整条生成链断掉
  }) as never)

  async function summarizeBatch(items: Array<{ title: string; digest: string }>): Promise<string[]> {
    if (!lastRoute || items.length === 0) return items.map((i) => i.title)
    try {
      let text = ''
      const stream = ctx.llm.stream({
        provider: lastRoute.provider,
        model: lastRoute.model,
        system: '你是项目动态归档员。给定若干会话的「标题 + 末尾内容摘录」，为每条写一句中文进展摘要（<=50字，聚焦"做了什么/推进了什么/结果如何"，不要复述目录名）。严格返回 JSON 字符串数组，长度与输入一致，不要多余文本。',
        messages: [createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: JSON.stringify(items.map((i, n) => ({ n: n + 1, title: i.title, 摘录: i.digest }))) }] })],
        temperature: 0,
        reasoningEffort: ReasoningEffortId('off'),
        maxTokens: 800,
      })
      for await (const chunk of stream) {
        if (chunk.type === 'text-delta') text += chunk.text
      }
      const parsed = JSON.parse(text.replace(/```json|```/g, '').trim())
      if (Array.isArray(parsed) && parsed.length === items.length) return parsed.map((s) => String(s).slice(0, 100))
      return items.map((i) => i.title)
    } catch {
      return items.map((i) => i.title) // LLM 失败降级为原标题
    }
  }

  /** 读会话真实标题（title 事件折叠）+ 末尾内容摘录，供摘要和展示。 */
  async function sessionDigest(sessionId: string, fallbackTitle: string): Promise<{ title: string; digest: string }> {
    let title = fallbackTitle
    try {
      const obs = await ctx.sessionQuery.observeSessionTitle?.(sessionId)
      const t = typeof obs === 'string' ? obs : obs?.title
      if (t && String(t).trim()) title = String(t).trim()
    } catch { /* 无 title 事件 */ }
    let digest = ''
    try {
      const snap = await ctx.sessionQuery.readSession(sessionId)
      const texts: string[] = []
      for (const ev of snap.events.slice(-60)) {
        const t = extractSessionEventText(ev as never)
        if (t && t.trim()) texts.push(t.trim())
      }
      digest = texts.slice(-3).join('\n---\n').slice(0, 1200)
    } catch { /* 读不到就只用标题 */ }
    return { title, digest }
  }

  async function runArchive(force = false): Promise<{ archived: number; unassigned: number; gitAdded: number; repos: number; skipped: boolean }> {
    const intervalMs = config.archiveIntervalHours * 3600 * 1000
    const lastAt = store.meta.lastArchiveAt ? Date.parse(store.meta.lastArchiveAt) : 0
    const now = Date.now()
    if (!force && now - lastAt < intervalMs) return { archived: 0, unassigned: 0, gitAdded: 0, repos: 0, skipped: true }
    const since = lastAt || now - intervalMs // 首轮回看一个周期

    // Git 先行：项目进展以仓库提交为准，会话摘要只是补充
    let gitAdded = 0
    let repoCount = 0
    for (const p of store.projects) {
      try {
        const r = syncGit(p)
        gitAdded += r.added
        repoCount += r.repos
      } catch (e) {
        ctx.logger?.warn?.('[' + name + '] Git 同步失败 ' + p.id, e)
      }
    }

    let records: Array<{ header: any }> = []
    try {
      records = await ctx.sessionQuery.listSessions()
    } catch (e) {
      ctx.logger?.warn?.('[' + name + '] listSessions 失败', e)
      return { archived: 0, unassigned: 0, gitAdded, repos: repoCount, skipped: true }
    }
    const recent = records.filter((r) => {
      const h = r.header ?? {}
      if (h.origin === 'subagent') return false // 子代理会话不归档
      const t = Number(h.updatedAt ?? h.createdAt ?? 0)
      return t > since
    })
    const wsList = ctx.workspaceRegistry.list()
    const matchWs = (cwd?: string) =>
      cwd ? wsList.find((w) => cwd === w.path || cwd.startsWith(w.path + '/')) : undefined

    let archived = 0
    const unassigned: UnassignedItem[] = []
    // 按项目分桶
    const buckets = new Map<string, Array<{ sessionId: string; title: string; digest: string; at: string; wsTitle?: string }>>()
    for (const r of recent) {
      const h = r.header
      const sessionId = String(h.id)
      const cwdName = typeof h.cwd === 'string' ? h.cwd.split('/').filter(Boolean).pop() : ''
      const fallback = String(h.title ?? '').trim() || (cwdName ? cwdName + ' 的会话' : '未命名会话')
      const { title, digest } = await sessionDigest(sessionId, fallback)
      const at = new Date(Number(h.updatedAt ?? h.createdAt ?? now)).toISOString()
      const ws = matchWs(h.cwd)
      const project = ws ? store.projects.find((p) => p.workspaces.includes(ws.id)) : undefined
      if (project) {
        if (project.log.some((e) => e.sessionId === sessionId)) continue // 去重
        const list = buckets.get(project.id) ?? []
        list.push({ sessionId, title, digest, at, wsTitle: ws?.title })
        buckets.set(project.id, list)
      } else {
        unassigned.push({ sessionId, title, workspace: ws?.title ?? cwdName, at })
      }
    }
    for (const [pid, items] of buckets) {
      const summaries = await summarizeBatch(items)
      items.forEach((it, i) => {
        try {
          addLog(pid, summaries[i], 'auto-archive', it.wsTitle, it.sessionId)
          archived += 1
        } catch { /* 项目可能已被删 */ }
      })
    }
    // 未分配箱：按 sessionId 合并去重，保留最近 50 条
    const known = new Set(store.unassigned.map((u) => u.sessionId))
    for (const u of unassigned) if (!known.has(u.sessionId)) store.unassigned.push(u)
    store.unassigned = store.unassigned.slice(-50)
    store.meta.lastArchiveAt = new Date(now).toISOString()
    save()
    ctx.logger?.info?.('[' + name + '] 归档完成：Git ' + gitAdded + ' 条（' + repoCount + ' 个仓库），会话 ' + archived + ' 条，未分配 ' + unassigned.length + ' 条')
    return { archived, unassigned: unassigned.length, gitAdded, repos: repoCount, skipped: false }
  }

  if (config.autoArchive) {
    ctx.setInterval(() => {
      void runArchive(false).catch((e) => ctx.logger?.warn?.('[' + name + '] 归档异常', e))
    }, ARCHIVE_CHECK_MS)
  }

  // ─── 中枢同步（自建服务端）───
  // 不起后台进程：dsh 本身就是常驻服务，这里只是挂个定时器。

  const hubFile = join(dshHome, 'project-hub', 'hub.json')
  const usageEventsFile = join(dshHome, 'usage-analytics', 'events.jsonl')
  let hub: HubState = loadHub(hubFile)
  let hubBusy = false
  let lastHubRunAt = 0

  const hubPublic = () => ({
    configured: Boolean(hub.baseUrl && hub.token),
    baseUrl: hub.baseUrl,
    deviceCode: hub.deviceCode,
    hostname: hub.hostname,
    pushLocalPath: hub.pushLocalPath,
    usageOffset: hub.usageOffset,
    lastUsageAt: hub.lastUsageAt,
    lastProjectAt: hub.lastProjectAt,
    lastError: hub.lastError,
    intervalMin: config.hubSyncIntervalMin,
  })

  /** 把本机项目摊成服务端要的形状：有远端的交出 RepoRef，没远端的交出路径键。 */
  function hubProjectPayloads(): any[] {
    const wsList = ctx.workspaceRegistry.list()
    const out: any[] = []
    for (const p of store.projects) {
      // 身份只认「显式绑定的仓库」；没绑时，只有工作区下恰好一个仓库才敢当身份用。
      // 宽泛工作区（如 ~/Downloads）会探出几十个仓库，那是给本地看提交用的，
      // 拿来做跨设备身份会把互不相干的项目并成一个。
      const discovered = reposOf(p)
      const identityRepoPaths = (p.repos && p.repos.length > 0)
        ? p.repos.filter((r) => isRepo(r))
        : (discovered.length === 1 ? discovered : [])
      const fallbackPath = p.workspaces.map((id) => wsList.find((w) => w.id === id)?.path).find(Boolean) ?? ''
      const payload = projectPayload({
        localId: p.id,
        name: p.name,
        description: p.description,
        status: p.status,
        progress: p.progress,
        identityRepoPaths,
        fallbackPath,
        log: p.log,
      }, hub, git)
      if (payload) out.push(payload)
    }
    return out
  }

  async function runHubSync(force = false): Promise<any> {
    if (!hub.baseUrl || !hub.token) return { skipped: '未入网' }
    if (hubBusy) return { skipped: '上一轮还在跑' }
    const intervalMs = config.hubSyncIntervalMin * 60 * 1000
    if (!force && Date.now() - lastHubRunAt < intervalMs) return { skipped: '未到点' }
    hubBusy = true
    try {
      // 一轮只推 MAX_PER_RUN 条是为了控内存，不是为了慢慢来。
      // 首次入网通常积压几万条，只推一轮的话面板上就是「服务器比本机少」，
      // 得等好几个心跳才追平。这里一次抽干，用墙钟兜底防止卡死。
      const drainUntil = Date.now() + HUB_DRAIN_BUDGET_MS
      let round = await pushUsage(hub, usageEventsFile)
      const usage = { sent: round.sent, accepted: round.accepted, duplicated: round.duplicated, more: round.more, rounds: 1 }
      saveHub(hubFile, hub) // 每轮落一次游标：中途挂了也不用从头重推
      while (round.more && round.sent > 0 && Date.now() < drainUntil) {
        round = await pushUsage(hub, usageEventsFile)
        usage.sent += round.sent
        usage.accepted += round.accepted
        usage.duplicated += round.duplicated
        usage.more = round.more
        usage.rounds += 1
        saveHub(hubFile, hub)
      }
      const projects = await pushProjects(hub, hubProjectPayloads())
      hub.lastError = null
      lastHubRunAt = Date.now()
      saveHub(hubFile, hub)
      ctx.logger?.info?.('[' + name + '] 中枢同步：用量 ' + usage.sent + ' 条 / ' + usage.rounds + ' 轮（新 ' + usage.accepted + ' / 重 ' + usage.duplicated + '）'
        + (usage.more ? '，仍有剩余下轮继续' : '') + '，项目 ' + JSON.stringify(projects?.data ?? projects))
      return { usage, projects: projects?.data ?? projects }
    } catch (e) {
      hub.lastError = String((e as Error)?.message ?? e)
      saveHub(hubFile, hub)
      ctx.logger?.warn?.('[' + name + '] 中枢同步失败：' + hub.lastError)
      throw e
    } finally {
      hubBusy = false
    }
  }

  if (hub.baseUrl && hub.token) {
    ctx.setInterval(() => {
      void runHubSync(false).catch(() => { /* 已记在 lastError 里 */ })
    }, HUB_SYNC_CHECK_MS)
  }

  // ─── 用量采集器：装上插件就自动布设，不用再手工改 settings.json / config.toml ───
  let collectorBusy = false
  let lastCollectAt = 0
  async function runCollectorsOnce(force = false): Promise<any> {
    if (!config.autoCollectors) return { skipped: '已关闭自动采集' }
    if (collectorBusy) return { skipped: '上一轮还在跑' }
    if (!force && Date.now() - lastCollectAt < config.collectorIntervalMin * 60 * 1000) return { skipped: '未到点' }
    collectorBusy = true
    try {
      const r = await runCollectors(collectorHome(), findPython())
      lastCollectAt = Date.now()
      if (r.collected) {
        const parts = Object.entries(r.collected).filter(([, n]) => Number(n) > 0).map(([k, n]) => `${k} ${n}`)
        if (parts.length) ctx.logger?.info?.('[' + name + '] 采集：' + parts.join('，') + '，投递 ' + (r.uploaded ?? 0))
      }
      return r
    } finally {
      collectorBusy = false
    }
  }

  if (config.autoCollectors) {
    try {
      const report = provision(config.dshPort)
      const notes = [
        report.copied.length ? `铺了 ${report.copied.length} 个脚本` : '',
        report.claude.changed ? 'Claude Code hook ' + report.claude.detail : '',
        report.codex.changed ? 'Codex notify ' + report.codex.detail : '',
        report.python ? '' : '没找到 python3，采集不会跑',
      ].filter(Boolean)
      ctx.logger?.info?.('[' + name + '] 采集器布设于 ' + report.dir + (notes.length ? '：' + notes.join('；') : '：已是最新'))
    } catch (e) {
      ctx.logger?.warn?.('[' + name + '] 采集器布设失败：' + String((e as Error)?.message ?? e))
    }
    // 无回调的那几家（ZCode、Kimi）全靠这个定时器；有回调的这里只是兜底
    ctx.setInterval(() => {
      void runCollectorsOnce(false).catch((e) => ctx.logger?.warn?.('[' + name + '] 采集失败：' + String(e?.message ?? e)))
    }, 60 * 1000)
  }

  // ─── HTTP API（供 client 面板）───

  const send = (res: ServerResponse, code: number, body: unknown): void => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(body))
  }
  const readBody = (req: IncomingMessage): Promise<any> =>
    new Promise((resolve) => {
      let buf = ''
      req.on('data', (c) => (buf += c))
      req.on('end', () => {
        try { resolve(JSON.parse(buf || '{}')) } catch { resolve({}) }
      })
      req.on('error', () => resolve({}))
    })

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const path = url.pathname.slice(API_PREFIX.length)
      try {
        if (req.method === 'GET' && path === '/state') {
          return send(res, 200, { ok: true, projects: store.projects, unassigned: store.unassigned, meta: store.meta })
        }
        // ── 中枢同步 ──
        if (req.method === 'GET' && path === '/hub') {
          return send(res, 200, { ok: true, hub: hubPublic() })
        }
        if (req.method === 'POST' && path === '/hub/enroll') {
          const body = await readBody(req)
          const next: HubState = { ...hub }
          ensureDeviceCode(next)
          await enroll(next, {
            baseUrl: String(body.baseUrl ?? ''),
            username: String(body.username ?? ''),
            password: String(body.password ?? ''),
            hostname: String(body.hostname ?? '') || hostname(),
          })
          // 换了服务端就得从头推，旧游标对新库没有意义
          if (next.baseUrl !== hub.baseUrl) next.usageOffset = 0
          hub = next
          saveHub(hubFile, hub)
          return send(res, 200, { ok: true, hub: hubPublic() })
        }
        if (req.method === 'GET' && path === '/hub/proxy') {
          // 面板要看服务端数据，浏览器没有设备令牌，这里带令牌代取（只读白名单）
          const target = url.searchParams.get('path') ?? ''
          const rest = new URLSearchParams(url.searchParams)
          rest.delete('path')
          return send(res, 200, { ok: true, upstream: await hubGet(hub, target, rest.toString()) })
        }
        if (req.method === 'POST' && path === '/hub/sync') {
          return send(res, 200, { ok: true, result: await runHubSync(true) })
        }
        if (req.method === 'POST' && path === '/hub/settings') {
          const body = await readBody(req)
          if (body.pushLocalPath !== undefined) hub.pushLocalPath = Boolean(body.pushLocalPath)
          saveHub(hubFile, hub)
          return send(res, 200, { ok: true, hub: hubPublic() })
        }
        if (req.method === 'POST' && path === '/hub/disconnect') {
          // 只清凭证，设备码留着——重新入网还是同一台机器，历史不断
          hub = { ...hub, token: '', lastError: null }
          saveHub(hubFile, hub)
          return send(res, 200, { ok: true, hub: hubPublic() })
        }

        // ── 采集器：状态 / 修复接入 / 立即采集 ──
        if (req.method === 'GET' && path === '/collectors') {
          return send(res, 200, { ok: true, collectors: { ...collectorStatus(), enabled: config.autoCollectors, intervalMin: config.collectorIntervalMin } })
        }
        if (req.method === 'POST' && path === '/collectors/repair') {
          const report = provision(config.dshPort)
          return send(res, 200, { ok: true, report, collectors: collectorStatus() })
        }
        if (req.method === 'POST' && path === '/collectors/run') {
          const r = await runCollectorsOnce(true)
          return send(res, 200, { ok: true, result: r, collectors: collectorStatus() })
        }

        if (req.method === 'GET' && path === '/workspaces') {
          // Workspace 实体的 path/title 是 getter，JSON 序列化拿不到，显式拍平
          const workspaces = ctx.workspaceRegistry.list().map((w) => ({ id: w.id, path: w.path, title: w.title }))
          return send(res, 200, { ok: true, workspaces })
        }
        if (req.method === 'POST' && path === '/project') {
          return send(res, 200, { ok: true, project: createProject(await readBody(req)) })
        }
        if (req.method === 'POST' && path === '/project/update') {
          const body = await readBody(req)
          return send(res, 200, { ok: true, project: updateProject(String(body.id ?? ''), body) })
        }
        if (req.method === 'POST' && path === '/project/log') {
          const body = await readBody(req)
          return send(res, 200, { ok: true, entry: addLog(String(body.id ?? ''), String(body.text ?? '')) })
        }
        if (req.method === 'POST' && path === '/project/delete') {
          const body = await readBody(req)
          const id = String(body.id ?? '')
          const n = store.projects.length
          store.projects = store.projects.filter((p) => p.id !== id)
          if (store.projects.length === n) return send(res, 404, { ok: false, error: '项目不存在' })
          save()
          return send(res, 200, { ok: true })
        }
        if (req.method === 'POST' && path === '/archive') {
          return send(res, 200, { ok: true, ...(await runArchive(true)) })
        }
        if (req.method === 'GET' && path === '/project/repos') {
          const p = findProject(String(url.searchParams.get('id') ?? ''))
          return send(res, 200, { ok: true, repos: repoReport(p), pinned: p.repos ?? [], lastGitSyncAt: p.lastGitSyncAt ?? null })
        }
        if (req.method === 'POST' && path === '/project/sync') {
          const body = await readBody(req)
          const p = findProject(String(body.id ?? ''))
          return send(res, 200, { ok: true, ...syncGit(p, { full: Boolean(body.full) }) })
        }
        // 归入卷宗：写进项目 + 从未归档箱移除（缺了后一半就会「这头有那头也有」）
        if (req.method === 'POST' && path === '/unassigned/assign') {
          const body = await readBody(req)
          const sessionId = String(body.sessionId ?? '')
          const p = findProject(String(body.id ?? ''))
          const item = store.unassigned.find((u) => u.sessionId === sessionId)
          if (!item) return send(res, 404, { ok: false, error: '该会话不在未归档箱里' })
          let entry: ProgressEntry | null = null
          if (!p.log.some((e) => e.sessionId === sessionId)) {
            entry = addLog(p.id, item.title, 'auto-archive', item.workspace, sessionId)
          }
          store.unassigned = store.unassigned.filter((u) => u.sessionId !== sessionId)
          save()
          // 归档完就把这个项目的 Git 提交拉进来——「归档完一条 Git 记录都没有」的正解
          let git = { added: 0, repos: 0, scanned: 0 }
          try { git = syncGit(p) } catch { /* 仓库异常不该挡住归档 */ }
          return send(res, 200, { ok: true, entry, gitAdded: git.added, repos: git.repos })
        }
        if (req.method === 'POST' && path === '/unassigned/dismiss') {
          const body = await readBody(req)
          const sessionId = String(body.sessionId ?? '')
          const n = store.unassigned.length
          store.unassigned = store.unassigned.filter((u) => u.sessionId !== sessionId)
          if (store.unassigned.length === n) return send(res, 404, { ok: false, error: '该会话不在未归档箱里' })
          save()
          return send(res, 200, { ok: true })
        }
        return send(res, 404, { ok: false, error: 'not found' })
      } catch (e) {
        return send(res, 400, { ok: false, error: String(e instanceof Error ? e.message : e) })
      }
    },
  }), name + ': api')

  ctx.logger?.info?.('[' + name + '] 项目面板已启动（API: ' + API_PREFIX + '，存储: ' + storeFile + '）')
}
