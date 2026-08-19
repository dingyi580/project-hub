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
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import type { IncomingMessage, ServerResponse } from 'node:http'
import z from 'schemastery'

// ═══ 数据模型 ═══

export type ProjectStatus = 'idea' | 'active' | 'paused' | 'done'

export interface ProgressEntry {
  id: string
  at: string // ISO
  kind: 'manual' | 'auto-archive'
  source?: string // 来源工作区标题/路径
  sessionId?: string
  text: string
}

export interface Project {
  id: string // PH-<序号>
  name: string
  description: string
  status: ProjectStatus
  progress: number // 0-100
  workspaces: string[] // 绑定的 workspace id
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

const STATUSES: ProjectStatus[] = ['idea', 'active', 'paused', 'done']
const API_PREFIX = '/dsh-project-hub/api'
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
}

export const Config = z.object({
  autoArchive: z.boolean().default(true),
  archiveIntervalHours: z.number().min(1).default(24),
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
    p.updatedAt = nowIso()
    save()
    return p
  }

  function addLog(id: string, text: string, kind: ProgressEntry['kind'] = 'manual', source?: string, sessionId?: string): ProgressEntry {
    const p = findProject(id)
    const entry: ProgressEntry = {
      id: 'E' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      at: nowIso(),
      kind,
      source,
      sessionId,
      text: String(text ?? '').trim(),
    }
    if (!entry.text) throw new Error('动态内容不能为空')
    p.log.push(entry)
    p.updatedAt = entry.at
    save()
    return entry
  }

  // ─── 工具层（对话内可用）───

  const jsonOut = {
    schema: { type: 'json', description: 'JSON 结果' } as const,
    render: (_a: unknown, value: unknown) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] as Array<{ type: 'text'; text: string }>,
  }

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
      return createProject(args as { name: string; description?: string; status?: ProjectStatus; workspaces?: string[] })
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
      return updateProject(id, patch)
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
      return addLog(a.id, a.text)
    },
  })), name + ': tool project_log')

  // ─── 归档 daemon ───

  // 观察面：捕获主模型路由（waterfall 必须 next() 委托）
  let lastRoute: { provider: string; model: string } | null = null
  ctx.on('llm/stream', (options: { provider: string; model: string }, next: () => unknown) => {
    lastRoute = { provider: options.provider, model: options.model }
    return next()
  })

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

  async function runArchive(force = false): Promise<{ archived: number; unassigned: number; skipped: boolean }> {
    const intervalMs = config.archiveIntervalHours * 3600 * 1000
    const lastAt = store.meta.lastArchiveAt ? Date.parse(store.meta.lastArchiveAt) : 0
    const now = Date.now()
    if (!force && now - lastAt < intervalMs) return { archived: 0, unassigned: 0, skipped: true }
    const since = lastAt || now - intervalMs // 首轮回看一个周期

    let records: Array<{ header: any }> = []
    try {
      records = await ctx.sessionQuery.listSessions()
    } catch (e) {
      ctx.logger?.warn?.('[' + name + '] listSessions 失败', e)
      return { archived: 0, unassigned: 0, skipped: true }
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
    ctx.logger?.info?.('[' + name + '] 归档完成：归档 ' + archived + ' 条，未分配 ' + unassigned.length + ' 条')
    return { archived, unassigned: unassigned.length, skipped: false }
  }

  if (config.autoArchive) {
    ctx.setInterval(() => {
      void runArchive(false).catch((e) => ctx.logger?.warn?.('[' + name + '] 归档异常', e))
    }, ARCHIVE_CHECK_MS)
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
        return send(res, 404, { ok: false, error: 'not found' })
      } catch (e) {
        return send(res, 400, { ok: false, error: String(e instanceof Error ? e.message : e) })
      }
    },
  }), name + ': api')

  ctx.logger?.info?.('[' + name + '] 项目面板已启动（API: ' + API_PREFIX + '，存储: ' + storeFile + '）')
}
