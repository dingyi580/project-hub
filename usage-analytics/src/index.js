import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path'
import { homedir } from 'node:os'

export const name = '@dsh-external/dsh-usage-analytics'
export const inject = ['webServer', 'sessionQuery', 'workspaceRegistry']

const API = '/usage-analytics'
const VERSION = 1
const DAY = 86_400_000
const MAX_DELEGATION_DEPTH = 32  // 委派链上溯的保险丝，防环/防畸形日志
const DEFAULT_SETTINGS = {
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  currency: 'USD',
  retentionDays: 0,
}

function dshHome() { return process.env.DSH_HOME || resolve(homedir(), '.dsh') }
function dataDir() { return resolve(dshHome(), 'usage-analytics') }
function now() { return new Date().toISOString() }
function finite(n, fallback = 0) { return typeof n === 'number' && Number.isFinite(n) ? n : fallback }
function text(v, fallback = '') { return typeof v === 'string' ? v : fallback }
function safeNumber(v) { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0 }
function hash(value) { return createHash('sha256').update(String(value)).digest('hex').slice(0, 16) }
function canonicalPath(value) {
  const raw = text(value).trim()
  if (!raw) return ''
  return resolve(raw)
}
function pathContains(root, child) {
  if (!root || !child) return false
  const rel = relative(root, child)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}
