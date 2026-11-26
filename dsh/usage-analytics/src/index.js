import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path'
import { createRequire } from 'node:module'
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

/**
 * 读 DSH 的 settings.yaml，取出「供应商 → baseURL / 模型清单」。
 * 供应商名（anew / frost-fox-gpt 这种）光看名字认不出是哪家，必须把 URL 带出来。
 * 优先用宿主进程里的 js-yaml；解析不到就退回只认缩进的窄扫描，绝不因此抛错。
 */
function readProviderCatalog() {
  const file = resolve(dshHome(), 'settings.yaml')
  let raw = ''
  try { raw = readFileSync(file, 'utf8') } catch { return [] }
  const doc = parseYamlLoose(raw)
  const out = []
  for (const section of Object.values(doc || {})) {
    const providers = section && typeof section === 'object' ? section.providers : null
    if (!providers || typeof providers !== 'object') continue
    for (const [id, cfg] of Object.entries(providers)) {
      const conf = cfg && typeof cfg === 'object' ? cfg : {}
      const models = Array.isArray(conf.models)
        ? conf.models.map(m => text(m?.id) || text(m?.name)).filter(Boolean)
        : []
      out.push({ id, displayName: text(conf.displayName) || id, baseURL: text(conf.baseURL), api: text(conf.api), apiKeyEnv: text(conf.apiKeyEnv), models })
    }
  }
  return out
}

function parseYamlLoose(raw) {
  try {
    const req = createRequire(import.meta.url)
    const bases = [resolve(dshHome(), 'profiles', 'web'), process.cwd(), dirname(process.execPath)]
    const path = req.resolve('js-yaml', { paths: bases })
    return req(path).load(raw) || {}
  } catch { /* 宿主没暴露 js-yaml，退回窄扫描 */ }
  return scanProvidersByIndent(raw)
}

/**
 * 只认 `providers:` 那一段的缩进扫描：够用且不引依赖。
 * 认三样东西——供应商名、baseURL/displayName/api、models 列表里的 id。
 */