function workspaceId(path) { return 'ws-' + hash(canonicalPath(path)) }
function projectId(workspacePath, rootPath) { return 'project-' + hash(canonicalPath(workspacePath) + '\0' + canonicalPath(rootPath)) }
function defaultProject(workspacePath) {
  const root = canonicalPath(workspacePath) || 'unassigned'
  return { id: projectId(root, root), workspacePath: root, rootPath: root, name: basename(root) || '未命名工作区', source: 'default', enabled: true }
}
function emptyState() {
  return { version: VERSION, settings: { ...DEFAULT_SETTINGS }, pricing: [], projects: [], events: [], meta: { createdAt: now(), updatedAt: now(), lastBackfillAt: null } }
}
function loadJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return fallback }
}
function saveJson(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  const temp = file + '.tmp'
  writeFileSync(temp, JSON.stringify(value, null, 2), 'utf8')
  renameSync(temp, file)
}
function loadEvents(file) {
  const map = new Map()
  try {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue
      try {
        const event = JSON.parse(line)
        if (event && typeof event.id === 'string') map.set(event.id, event)
      } catch { /* ignore one corrupt line and continue */ }
    }
  } catch { /* first run */ }
  return map
}
function appendEvent(file, event) {
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, JSON.stringify(event) + '\n', 'utf8')
}
function compactEvents(file, events) {
  mkdirSync(dirname(file), { recursive: true })
  const temp = file + '.tmp'
  writeFileSync(temp, [...events.values()].map(event => JSON.stringify(event)).join('\n') + (events.size ? '\n' : ''), 'utf8')
  renameSync(temp, file)
}
function parseJsonBody(req) {
  return new Promise(resolveBody => {
    let body = ''
    req.on('data', chunk => { body += String(chunk) ; if (body.length > 2_000_000) body = body.slice(0, 2_000_000) })
    req.on('end', () => { try { resolveBody(JSON.parse(body || '{}')) } catch { resolveBody({}) } })
    req.on('error', () => resolveBody({}))
  })
}
function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}
function response(data, meta = {}) { return { ok: true, data, meta: { schemaVersion: VERSION, generatedAt: now(), ...meta } } }
function errorResponse(message, code = 'BAD_REQUEST') { return { ok: false, error: { code, message }, meta: { schemaVersion: VERSION, generatedAt: now() } } }
function dateParts(ts, timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ts))
    const out = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]))
    return { date: `${out.year}-${out.month}-${out.day}`, hour: Number(out.hour || 0) }
  } catch { return dateParts(ts, 'UTC') }
}
function eventUsage(data) {
  const usage = data?.usage || {}
  const input = safeNumber(usage.inputTokens)
  const output = safeNumber(usage.outputTokens)
  const cacheRead = safeNumber(usage.cacheReadTokens)
  const cacheWrite = safeNumber(usage.cacheWriteTokens)
  const reasoning = safeNumber(usage.reasoningTokens)
  return { inputTokens: input, outputTokens: output, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite, reasoningTokens: reasoning, totalTokens: input + output + cacheRead + cacheWrite + reasoning }
}
function routeFrom(data, fallback) {
  const source = data?.message?.source
  if (source?.kind === 'model') return { vendor: text(source.provider, fallback?.vendor || 'unknown'), model: text(source.model, fallback?.model || 'unknown') }
  const header = data?.header?.config || data?.config
  return { vendor: text(header?.provider, fallback?.vendor || 'unknown'), model: text(header?.model, fallback?.model || 'unknown') }
}
function chunkHasToken(chunk) {
  if (!chunk || typeof chunk !== 'object') return false
  if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') return Boolean(text(chunk.text))
  if (chunk.type === 'tool-call-delta') return Boolean(text(chunk.argumentsDelta) || text(chunk.name))
  if (chunk.type === 'block-end') return Boolean(chunk.block)
  return false
}
function estimateContext(header) {
  if (!header) return 0
  let n = 0
  try { n += JSON.stringify(header.system || '').length / 4 } catch {}
  try { n += JSON.stringify(header.tools || []).length / 4 } catch {}
  return Math.max(0, Math.round(n))
}
function statusFromReason(reason) {
  const kind = text(reason?.kind)
  if (!kind || kind === 'completed' || kind === 'max-tokens') return 'success'
  if (kind === 'error') return 'error'
  if (kind === 'blocked') return 'blocked'
  if (kind === 'interrupted' || kind === 'aborted') return 'cancelled'
  return 'error'
}
function statusIsError(status) { return status !== 'success' }
function priceFor(pricing, vendor, model) {
  const exact = pricing.find(p => p.vendor === vendor && p.model === model && (p.matchType || 'exact') === 'exact')
  if (exact) return exact
  const prefix = pricing.filter(p => p.vendor === vendor && (p.matchType || 'exact') === 'prefix' && model.startsWith(p.model)).sort((a, b) => b.model.length - a.model.length)[0]
  if (prefix) return prefix
  return pricing.find(p => p.vendor === vendor && (!p.model || p.model === '*')) || null
}
function eventCost(event, pricing) {
  const p = priceFor(pricing, event.vendor, event.model)
  if (!p) return { total: 0, known: false, currency: 'USD' }
  const per = key => safeNumber(p[key]) / 1_000_000
  const input = event.inputTokens * per('inputPer1M')
  const cacheRead = event.cacheReadTokens * per('cacheReadPer1M')
  const cacheWrite = event.cacheWriteTokens * per('cacheWritePer1M')
  const output = event.outputTokens * per('outputPer1M')
  const reasoning = event.reasoningTokens * per('reasoningPer1M')
  return { total: input + cacheRead + cacheWrite + output + reasoning, known: true, currency: text(p.currency, 'USD'), input, cacheRead, cacheWrite, output, reasoning }
}

export function apply(ctx) {
  const root = dataDir()
  const settingsFile = resolve(root, 'settings.json')
  const eventsFile = resolve(root, 'events.jsonl')
  const stateFile = resolve(root, 'catalog.json')
  const disk = loadJson(settingsFile, {})
  const catalog = loadJson(stateFile, {})
  const settings = { ...DEFAULT_SETTINGS, ...(disk.settings || {}), ...(catalog.settings || {}) }
  let pricing = Array.isArray(catalog.pricing) ? catalog.pricing : []
  let projects = Array.isArray(catalog.projects) ? catalog.projects : []
  const events = loadEvents(eventsFile)
  const sessions = new Map()
  const headers = new Map()  // sessionId -> 会话日志头，委派链上溯要靠它找父会话
  const lineage = new Map()  // sessionId -> 解析出的归账谱系（见 lineageOf）
  let backfillRunning = false
  let backfillPromise = null
  let backfillStatus = { listed: 0, read: 0, failed: 0, lastError: null, lastAt: null }

  const log = (...args) => ctx.logger?.info?.('[' + name + ']', ...args)
  const saveCatalog = () => saveJson(stateFile, { version: VERSION, settings, pricing, projects, meta: { updatedAt: now() } })
  let workspaceListCache = null
  let workspaceListCacheVersion = 0
  const workspaceList = () => {
    const currentVersion = events.size
    if (workspaceListCache && workspaceListCacheVersion === currentVersion) return workspaceListCache
    const list = []
    try {
      for (const w of ctx.workspaceRegistry?.list?.() || []) {
        const path = canonicalPath(w.path)
        if (path) list.push({ id: String(w.id || workspaceId(path)), path, title: text(w.title, basename(path) || path) })
      }
    } catch { /* official workspace registry is unavailable during very early boot */ }
    for (const event of events.values()) {
      const path = canonicalPath(event.workspacePath)
      if (path && !list.some(w => pathContains(w.path, path))) list.push({ id: workspaceId(path), path, title: basename(path) || path })
    }
    workspaceListCache = list
    workspaceListCacheVersion = currentVersion
    return list
  }
  const resolveWorkspace = cwd => {
    const path = canonicalPath(cwd)
    const list = workspaceList().filter(w => pathContains(w.path, path)).sort((a, b) => b.path.length - a.path.length)
    if (list[0]) return list[0]
    return { id: workspaceId(path || 'unassigned'), path: path || 'unassigned', title: basename(path) || '未归属工作区' }
  }
  const resolveProject = (workspacePath, workspace) => {
    const path = canonicalPath(workspacePath) || workspace.path
    const candidates = projects.filter(p => p.enabled !== false && canonicalPath(p.workspacePath) === canonicalPath(workspace.path) && pathContains(canonicalPath(p.rootPath) || canonicalPath(p.workspacePath), path)).sort((a, b) => canonicalPath(b.rootPath).length - canonicalPath(a.rootPath).length)
    if (candidates[0]) return { id: candidates[0].id, name: candidates[0].name, rootPath: candidates[0].rootPath, source: candidates[0].source || 'mapping' }
    const fallback = defaultProject(workspace.path)
    return { id: fallback.id, name: fallback.name, rootPath: fallback.rootPath, source: 'default' }
  }
  const decorate = event => {
    const workspace = resolveWorkspace(event.cwd || event.workspacePath)
    const project = resolveProject(event.cwd || event.workspacePath, workspace)
    return { ...event, workspaceId: workspace.id, workspacePath: workspace.path, workspaceName: workspace.title, projectId: project.id, projectName: project.name, projectRootPath: project.rootPath, projectSource: project.source }
  }

  function addEvent(event) {
    const previous = events.get(event.id)
    events.set(event.id, event)
    decoratedCache.delete(event.id)
    if (!previous) appendEvent(eventsFile, event)
    else if (JSON.stringify(previous) !== JSON.stringify(event)) appendEvent(eventsFile, event)
  }
  function sessionState(sessionId, header) {
    let state = sessions.get(sessionId)
    if (!state) {
      state = { header, route: { vendor: 'unknown', model: 'unknown' }, contextPeak: 0, contextWindow: 0, steps: new Map(), turns: new Map() }
      sessions.set(sessionId, state)
    } else if (header) state.header = header
    if (header?.id) headers.set(String(header.id), header)
    return state
  }
  /**
   * 一次子代理调用的账要记在发起它的那个对话上，而不是记成一个独立会话：
   * 会话日志头里 `parentSession` + `origin: 'subagent'` 描述了委派链（可多层嵌套，
   * `delegationDepth` 是层数），沿着它上溯到 depth 0 的根会话，用根会话的 cwd 归账。
   * 事件自己的 `sessionId` / `vendor` / `model` 原样保留——归属和模型是两个正交维度，
   * 所以同一个会话下父代理和子代理用的不同模型仍然各算各的。
   * 拿不到父（父日志已删、或事件早于父被读入）时退回自己，宁可少归并也不错归。
   */
  function lineageOf(sessionId, header) {
    const cached = lineage.get(sessionId)
    if (cached && cached.resolved) return cached
    const own = header || headers.get(sessionId)
    const chain = []
    let cursor = sessionId
    let cursorHeader = own
    let resolved = true
    while (cursorHeader?.parentSession) {
      const parentId = String(cursorHeader.parentSession)
      if (chain.includes(parentId) || chain.length >= MAX_DELEGATION_DEPTH) { resolved = false; break }
      chain.push(parentId)
      const parentHeader = headers.get(parentId) || sessions.get(parentId)?.header
      if (!parentHeader) { cursor = parentId; cursorHeader = undefined; resolved = false; break }
      cursor = parentId
      cursorHeader = parentHeader
    }
    const rootHeader = headers.get(cursor) || (cursor === sessionId ? own : undefined)
    const value = {
      resolved,
      rootSessionId: cursor,
      parentSessionId: own?.parentSession ? String(own.parentSession) : null,
      delegationDepth: finite(own?.delegationDepth, chain.length),
      origin: text(own?.origin, 'user'),
      rootCwd: canonicalPath(rootHeader?.cwd) || canonicalPath(own?.cwd) || 'unassigned',
    }
    lineage.set(sessionId, value)
    return value
  }
  function routeForStep(state, step) { return step?.route || state.route || { vendor: 'unknown', model: 'unknown' } }
  function baseEvent(sessionId, header, time, route, step, state, usage, status, id) {
    const family = lineageOf(sessionId, header || state?.header)
    const workspacePath = family.rootCwd
    const durationMs = Math.max(0, Math.round(finite(step?.endAt, time) - finite(step?.startAt, time)))
    const firstTokenAt = finite(step?.firstTokenAt, 0)
    const output = usage.outputTokens
    const speed = output > 0 && durationMs > 0 ? output / (durationMs / 1000) : null
    return {
      id, sessionId, ts: finite(time, Date.now()), cwd: workspacePath, workspacePath, vendor: text(route.vendor, 'unknown'), model: text(route.model, 'unknown'),
      rootSessionId: family.rootSessionId, parentSessionId: family.parentSessionId, delegationDepth: family.delegationDepth, origin: family.origin,
      inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, cacheReadTokens: usage.cacheReadTokens, cacheWriteTokens: usage.cacheWriteTokens, reasoningTokens: usage.reasoningTokens, totalTokens: usage.totalTokens,
      calls: 1, status, durationMs, ttftMs: firstTokenAt && finite(step?.startAt) ? Math.max(0, firstTokenAt - step.startAt) : null, tokensPerSec: speed,
      contextPeakTokens: Math.max(finite(step?.contextPeak), finite(state.contextPeak)), contextWindowTokens: Math.max(finite(step?.contextWindow), finite(state.contextWindow)),
      turn: finite(step?.turn), step: finite(step?.step), source: 'session-log', recordedAt: new Date(finite(time, Date.now())).toISOString(),
    }
  }
  function ingestEvent(sessionId, header, event, persist = true) {
    const state = sessionState(sessionId, header)
    const data = event?.data || {}
    if (event.type === 'request/context') {
      state.route = { vendor: text(data.provider, 'unknown'), model: text(data.model, 'unknown') }
      state.contextWindow = safeNumber(data.contextWindow)
      return
    }
    if (event.type === 'request/header') {
      state.route = routeFrom({ header: data.header }, state.route)
      state.contextPeak = Math.max(state.contextPeak, estimateContext(data.header))
      return
    }
    if (event.type === 'turn/end') {
      state.turns.set(finite(data.turn), data.reason)
      const reasonStatus = statusFromReason(data.reason)
      if (reasonStatus !== 'success') {
        for (const step of state.steps.values()) {
          if (step.turn === finite(data.turn) && !step.assistant) addErrorEvent(sessionId, header, step, state, reasonStatus, event.time, persist)
        }
      }
      return
    }
    if (event.type === 'step/start') {
      const key = `${finite(data.turn)}:${finite(data.step)}`
      state.steps.set(key, { turn: finite(data.turn), step: finite(data.step), startAt: event.time, route: { ...state.route }, contextPeak: state.contextPeak, contextWindow: state.contextWindow, assistant: false, firstTokenAt: 0 })
      return
    }
    if (event.type === 'assistant/chunk') {
      const key = `${finite(data.turn)}:${finite(data.step)}`
      const step = state.steps.get(key)
      if (step && !step.firstTokenAt && chunkHasToken(data.chunk)) step.firstTokenAt = event.time
      if (step && data.chunk?.type === 'usage') step.usage = eventUsage({ usage: data.chunk.usage })
      return
    }
    if (event.type === 'assistant/message') {
      const key = `${finite(data.turn)}:${finite(data.step)}`
      const step = state.steps.get(key) || { turn: finite(data.turn), step: finite(data.step), startAt: event.time, route: { ...state.route }, contextPeak: state.contextPeak, contextWindow: state.contextWindow, assistant: false, firstTokenAt: 0 }
      step.assistant = true
      step.endAt = event.time
      const route = routeFrom(data, routeForStep(state, step))
      step.route = route
      const usage = eventUsage(data)
      if (!usage.totalTokens && step.usage) Object.assign(usage, step.usage)
      state.contextPeak = Math.max(state.contextPeak, usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens)
      const id = `${sessionId}:${event.seq}`
      addEvent(baseEvent(sessionId, header, event.time, route, step, state, usage, 'success', id))
      if (persist) return
      return
    }
    if (event.type === 'step/end') {
      const key = `${finite(data.turn)}:${finite(data.step)}`
      const step = state.steps.get(key) || { turn: finite(data.turn), step: finite(data.step), startAt: event.time, route: { ...state.route }, contextPeak: state.contextPeak, contextWindow: state.contextWindow, assistant: false, firstTokenAt: 0 }
      step.endAt = event.time
      state.steps.set(key, step)
      if (!step.assistant) addErrorEvent(sessionId, header, step, state, statusFromReason(state.turns.get(step.turn)), event.time, persist)
    }
  }
  function addErrorEvent(sessionId, header, step, state, status, time, persist) {
    const id = `${sessionId}:step:${step.turn}:${step.step}:result`
    const event = baseEvent(sessionId, header, time, routeForStep(state, step), step, state, step.usage || eventUsage({}), status, id)
    event.error = status
    addEvent(event)
    return event
  }
  function ingestSession(sessionId, header, rawEvents, persist = true) {
    const state = sessionState(sessionId, header)
    state.steps.clear(); state.turns.clear(); state.contextPeak = 0; state.contextWindow = 0
    for (const event of rawEvents || []) ingestEvent(sessionId, header, event, persist)
    state.header = header
  }
  async function backfill() {
    if (backfillRunning) return backfillPromise
    backfillRunning = true
    backfillPromise = (async () => {
      try {
        const records = await ctx.sessionQuery.listSessions()
        backfillStatus = { listed: Array.isArray(records) ? records.length : 0, read: 0, failed: 0, lastError: null, lastAt: now() }
        // 先把全部会话头收齐再开始归账：列表顺序不保证父先于子，
        // 子代理若在父之前被 ingest 就上溯不到根，会错记成一个独立会话。
        for (const record of records || []) {
          const header = record?.header
          if (header?.id) headers.set(String(header.id), header)
        }
        lineage.clear()
        for (const record of records || []) {
          const header = record?.header
          if (!header?.id) continue
          try {
            const snapshot = await ctx.sessionQuery.readSession(String(header.id))
            ingestSession(String(header.id), snapshot.session || header, snapshot.events || [], true)
            backfillStatus.read += 1
          } catch (error) { backfillStatus.failed += 1; backfillStatus.lastError = String(error); ctx.logger?.warn?.('[' + name + '] session backfill skipped', String(error)) }
        }
        compactEvents(eventsFile, events)
        saveCatalog()
        log('历史会话回填完成：' + events.size + ' 条模型调用')
      } finally { backfillRunning = false; backfillPromise = null }
    })()
    return backfillPromise
  }

  const metrics = list => {
    const out = { calls: 0, errors: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 0, cost: 0, costInput: 0, costOutput: 0, costCacheRead: 0, costCacheWrite: 0, costReasoning: 0, pricedCalls: 0, durationMs: 0, ttftMs: 0, ttftCount: 0, speed: 0, speedCount: 0, contextPeakTokens: 0, contextWindowTokens: 0 }
    for (const raw of list) {
      const e = decorate(raw)
      const c = eventCost(e, pricing)
      out.calls += 1; out.errors += statusIsError(e.status) ? 1 : 0
      out.inputTokens += safeNumber(e.inputTokens); out.outputTokens += safeNumber(e.outputTokens); out.cacheReadTokens += safeNumber(e.cacheReadTokens); out.cacheWriteTokens += safeNumber(e.cacheWriteTokens); out.reasoningTokens += safeNumber(e.reasoningTokens); out.totalTokens += safeNumber(e.totalTokens)
      out.cost += c.total; out.costInput += safeNumber(c.input); out.costOutput += safeNumber(c.output); out.costCacheRead += safeNumber(c.cacheRead); out.costCacheWrite += safeNumber(c.cacheWrite); out.costReasoning += safeNumber(c.reasoning); out.pricedCalls += c.known ? 1 : 0; out.durationMs += safeNumber(e.durationMs)
      if (e.ttftMs !== null && e.ttftMs !== undefined) { out.ttftMs += safeNumber(e.ttftMs); out.ttftCount += 1 }
      if (e.tokensPerSec !== null && e.tokensPerSec !== undefined) { out.speed += safeNumber(e.tokensPerSec); out.speedCount += 1 }
      out.contextPeakTokens = Math.max(out.contextPeakTokens, safeNumber(e.contextPeakTokens)); out.contextWindowTokens = Math.max(out.contextWindowTokens, safeNumber(e.contextWindowTokens))
    }
    return { ...out, errorRate: out.calls ? out.errors / out.calls : 0, avgTtftMs: out.ttftCount ? out.ttftMs / out.ttftCount : null, avgTokensPerSec: out.speedCount ? out.speed / out.speedCount : null, costKnown: out.calls > 0 && out.pricedCalls === out.calls }
  }
  const decoratedCache = new Map()
  const filterEvents = query => {
    const from = query.get('from') ? Date.parse(query.get('from')) : 0
    const to = query.get('to') ? Date.parse(query.get('to')) + DAY : Date.now() + DAY
    const filters = { workspaceId: query.get('workspaceId') || '', projectId: query.get('projectId') || '', vendor: query.get('vendor') || '', model: query.get('model') || '' }
    return [...events.values()].filter(e => e.ts >= from && e.ts < to).map(e => {
      if (!decoratedCache.has(e.id)) decoratedCache.set(e.id, decorate(e))
      return decoratedCache.get(e.id)
    }).filter(e => (!filters.workspaceId || e.workspaceId === filters.workspaceId) && (!filters.projectId || e.projectId === filters.projectId) && (!filters.vendor || e.vendor === filters.vendor) && (!filters.model || e.model === filters.model))
  }
  const valueFor = (event, dimension, timezone) => {
    const parts = dateParts(event.ts, timezone || settings.timezone)
    if (dimension === 'date') return parts.date
    if (dimension === 'hour') return `${parts.date} ${String(parts.hour).padStart(2, '0')}:00`
    if (dimension === 'workspace') return event.workspaceName || event.workspacePath
    if (dimension === 'workspaceId') return event.workspaceId
    if (dimension === 'project') return event.projectName || event.projectId
    if (dimension === 'projectId') return event.projectId
    if (dimension === 'vendor') return event.vendor
    if (dimension === 'model') return event.model
    // 会话维度按根会话归账：子代理的调用落在发起它的那个对话上。
    // 老事件没有 rootSessionId，退回 sessionId（那时子代理本就自成一档）。
    if (dimension === 'session') return event.rootSessionId || event.sessionId
    // 同一个会话内区分"主代理花的"和"子代理花的"，与 model 维度可叠加。
    if (dimension === 'agent') return event.origin === 'subagent' || finite(event.delegationDepth) > 0 ? 'subagent' : 'user'
    return 'all'
  }
  function aggregateRows(list, dimensions, timezone) {
    const map = new Map()
    for (const event of list) {
      const keyParts = dimensions.map(d => valueFor(event, d, timezone))
      const key = keyParts.join('\u0000') || 'all'
      if (!map.has(key)) map.set(key, { key, dimensions: Object.fromEntries(dimensions.map((d, i) => [d, keyParts[i]])), items: [] })
      map.get(key).items.push(event)
    }
    return [...map.values()].map(row => ({ ...row.dimensions, metrics: metrics(row.items) })).sort((a, b) => String(a.date || a.vendor || a.model || '').localeCompare(String(b.date || b.vendor || b.model || '')))
  }
  function hierarchy(list, timezone) {
    const levels = ['date', 'workspace', 'project', 'vendor', 'model']
    const build = (items, depth) => {
      const rows = aggregateRows(items, [levels[depth]], timezone)
      return rows.map(row => {
        const childValue = row[levels[depth]]
        const childrenItems = items.filter(e => valueFor(e, levels[depth], timezone) === childValue)
        return { level: levels[depth], key: childValue, label: childValue, metrics: row.metrics, children: depth + 1 < levels.length ? build(childrenItems, depth + 1) : [] }
      })
    }
    return build(list, 0)
  }
  function csv(list, timezone) {
    const header = ['date', 'hour', 'workspace', 'workspacePath', 'project', 'projectRootPath', 'vendor', 'model', 'status', 'calls', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens', 'totalTokens', 'estimatedCost', 'currency', 'durationMs', 'ttftMs', 'tokensPerSec', 'contextPeakTokens', 'contextWindowTokens']
    const esc = value => { const s = String(value ?? ''); return /^[=+\-@]/.test(s) ? "'" + s : (/[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s) }
    const lines = [header.join(',')]
    for (const e of list) {
      const p = dateParts(e.ts, timezone || settings.timezone); const c = eventCost(e, pricing)
      lines.push([p.date, p.hour, e.workspaceName, e.workspacePath, e.projectName, e.projectRootPath, e.vendor, e.model, e.status, 1, e.inputTokens, e.outputTokens, e.cacheReadTokens, e.cacheWriteTokens, e.reasoningTokens, e.totalTokens, c.total, c.currency, e.durationMs, e.ttftMs ?? '', e.tokensPerSec ?? '', e.contextPeakTokens, e.contextWindowTokens].map(esc).join(','))
    }
    return '\ufeff' + lines.join('\n') + '\n'
  }

  function catalogProjects() {
    const result = [...projects]
    for (const w of workspaceList()) if (!result.some(p => canonicalPath(p.workspacePath) === w.path && canonicalPath(p.rootPath) === w.path)) result.push(defaultProject(w.path))
    return result
  }
  function refreshFromRequest() {
    const list = workspaceList()
    return list
  }
  async function handle(req, res) {
    if (req.method === 'OPTIONS') return json(res, 204, '')
    const url = new URL(req.url || '/', 'http://localhost')
    const path = url.pathname.slice(API.length) || '/'
    try {
      if (req.method === 'GET' && path === '/health') return json(res, 200, response({ status: 'ok', collecting: true, events: events.size, workspaces: workspaceList().length, pricing: pricing.length, backfillRunning, backfill: backfillStatus, storage: { directory: root, eventsFile } }))
      if (req.method === 'GET' && path === '/settings') return json(res, 200, response(settings))
      if (req.method === 'PUT' && path === '/settings') { Object.assign(settings, await parseJsonBody(req)); saveCatalog(); return json(res, 200, response(settings)) }
      if (req.method === 'GET' && path === '/workspaces') return json(res, 200, response(refreshFromRequest()))
      if (req.method === 'GET' && path === '/projects') return json(res, 200, response(catalogProjects()))
      if (req.method === 'POST' && path === '/projects') {
        const body = await parseJsonBody(req); const ws = canonicalPath(body.workspacePath); const rp = canonicalPath(body.rootPath || ws); if (!ws || !rp || !pathContains(ws, rp)) return json(res, 400, errorResponse('workspacePath/rootPath 必须是有效的层级路径'))
        const project = { id: text(body.id) || projectId(ws, rp), workspacePath: ws, rootPath: rp, name: text(body.name).trim() || basename(rp) || '未命名项目', source: 'user', enabled: body.enabled !== false, createdAt: now(), updatedAt: now() }
        projects = [...projects.filter(p => p.id !== project.id), project]; saveCatalog(); return json(res, 200, response(project))
      }
      if (req.method === 'DELETE' && path === '/projects') { const body = await parseJsonBody(req); projects = projects.filter(p => p.id !== text(body.id)); saveCatalog(); return json(res, 200, response({ deleted: true })) }
      if (req.method === 'GET' && path === '/pricing') return json(res, 200, response(pricing))
      if (req.method === 'POST' && path === '/pricing') { const body = await parseJsonBody(req); const p = { id: text(body.id) || 'price-' + hash(text(body.vendor) + '\0' + text(body.model) + Date.now()), vendor: text(body.vendor).trim(), model: text(body.model).trim() || '*', matchType: body.matchType === 'prefix' ? 'prefix' : 'exact', currency: text(body.currency, settings.currency), inputPer1M: safeNumber(body.inputPer1M), outputPer1M: safeNumber(body.outputPer1M), cacheReadPer1M: safeNumber(body.cacheReadPer1M), cacheWritePer1M: safeNumber(body.cacheWritePer1M), reasoningPer1M: safeNumber(body.reasoningPer1M), updatedAt: now() }; if (!p.vendor) return json(res, 400, errorResponse('vendor 不能为空')); pricing = [...pricing.filter(x => x.id !== p.id), p]; saveCatalog(); return json(res, 200, response(p)) }
      if (req.method === 'DELETE' && path === '/pricing') { const body = await parseJsonBody(req); pricing = pricing.filter(p => p.id !== text(body.id)); saveCatalog(); return json(res, 200, response({ deleted: true })) }
      if (req.method === 'POST' && path === '/rebuild') { void backfill(); return json(res, 202, response({ started: true })) }
      if (req.method === 'GET' && path === '/overview') { 
        const list = filterEvents(url.searchParams)
        const timezone = url.searchParams.get('tz') || settings.timezone
        const totals = metrics(list)
        const groupByParam = url.searchParams.get('groupBy') || ''
        const rows = groupByParam ? aggregateRows(list, groupByParam.split(',').filter(Boolean), timezone) : []
        const workspaceTotals = aggregateRows(list, ['workspace'], timezone)
        const vendorTotals = aggregateRows(list, ['vendor'], timezone)
        const workspaceModelTotals = aggregateRows(list, ['workspace', 'model'], timezone)
        return json(res, 200, response({ totals, rows, workspaceTotals, vendorTotals, workspaceModelTotals }))
      }
      if (req.method === 'GET' && path === '/hierarchy') { const list = filterEvents(url.searchParams); return json(res, 200, response({ totals: metrics(list), tree: hierarchy(list, url.searchParams.get('tz') || settings.timezone) })) }
      if (req.method === 'GET' && path === '/timeseries') { const list = filterEvents(url.searchParams); const bucket = url.searchParams.get('bucket') === 'hour' ? 'hour' : 'date'; return json(res, 200, response({ bucket, rows: aggregateRows(list, [bucket], url.searchParams.get('tz') || settings.timezone) })) }
      if (req.method === 'GET' && path === '/heatmap') { const list = filterEvents(url.searchParams); const metric = ['calls', 'totalTokens', 'cost', 'errors'].includes(url.searchParams.get('metric')) ? url.searchParams.get('metric') : 'calls'; const rows = aggregateRows(list, ['date'], url.searchParams.get('tz') || settings.timezone).map(r => ({ date: r.date, value: r.metrics[metric] || 0, metrics: r.metrics })); return json(res, 200, response({ metric, days: rows })) }
      if (req.method === 'GET' && path === '/export.csv') { const list = filterEvents(url.searchParams); const body = csv(list, url.searchParams.get('tz') || settings.timezone); res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="dsh-usage-analytics.csv"' }); res.end(body); return }
      return json(res, 404, errorResponse('not found', 'NOT_FOUND'))
    } catch (error) { ctx.logger?.warn?.('[' + name + '] route error', error); return json(res, 400, errorResponse(String(error?.message || error))) }
  }

  mkdirSync(root, { recursive: true })
  saveCatalog()
  ctx.on('session/event', (session, event) => {
    try { ingestEvent(String(session.id), session.header, event, true) } catch (error) { ctx.logger?.warn?.('[' + name + '] live event skipped', error) }
  })
  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: API, handler: handle }), name + ': api')
  void backfill().catch(error => ctx.logger?.warn?.('[' + name + '] backfill failed', error))
  log('独立用量分析已启动；存储：' + root)
}