function scanProvidersByIndent(raw) {
  const providers = {}
  const lines = String(raw).split('\n')
  let inProviders = false
  let baseIndent = 0
  let current = null
  let inModels = false
  const indentOf = l => l.length - l.trimStart().length
  for (const line of lines) {
    if (!line.trim() || /^\s*#/.test(line)) continue
    const indent = indentOf(line)
    const body = line.trim()
    if (/^providers:\s*$/.test(body)) { inProviders = true; baseIndent = indent; current = null; inModels = false; continue }
    if (!inProviders) continue
    if (indent <= baseIndent) { inProviders = false; current = null; inModels = false; continue }
    const key = /^([A-Za-z0-9_.\-]+):\s*(.*)$/.exec(body)
    if (key && indent === baseIndent + 2) {
      current = key[1]
      providers[current] = { models: [] }
      inModels = false
      continue
    }
    if (!current) continue
    if (key && /^models$/.test(key[1]) && !key[2]) { inModels = true; continue }
    if (key && key[2]) {
      if (['baseURL', 'displayName', 'api'].includes(key[1])) providers[current][key[1]] = key[2].replace(/^["']|["']$/g, '')
      if (!inModels) continue
    }
    const modelId = /^-\s*id:\s*(.+)$/.exec(body)
    if (inModels && modelId) providers[current].models.push({ id: modelId[1].replace(/^["']|["']$/g, '') })
  }
  return { _scanned: { providers } }
}

/**
 * 事件里出现过、但 settings.yaml 里查不到的供应商，用这张表补一个可辨认的出处。
 * 只收官方直连、名字本身就指明了厂商的那些；补出来的一律标 inferred，
 * 前端要显示成「推测」——猜错了比没有更坑。
 */
const WELL_KNOWN_HOSTS = {
  'deepseek': 'https://api.deepseek.com',
  'deepseek-official': 'https://api.deepseek.com',
  'moonshot': 'https://api.moonshot.cn/v1',
  'kimi-coding': 'https://api.moonshot.cn/v1',
  'openai': 'https://api.openai.com/v1',
  'anthropic': 'https://api.anthropic.com',
  'zhipu': 'https://open.bigmodel.cn/api/paas/v4',
  'minimax': 'https://api.minimax.chat/v1',
  'stepfun': 'https://api.stepfun.com/v1',
  'siliconflow': 'https://api.siliconflow.cn/v1',
  'openrouter': 'https://openrouter.ai/api/v1',
  'xai': 'https://api.x.ai/v1',
  'aliyun-coding': 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  'qwen-token-plan': 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
}

function hostOf(url) {
  const u = text(url).trim()
  if (!u) return ''
  try { return new URL(u).host } catch { return u.replace(/^https?:\/\//, '').split('/')[0] }
}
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
/**
 * 归一化一条外部上报的事件（来自 DSH 之外的采集器，例如 Claude Code 订阅侧）。
 * 只做类型收敛与必填校验，不改语义：外部采集器负责保证 id 全局唯一且已去重。
 * 未知字段原样保留（如 accountUuid 等归属信息），下游聚合按需取用。
 */
const PAREN_EFFORT_RE = /\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$/i
const DELIM_EFFORT_RE = /[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)$/i
const HYPHEN_EFFORT_RE = /(?:-tiered)?-(?:minimal|low|medium|high|xhigh|x-high|extra-high)(?:-fast)?$/i
const MAX_EFFORT_FAMILY_RE = /^(?:[a-z0-9_.-]+\/+)?(?:swe-\d|claude-|gpt-|gemini-|codex-|o\d|glm-5)/i
const REASONING_TOGGLE_RE = /^(?:[a-z0-9_.-]+\/+)?(?:claude-|gemini-|gpt-|grok-|deepseek-|glm-)/i
const AGY_MODEL_MAP = {
  'orchestrator': 'Gemini 4 Carbon',
  'orchestrator (carbon)': 'Gemini 4 Carbon',
  'orchestrator (argon)': 'Gemini 4 Argon',
  'orchestrator (neon)': 'Gemini 4 Neon',
  'orchestrator (hydrogen)': 'Gemini 4 Hydrogen',
  'gemini-pro-orchestrator': 'Gemini 4 Carbon',
  'gemini-pro-orchestrator-carbon': 'Gemini 4 Carbon',
  'gemini-pro-orchestrator-g1-pro': 'Gemini 4 Argon',
  'gemini-pro-orchestrator-argon': 'Gemini 4 Argon',
  'gemini-pro-orchestrator-neon': 'Gemini 4 Neon',
  'gemini-pro-orchestrator-hydrogen': 'Gemini 4 Hydrogen',
  'gemini-3.5-flash-lite': 'Gemini 3.8 Flash',
  'gemini-flash-worker-agy': 'Gemini 3.8 Flash',
  'flash_lite': 'Gemini 3.8 Flash',
  'flash': 'Gemini 3.8 Flash',
}
const ZCODE_CANON_MAP = {
  'glm-5.3': 'GLM-5.3',
  'glm-5.3-flash': 'GLM-5.3-Flash',
  'glm-5.4': 'GLM-5.4',
}

function normalizeModelName(rawModel, rawVendor = '') {
  let s = text(rawModel).trim()
  if (!s) return ''
  const vLow = text(rawVendor).trim().toLowerCase()
  if (vLow === 'antigravity') {
    const low0 = s.toLowerCase()
    if (AGY_MODEL_MAP[low0]) return AGY_MODEL_MAP[low0]
    const mOrch = /^orchestrator\s*\(\s*([a-z0-9.\s-]+?)\s*\)$/i.exec(s)
    if (mOrch) {
      const inner = mOrch[1].trim().toLowerCase()
      if (['carbon', 'argon', 'neon', 'hydrogen'].includes(inner)) {
        return 'Gemini 4 ' + inner[0].toUpperCase() + inner.slice(1)
      }
    }
  }
  s = s.replace(PAREN_EFFORT_RE, '').trim()
  s = s.replace(DELIM_EFFORT_RE, '').trim()
  while (s) {
    let next = s.replace(HYPHEN_EFFORT_RE, '').trim()
    if (MAX_EFFORT_FAMILY_RE.test(next)) next = next.replace(/-max(?:-fast)?$/i, '').trim()
    if (REASONING_TOGGLE_RE.test(next)) next = next.replace(/-(?:thinking|non-thinking|reasoning|non-reasoning)$/i, '').trim()
    if (next === s) break
    s = next
  }
  if (vLow === 'antigravity' && AGY_MODEL_MAP[s.toLowerCase()]) return AGY_MODEL_MAP[s.toLowerCase()]
  if (vLow === 'zcode' && ZCODE_CANON_MAP[s.toLowerCase()]) return ZCODE_CANON_MAP[s.toLowerCase()]
  return s
}

function normalizeExternalEvent(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = text(raw.id).trim()
  const ts = Number(raw.ts)
  if (!id || !Number.isFinite(ts) || ts <= 0) return null
  const vendor = text(raw.vendor).trim()
  const model = normalizeModelName(raw.model, vendor)
  // 全链路入口防线：拒绝无供应商/无模型、unknown 或异常脏模型名进入账本
  if (!vendor || vendor.toLowerCase() === 'unknown') return null
  if (!model || model.toLowerCase() === 'unknown' || model.length > 80 || model.toLowerCase().includes('comment on this')) return null
  const inputTokens = safeNumber(raw.inputTokens)
  const outputTokens = safeNumber(raw.outputTokens)
  const cacheReadTokens = safeNumber(raw.cacheReadTokens)
  const cacheWriteTokens = safeNumber(raw.cacheWriteTokens)
  const reasoningTokens = safeNumber(raw.reasoningTokens)
  const cwd = canonicalPath(raw.cwd || raw.workspacePath) || ''
  const sessionId = text(raw.sessionId) || id
  const status = ['success', 'error', 'blocked', 'cancelled'].includes(raw.status) ? raw.status : 'success'
  return {
    ...raw,
    id,
    sessionId,
    ts,
    cwd,
    workspacePath: canonicalPath(raw.workspacePath) || cwd,
    vendor,
    model,
    rootSessionId: text(raw.rootSessionId) || sessionId,
    parentSessionId: text(raw.parentSessionId),
    delegationDepth: safeNumber(raw.delegationDepth),
    origin: text(raw.origin, 'main') || 'main',
    inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens,
    totalTokens: safeNumber(raw.totalTokens) || (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens + reasoningTokens),
    calls: safeNumber(raw.calls) || 1,
    status,
    durationMs: safeNumber(raw.durationMs),
    ttftMs: safeNumber(raw.ttftMs),
    tokensPerSec: safeNumber(raw.tokensPerSec),
    contextPeakTokens: safeNumber(raw.contextPeakTokens),
    contextWindowTokens: safeNumber(raw.contextWindowTokens),
    turn: safeNumber(raw.turn),
    step: safeNumber(raw.step),
    source: text(raw.source, 'external') || 'external',
    recordedAt: text(raw.recordedAt) || new Date(ts).toISOString(),
  }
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
/** Intl.DateTimeFormat 的构造远比 format 本身贵，按时区缓存；聚合是逐事件调用的热点。 */
const DTF_CACHE = new Map()
function dtf(timezone, withMinute) {
  const tz = timezone || 'UTC'
  const key = tz + (withMinute ? '|m' : '|h')
  let f = DTF_CACHE.get(key)
  if (!f) {
    const opts = { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }
    if (withMinute) opts.minute = '2-digit'
    f = new Intl.DateTimeFormat('en-CA', opts)   // 时区非法时抛出，由调用方回退 UTC
    DTF_CACHE.set(key, f)
  }
  return f
}
const DATE_PARTS_CACHE = new Map()
function dateParts(ts, timezone) {
  const ck = ts + '|' + (timezone || 'UTC')
  const hit = DATE_PARTS_CACHE.get(ck)
  if (hit) return hit
  const value = dateParts_(ts, timezone)
  if (DATE_PARTS_CACHE.size > 400000) DATE_PARTS_CACHE.clear()
  DATE_PARTS_CACHE.set(ck, value)
  return value
}
function dateParts_(ts, timezone) {
  try {
    const parts = dtf(timezone, false).formatToParts(new Date(ts))
    const out = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]))
    return { date: `${out.year}-${out.month}-${out.day}`, hour: Number(out.hour || 0) }
  } catch { return dateParts_(ts, 'UTC') }
}
/** 事件时刻在给定时区下的「日期 + 当天分钟数」，峰谷时段判定就靠这个。 */
function localStamp(ts, timezone) {
  try {
    const parts = dtf(timezone, true).formatToParts(new Date(ts))
    const out = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]))
    return { date: `${out.year}-${out.month}-${out.day}`, minutes: Number(out.hour || 0) * 60 + Number(out.minute || 0) }
  } catch { return localStamp(ts, 'UTC') }
}

/** 'HH:MM' → 当天分钟数；非法值返回 null。 */
function hhmm(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text(value).trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

/** 归一化一个时段；to <= from 视为跨零点（如 00:30–08:30 之外的 22:00–02:00）。 */
function normWindow(w) {
  const from = hhmm(w?.from)
  const to = hhmm(w?.to)
  if (from === null || to === null) return null
  return { from: text(w.from).trim(), to: text(w.to).trim(), fromMin: from, toMin: to }
}

function windowCovers(win, minutes) {
  if (win.fromMin === win.toMin) return true // 首尾相同 = 全天
  if (win.fromMin < win.toMin) return minutes >= win.fromMin && minutes < win.toMin
  return minutes >= win.fromMin || minutes < win.toMin // 跨零点
}

/**
 * 这条定价在该时刻是否生效。三段判据：起始日期、截止日期（含当天）、每日时段。
 * 全空 = 永久有效，兼容老数据。
 */
function priceValidAt(p, ts, timezone) {
  const from = text(p.effectiveFrom).trim()
  const to = text(p.effectiveTo).trim()
  const windows = Array.isArray(p.windows) ? p.windows.map(normWindow).filter(Boolean) : []
  // 永久有效（无起止日期、无峰谷时段）的定价与时刻无关，直接放行 ——
  // 否则每条定价、每个事件都要走一次 Intl 时间解析，聚合时这是主要开销。
  if (!from && !to && windows.length === 0) return true
  const { date, minutes } = localStamp(ts, timezone)
  if (from && date < from) return false
  if (to && date > to) return false
  if (windows.length === 0) return true
  return windows.some(w => windowCovers(w, minutes))
}

/** 越「具体」的定价越优先：限时段 > 限日期 > 永久。 */
function priceSpecificity(p) {
  const windows = Array.isArray(p.windows) ? p.windows.filter(w => normWindow(w)) : []
  let score = 0
  if (windows.length > 0) score += 4
  if (text(p.effectiveFrom).trim()) score += 2
  if (text(p.effectiveTo).trim()) score += 1
  return score
}

/** 同一档里挑最具体的一条；再平手就取生效日期最新、其次更新时间最新的。 */
function bestPrice(candidates) {
  return candidates.slice().sort((a, b) => (
    priceSpecificity(b) - priceSpecificity(a)
    || text(b.effectiveFrom).localeCompare(text(a.effectiveFrom))
    || text(b.updatedAt).localeCompare(text(a.updatedAt))
  ))[0] || null
}

/**
 * 归一化一条定价记录。时效三件套（起止日期 + 每日时段）全空即永久有效，
 * 老数据不带这些字段也能原样工作。
 */
function normalizePrice(body, existing, defaultCurrency) {
  const base = existing || {}
  const pick = (key, fallback) => (body[key] === undefined ? fallback : body[key])
  const windows = Array.isArray(pick('windows', base.windows))
    ? pick('windows', base.windows).map(normWindow).filter(Boolean).map(w => ({ from: w.from, to: w.to }))
    : []
  const day = value => {
    const v = text(value).trim()
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''
  }
  return {
    id: text(base.id) || text(body.id) || 'price-' + hash(text(body.vendor) + '\0' + text(body.model) + '\0' + text(body.label) + '\0' + now()),
    vendor: text(pick('vendor', base.vendor)).trim(),
    model: text(pick('model', base.model)).trim() || '*',
    matchType: pick('matchType', base.matchType) === 'prefix' ? 'prefix' : 'exact',
    label: text(pick('label', base.label)).trim().slice(0, 40),
    currency: text(pick('currency', base.currency), defaultCurrency),
    inputPer1M: safeNumber(pick('inputPer1M', base.inputPer1M)),
    outputPer1M: safeNumber(pick('outputPer1M', base.outputPer1M)),
    cacheReadPer1M: safeNumber(pick('cacheReadPer1M', base.cacheReadPer1M)),
    cacheWritePer1M: safeNumber(pick('cacheWritePer1M', base.cacheWritePer1M)),
    reasoningPer1M: safeNumber(pick('reasoningPer1M', base.reasoningPer1M)),
    effectiveFrom: day(pick('effectiveFrom', base.effectiveFrom)),
    effectiveTo: day(pick('effectiveTo', base.effectiveTo)),
    windows,
    createdAt: text(base.createdAt) || now(),
    updatedAt: now(),
  }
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
  if (source?.kind === 'model') {
    const v = text(source.provider, fallback?.vendor || 'unknown')
    return { vendor: v, model: normalizeModelName(text(source.model, fallback?.model || 'unknown'), v) || 'unknown' }
  }
  const header = data?.header?.config || data?.config
  const v = text(header?.provider, fallback?.vendor || 'unknown')
  return { vendor: v, model: normalizeModelName(text(header?.model, fallback?.model || 'unknown'), v) || 'unknown' }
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
/**
 * 选价：先按「精确模型 > 前缀 > 供应商通配」分档，同档内只看在该时刻生效的，
 * 再挑最具体的一条。模型会涨价降价、会分峰谷，所以选价必须带时刻。
 */
function priceFor(pricing, vendor, model, ts, timezone) {
  const at = ts ?? Date.now()
  const live = pricing.filter(p => p.vendor === vendor && priceValidAt(p, at, timezone))
  const exact = bestPrice(live.filter(p => p.model === model && (p.matchType || 'exact') === 'exact'))
  if (exact) return exact
  const prefixed = live.filter(p => (p.matchType || 'exact') === 'prefix' && p.model && model.startsWith(p.model))
  if (prefixed.length) {
    const longest = Math.max(...prefixed.map(p => p.model.length))
    const best = bestPrice(prefixed.filter(p => p.model.length === longest))
    if (best) return best
  }
  return bestPrice(live.filter(p => !p.model || p.model === '*'))
}
function eventCost(event, pricing, timezone) {
  const p = priceFor(pricing, event.vendor, event.model, event.ts, timezone)
  if (!p) return { total: 0, known: false, currency: 'USD' }
  const per = key => safeNumber(p[key]) / 1_000_000
  const input = event.inputTokens * per('inputPer1M')
  const cacheRead = event.cacheReadTokens * per('cacheReadPer1M')
  const cacheWrite = event.cacheWriteTokens * per('cacheWritePer1M')
  const output = event.outputTokens * per('outputPer1M')
  const reasoning = event.reasoningTokens * per('reasoningPer1M')
  return { total: input + cacheRead + cacheWrite + output + reasoning, known: true, currency: text(p.currency, 'USD'), input, cacheRead, cacheWrite, output, reasoning, priceId: p.id, priceLabel: text(p.label) }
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
    decoratedCache.clear()      // 工作区集合变了，已缓存的归属可能过期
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
      const vNorm = text(route.vendor, 'unknown')
      const mNorm = normalizeModelName(text(route.model, 'unknown'), vNorm) || 'unknown'
    return {
      id, sessionId, ts: finite(time, Date.now()), cwd: workspacePath, workspacePath, vendor: vNorm, model: mNorm,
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
      const v = text(data.provider, 'unknown')
      state.route = { vendor: v, model: normalizeModelName(text(data.model, 'unknown'), v) || 'unknown' }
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
    const usage = step.usage || eventUsage({})
    let route = routeForStep(state, step)
    // 子代理或未拿到 request/context 的早夭步骤，先尝试沿父会话继承真实路由
    if ((!route?.vendor || route.vendor === 'unknown' || !route?.model || route.model === 'unknown')) {
      const parentId = header?.parentSession || state?.header?.parentSession
      const parentRoute = parentId ? sessions.get(String(parentId))?.route : null
      if (parentRoute?.vendor && parentRoute.vendor !== 'unknown' && parentRoute?.model && parentRoute.model !== 'unknown') {
        route = parentRoute
      }
    }
    // 仍未进入任何模型路由且 0 token 的空失败步不记入账本，避免产生 vendor=unknown / model=unknown 脏数据
    if ((!route?.vendor || route.vendor === 'unknown' || !route?.model || route.model === 'unknown') && !usage.totalTokens) {
      return null
    }
    const id = `${sessionId}:step:${step.turn}:${step.step}:result`
    const event = baseEvent(sessionId, header, time, route, step, state, usage, status, id)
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
      const e = decorated(raw)
      const c = eventCost(e, pricing, settings.timezone)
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
  /** 归属解析（工作区/项目）要对全部工作区做 filter+sort，逐事件重算在层级树里会被放大
      五倍；这里统一走缓存。工作区列表重建时整表失效，见 workspaceList()。 */
  const decorated = raw => {
    let hit = decoratedCache.get(raw.id)
    if (!hit) { hit = decorate(raw); decoratedCache.set(raw.id, hit) }
    return hit
  }
  const filterEvents = query => {
    const from = query.get('from') ? Date.parse(query.get('from')) : 0
    const to = query.get('to') ? Date.parse(query.get('to')) + DAY : Date.now() + DAY
    const filters = { workspaceId: query.get('workspaceId') || '', projectId: query.get('projectId') || '', vendor: query.get('vendor') || '', model: query.get('model') || '' }
    return [...events.values()].filter(e => e.ts >= from && e.ts < to).map(decorated).filter(e => (!filters.workspaceId || e.workspaceId === filters.workspaceId) && (!filters.projectId || e.projectId === filters.projectId) && (!filters.vendor || e.vendor === filters.vendor) && (!filters.model || e.model === filters.model))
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
    // 原实现每层对每个取值都重新全量 filter 一遍，是 O(层 x 取值数 x 事件数)；
    // 这里改成单趟分组后直接递归子集，行为与排序保持不变。
    const SORTED = new Set(['date', 'vendor', 'model'])
    const build = (items, depth) => {
      const level = levels[depth]
      const groups = new Map()
      for (const event of items) {
        const value = valueFor(event, level, timezone)
        let bucket = groups.get(value)
        if (!bucket) { bucket = []; groups.set(value, bucket) }
        bucket.push(event)
      }
      let entries = [...groups.entries()]
      // 原实现只在 date/vendor/model 这几档上真正排到序（其余档比较键恒为空串），此处照旧
      if (SORTED.has(level)) entries = entries.sort((a, b) => String(a[0] ?? '').localeCompare(String(b[0] ?? '')))
      return entries.map(([value, bucket]) => ({
        level, key: value, label: value, metrics: metrics(bucket),
        children: depth + 1 < levels.length ? build(bucket, depth + 1) : [],
      }))
    }
    return build(list, 0)
  }
  function csv(list, timezone) {
    const header = ['date', 'hour', 'workspace', 'workspacePath', 'project', 'projectRootPath', 'vendor', 'model', 'status', 'calls', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens', 'totalTokens', 'estimatedCost', 'currency', 'durationMs', 'ttftMs', 'tokensPerSec', 'contextPeakTokens', 'contextWindowTokens']
    const esc = value => { const s = String(value ?? ''); return /^[=+\-@]/.test(s) ? "'" + s : (/[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s) }
    const lines = [header.join(',')]
    for (const e of list) {
      const p = dateParts(e.ts, timezone || settings.timezone); const c = eventCost(e, pricing, timezone || settings.timezone)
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
      if (req.method === 'POST' && path === '/pricing') {
        const body = await parseJsonBody(req)
        const p = normalizePrice(body, null, settings.currency)
        if (!p.vendor) return json(res, 400, errorResponse('供应商不能为空'))
        if (p.effectiveFrom && p.effectiveTo && p.effectiveFrom > p.effectiveTo) return json(res, 400, errorResponse('生效起始日期不能晚于截止日期'))
        pricing = [...pricing.filter(x => x.id !== p.id), p]
        saveCatalog()
        return json(res, 200, response(p))
      }
      // 编辑：模型会涨价降价，改价必须是原地改，不是「删了重加」
      if (req.method === 'PUT' && path === '/pricing') {
        const body = await parseJsonBody(req)
        const id = text(body.id).trim()
        const existing = pricing.find(x => x.id === id)
        if (!existing) return json(res, 404, errorResponse('定价条目不存在', 'NOT_FOUND'))
        const p = normalizePrice(body, existing, settings.currency)
        if (!p.vendor) return json(res, 400, errorResponse('供应商不能为空'))
        if (p.effectiveFrom && p.effectiveTo && p.effectiveFrom > p.effectiveTo) return json(res, 400, errorResponse('生效起始日期不能晚于截止日期'))
        pricing = pricing.map(x => (x.id === id ? p : x))
        saveCatalog()
        return json(res, 200, response(p))
      }
      // 供应商/模型目录：配置里有什么 + 事件里实际跑过什么，供前端下拉选择
      if (req.method === 'GET' && path === '/catalog') {
        const configured = readProviderCatalog()
        const byVendor = new Map()
        const touch = id => {
          if (!byVendor.has(id)) byVendor.set(id, { id, displayName: id, baseURL: '', host: '', api: '', apiKeyEnv: '', configured: false, inferred: false, calls: 0, firstSeen: null, lastSeen: null, models: new Map() })
          return byVendor.get(id)
        }
        for (const c of configured) {
          const v = touch(c.id)
          v.displayName = c.displayName || c.id
          v.baseURL = c.baseURL
          v.host = hostOf(c.baseURL)
          v.api = c.api
          v.apiKeyEnv = c.apiKeyEnv
          v.configured = true
          if (!v.baseURL && WELL_KNOWN_HOSTS[c.id]) { v.baseURL = WELL_KNOWN_HOSTS[c.id]; v.host = hostOf(v.baseURL); v.inferred = true }
          for (const m of c.models) if (!v.models.has(m)) v.models.set(m, { id: m, calls: 0, configured: true, lastSeen: null })
        }
        for (const raw of events.values()) {
          const v = touch(text(raw.vendor, 'unknown'))
          if (!v.baseURL && WELL_KNOWN_HOSTS[v.id]) { v.baseURL = WELL_KNOWN_HOSTS[v.id]; v.host = hostOf(v.baseURL); v.inferred = true }
          v.calls += 1
          const ts = text(raw.ts) || null
          if (ts && (!v.lastSeen || ts > v.lastSeen)) v.lastSeen = ts
          if (ts && (!v.firstSeen || ts < v.firstSeen)) v.firstSeen = ts
          const model = text(raw.model, 'unknown')
          if (!v.models.has(model)) v.models.set(model, { id: model, calls: 0, configured: false, lastSeen: null })
          const m = v.models.get(model)
          m.calls += 1
          if (ts && (!m.lastSeen || ts > m.lastSeen)) m.lastSeen = ts
        }
        const vendors = [...byVendor.values()]
          .map(v => ({ ...v, models: [...v.models.values()].sort((a, b) => b.calls - a.calls || a.id.localeCompare(b.id)) }))
          .sort((a, b) => b.calls - a.calls || a.id.localeCompare(b.id))
        return json(res, 200, response({ vendors }))
      }
      if (req.method === 'DELETE' && path === '/pricing') { const body = await parseJsonBody(req); pricing = pricing.filter(p => p.id !== text(body.id)); saveCatalog(); return json(res, 200, response({ deleted: true })) }
      if (req.method === 'POST' && path === '/ingest') {
        const body = await parseJsonBody(req)
        const list = Array.isArray(body) ? body : (Array.isArray(body?.events) ? body.events : [])
        if (!list.length) return json(res, 400, errorResponse('events 为空或不是数组'))
        let accepted = 0, duplicated = 0, rejected = 0
        for (const raw of list) {
          const event = normalizeExternalEvent(raw)
          if (!event) { rejected += 1; continue }
          if (events.has(event.id)) { duplicated += 1; continue }  // 幂等：重传不会重复计账
          addEvent(event)
          accepted += 1
        }
        return json(res, 200, response({ accepted, duplicated, rejected, total: events.size }))
      }
      if (req.method === 'DELETE' && path === '/ingest') {
        // 外部上报必须有撤回路径：采集器口径修正后，错误批次得能收回，否则一次误推就是永久污染。
        const body = await parseJsonBody(req)
        const ids = Array.isArray(body.ids) ? new Set(body.ids.map(x => text(x))) : null
        const source = text(body.source).trim()
        if (!ids && !source) return json(res, 400, errorResponse('需要 ids 或 source'))
        if (source === 'session-log') return json(res, 400, errorResponse('session-log 是 DSH 自采数据，不能从这里删', 'FORBIDDEN'))
        const before = events.size
        for (const [id, event] of [...events]) {
          if ((ids && ids.has(id)) || (source && event.source === source)) {
            events.delete(id)
            decoratedCache.delete(id)
          }
        }
        const removed = before - events.size
        if (removed) compactEvents(eventsFile, events)
        return json(res, 200, response({ removed, total: events.size }))
      }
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
