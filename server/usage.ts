/**
 * 用量统计中枢 —— 自 dsh 仓库 usage-analytics host 移植（对齐工作区快照
 * usage-analytics/src/index.js @ 00830a50）。
 *
 * 移植约定：
 *  - 纯逻辑（存储/归一化/定价时效/聚合/层级/时序/热力图/CSV）逐段原样搬，
 *    函数名与语义对齐上游，后续 dsh 更新时按函数 diff 即可跟
 *  - dsh 侧的会话监听（session/event）与历史回填不适用于服务器：服务器只经
 *    /usage-analytics/ingest 接收各机上报
 *  - 「工作区」维度在服务器上对应「机器」：上报令牌即机器身份，服务器盖章
 *  - 事件不带钱：定价表唯一存放于此，成本一律按事件时刻×当时单价计算
 */
import { createHash } from 'node:crypto'
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const USAGE_API = '/usage-analytics'
const VERSION = 1
/** rollup 单元格结构版本：改了单元格字段就 +1，旧检查点自动作废重建。 */
const ROLLUP_VERSION = 1
const CHECKPOINT_DEBOUNCE_MS = 30_000
const SCAN_CHUNK_BYTES = 4 << 20
const DAY = 86_400_000
const DEFAULT_SETTINGS = {
  timezone: 'Asia/Shanghai',
  currency: 'USD',
  retentionDays: 0,
  /** 关掉后，未建档的设备码一律拒绝注册。加机器时再打开。 */
  allowNewDevices: true,
}

function now(): string { return new Date().toISOString() }
function finite(n: unknown, fallback = 0): number { return typeof n === 'number' && Number.isFinite(n) ? n : fallback }
function text(v: unknown, fallback = ''): string { return typeof v === 'string' ? v : fallback }
function safeNumber(v: unknown): number { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0 }
function hash(value: unknown): string { return createHash('sha256').update(String(value)).digest('hex').slice(0, 16) }

// ── 存储 ──

function loadJson(file: string, fallback: unknown): any {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return fallback }
}
function saveJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  const temp = file + '.tmp'
  writeFileSync(temp, JSON.stringify(value, null, 2), 'utf8')
  renameSync(temp, file)
}
/**
 * 逐行读事件文件。offset > 0 时只读尾部增量——配合 rollup 检查点，
 * 重启不必重新解析全部历史。返回真正读到的末尾字节数。
 */
function scanEvents(file: string, offset: number, onEvent: (event: any) => void): number {
  let size = 0
  try { size = statSync(file).size } catch { return 0 }
  if (offset >= size) return size
  // 分块读 + 行缓冲：百万级事件文件也不会把整个文件变成一个巨型字符串
  const fd = openSync(file, 'r')
  try {
    const chunk = Buffer.allocUnsafe(SCAN_CHUNK_BYTES)
    let carry = ''
    let pos = Math.max(0, offset)
    while (pos < size) {
      const read = readSync(fd, chunk, 0, Math.min(SCAN_CHUNK_BYTES, size - pos), pos)
      if (read <= 0) break
      pos += read
      // 末尾可能切在多字节字符中间，交给下一块拼——所以按「最后一个换行」切分
      const text = carry + chunk.subarray(0, read).toString('utf8')
      const cut = text.lastIndexOf('\n')
      if (cut < 0) { carry = text; continue }
      carry = text.slice(cut + 1)
      for (const line of text.slice(0, cut).split('\n')) {
        if (!line.trim()) continue
        try {
          const event = JSON.parse(line)
          if (event && typeof event.id === 'string') onEvent(event)
        } catch { /* 单行损坏跳过 */ }
      }
    }
    if (carry.trim()) {
      try {
        const event = JSON.parse(carry)
        if (event && typeof event.id === 'string') onEvent(event)
      } catch { /* 单行损坏跳过 */ }
    }
  } finally { closeSync(fd) }
  return size
}

function appendEvent(file: string, event: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, JSON.stringify(event) + '\n', 'utf8')
}

/** 按谓词重写事件文件（删除用）。返回 [保留数, 删除数]。 */
function rewriteEvents(file: string, keep: (event: any) => boolean): [number, number] {
  mkdirSync(dirname(file), { recursive: true })
  const out: string[] = []
  let dropped = 0
  scanEvents(file, 0, (event) => { if (keep(event)) out.push(JSON.stringify(event)); else dropped += 1 })
  const temp = file + '.tmp'
  writeFileSync(temp, out.length ? out.join('\n') + '\n' : '', 'utf8')
  renameSync(temp, file)
  return [out.length, dropped]
}

// ── 预聚合（rollup）──
// 单元格 = (本地日, 时, 机器, 供应商, 模型)，把该桶内所有事件的指标预先加好。
// 关键点：单元格长得像一条「已经加过的事件」，所以 valueFor / aggregateRows /
// hierarchy / timeseries / heatmap 全部照原样跑，不需要第二套聚合实现。
// 成本不入库——按单元格时刻现算，改定价立刻反映到历史。
const CELL_SUM = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens', 'totalTokens', 'durationMs'] as const
const CELL_MAX = ['contextPeakTokens', 'contextWindowTokens'] as const

function foldEvent(rollup: Map<string, any>, event: any, timezone: string): void {
  const { date, hour } = dateParts(event.ts, timezone)
  const machine = text(event.machine, 'unknown') || 'unknown'
  const vendor = text(event.vendor, 'unknown') || 'unknown'
  const model = text(event.model, 'unknown') || 'unknown'
  const key = `${date}|${hour}|${machine}|${vendor}|${model}`
  let cell = rollup.get(key)
  if (!cell) {
    cell = { ts: event.ts, machine, vendor, model, calls: 0, errors: 0, ttftCount: 0, speedCount: 0 }
    for (const k of CELL_SUM) cell[k] = 0
    for (const k of CELL_MAX) cell[k] = 0
    rollup.set(key, cell)
  }
  // 桶内取最早的 ts：定价按事件时刻查，同桶同一 (供应商,模型)，档位一致
  if (event.ts < cell.ts) cell.ts = event.ts
  cell.calls += 1
  if (statusIsError(event.status)) cell.errors += 1
  for (const k of CELL_SUM) cell[k] += safeNumber(event[k])
  for (const k of CELL_MAX) cell[k] = Math.max(cell[k], safeNumber(event[k]))
  if (event.ttftMs !== null && event.ttftMs !== undefined) { cell.ttftMs = safeNumber(cell.ttftMs) + safeNumber(event.ttftMs); cell.ttftCount += 1 }
  if (event.tokensPerSec !== null && event.tokensPerSec !== undefined) { cell.tokensPerSec = safeNumber(cell.tokensPerSec) + safeNumber(event.tokensPerSec); cell.speedCount += 1 }
}

const PAREN_EFFORT_RE = /\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$/i
const DELIM_EFFORT_RE = /[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)$/i
const HYPHEN_EFFORT_RE = /(?:-tiered)?-(?:minimal|low|medium|high|xhigh|x-high|extra-high)(?:-fast)?$/i
const MAX_EFFORT_FAMILY_RE = /^(?:[a-z0-9_.-]+\/+)?(?:swe-\d|claude-|gpt-|gemini-|codex-|o\d|glm-5)/i
const REASONING_TOGGLE_RE = /^(?:[a-z0-9_.-]+\/+)?(?:claude-|gemini-|gpt-|grok-|deepseek-|glm-)/i
const AGY_MODEL_MAP: Record<string, string> = {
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
const ZCODE_CANON_MAP: Record<string, string> = {
  'glm-5.3': 'GLM-5.3',
  'glm-5.3-flash': 'GLM-5.3-Flash',
  'glm-5.4': 'GLM-5.4',
}

function normalizeModelName(rawModel: unknown, rawVendor = ''): string {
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

/** 与上游 normalizeExternalEvent 逐字段对齐；机器身份由上报层盖章（machine 字段）。 */
function normalizeExternalEvent(raw: any, machine: string): any | null {
  if (!raw || typeof raw !== 'object') return null
  const id = text(raw.id).trim()
  const ts = Number(raw.ts)
  if (!id || !Number.isFinite(ts) || ts <= 0) return null
  const vendor = text(raw.vendor).trim()
  const model = normalizeModelName(raw.model, vendor)
  // 全链路入口防线：拒绝无供应商/无模型、unknown 或异常脏模型名进入中枢账本
  if (!vendor || vendor.toLowerCase() === 'unknown') return null
  if (!model || model.toLowerCase() === 'unknown' || model.length > 80 || model.toLowerCase().includes('comment on this')) return null
  const inputTokens = safeNumber(raw.inputTokens)
  const outputTokens = safeNumber(raw.outputTokens)
  const cacheReadTokens = safeNumber(raw.cacheReadTokens)
  const cacheWriteTokens = safeNumber(raw.cacheWriteTokens)
  const reasoningTokens = safeNumber(raw.reasoningTokens)
  const sessionId = text(raw.sessionId) || id
  const status = ['success', 'error', 'blocked', 'cancelled'].includes(raw.status) ? raw.status : 'success'
  return {
    ...raw,
    id,
    machine,
    sessionId,
    ts,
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
    ttftMs: raw.ttftMs == null ? null : safeNumber(raw.ttftMs),
    tokensPerSec: raw.tokensPerSec == null ? null : safeNumber(raw.tokensPerSec),
    contextPeakTokens: safeNumber(raw.contextPeakTokens),
    contextWindowTokens: safeNumber(raw.contextWindowTokens),
    turn: safeNumber(raw.turn),
    step: safeNumber(raw.step),
    source: text(raw.source, 'external') || 'external',
    recordedAt: text(raw.recordedAt) || new Date(ts).toISOString(),
  }
}

// ── 时区与时段（上游 perf 版：格式化器 + 日期部件双缓存） ──

const DTF_CACHE = new Map<string, Intl.DateTimeFormat>()
function dtf(timezone: string | undefined, withMinute: boolean): Intl.DateTimeFormat {
  const tz = timezone || 'UTC'
  const key = tz + (withMinute ? '|m' : '|h')
  let f = DTF_CACHE.get(key)
  if (!f) {
    const opts: Intl.DateTimeFormatOptions = { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }
    if (withMinute) opts.minute = '2-digit'
    f = new Intl.DateTimeFormat('en-CA', opts)
    DTF_CACHE.set(key, f)
  }
  return f
}
const DATE_PARTS_CACHE = new Map<string, { date: string; hour: number }>()
function dateParts(ts: number, timezone?: string): { date: string; hour: number } {
  const ck = ts + '|' + (timezone || 'UTC')
  const hit = DATE_PARTS_CACHE.get(ck)
  if (hit) return hit
  const value = dateParts_(ts, timezone)
  if (DATE_PARTS_CACHE.size > 400000) DATE_PARTS_CACHE.clear()
  DATE_PARTS_CACHE.set(ck, value)
  return value
}
function dateParts_(ts: number, timezone?: string): { date: string; hour: number } {
  try {
    const parts = dtf(timezone, false).formatToParts(new Date(ts))
    const out: Record<string, string> = Object.fromEntries(parts.filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]))
    return { date: `${out.year}-${out.month}-${out.day}`, hour: Number(out.hour || 0) }
  } catch { return dateParts_(ts, 'UTC') }
}
function localStamp(ts: number, timezone?: string): { date: string; minutes: number } {
  try {
    const parts = dtf(timezone, true).formatToParts(new Date(ts))
    const out: Record<string, string> = Object.fromEntries(parts.filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]))
    return { date: `${out.year}-${out.month}-${out.day}`, minutes: Number(out.hour || 0) * 60 + Number(out.minute || 0) }
  } catch { return localStamp(ts, 'UTC') }
}

// ── 定价（与上游 normalizePrice / priceValidAt / priceFor / eventCost 对齐） ──

function hhmm(value: unknown): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text(value).trim())
  if (!m) return null
  const h = Number(m[1]); const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}
function normWindow(w: any): { from: string; to: string; fromMin: number; toMin: number } | null {
  const from = hhmm(w?.from); const to = hhmm(w?.to)
  if (from === null || to === null) return null
  return { from: text(w.from).trim(), to: text(w.to).trim(), fromMin: from, toMin: to }
}
function windowCovers(win: { fromMin: number; toMin: number }, minutes: number): boolean {
  if (win.fromMin === win.toMin) return true
  if (win.fromMin < win.toMin) return minutes >= win.fromMin && minutes < win.toMin
  return minutes >= win.fromMin || minutes < win.toMin
}
function priceValidAt(p: any, ts: number, timezone?: string): boolean {
  const from = text(p.effectiveFrom).trim()
  const to = text(p.effectiveTo).trim()
  const windows = Array.isArray(p.windows) ? p.windows.map(normWindow).filter(Boolean) : []
  if (!from && !to && windows.length === 0) return true
  const { date, minutes } = localStamp(ts, timezone)
  if (from && date < from) return false
  if (to && date > to) return false
  if (windows.length === 0) return true
  return windows.some((w: any) => windowCovers(w, minutes))
}
function priceSpecificity(p: any): number {
  const windows = Array.isArray(p.windows) ? p.windows.filter((w: any) => normWindow(w)) : []
  let score = 0
  if (windows.length > 0) score += 4
  if (text(p.effectiveFrom).trim()) score += 2
  if (text(p.effectiveTo).trim()) score += 1
  return score
}
function bestPrice(candidates: any[]): any | null {
  return candidates.slice().sort((a, b) => (
    priceSpecificity(b) - priceSpecificity(a)
    || text(b.effectiveFrom).localeCompare(text(a.effectiveFrom))
    || text(b.updatedAt).localeCompare(text(a.updatedAt))
  ))[0] || null
}
function normalizePrice(body: any, existing: any, defaultCurrency: string): any {
  const base = existing || {}
  const pick = (key: string, fallback: unknown) => (body[key] === undefined ? fallback : body[key])
  const windows = Array.isArray(pick('windows', base.windows))
    ? (pick('windows', base.windows) as any[]).map(normWindow).filter((w): w is { from: string; to: string; fromMin: number; toMin: number } => Boolean(w)).map((w) => ({ from: w.from, to: w.to }))
    : []
  const day = (value: unknown) => {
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
function priceFor(pricing: any[], vendor: string, model: string, ts?: number, timezone?: string): any | null {
  const at = ts ?? Date.now()
  const live = pricing.filter((p) => p.vendor === vendor && priceValidAt(p, at, timezone))
  const exact = bestPrice(live.filter((p) => p.model === model && (p.matchType || 'exact') === 'exact'))
  if (exact) return exact
  const prefixed = live.filter((p) => (p.matchType || 'exact') === 'prefix' && p.model && model.startsWith(p.model))
  if (prefixed.length) {
    const longest = Math.max(...prefixed.map((p) => p.model.length))
    const best = bestPrice(prefixed.filter((p) => p.model.length === longest))
    if (best) return best
  }
  return bestPrice(live.filter((p) => !p.model || p.model === '*'))
}
function eventCost(event: any, pricing: any[], timezone?: string): any {
  const p = priceFor(pricing, event.vendor, event.model, event.ts, timezone)
  if (!p) return { total: 0, known: false, currency: 'USD' }
  const per = (key: string) => safeNumber(p[key]) / 1_000_000
  const input = event.inputTokens * per('inputPer1M')
  const cacheRead = event.cacheReadTokens * per('cacheReadPer1M')
  const cacheWrite = event.cacheWriteTokens * per('cacheWritePer1M')
  const output = event.outputTokens * per('outputPer1M')
  const reasoning = event.reasoningTokens * per('reasoningPer1M')
  return { total: input + cacheRead + cacheWrite + output + reasoning, known: true, currency: text(p.currency, 'USD'), input, cacheRead, cacheWrite, output, reasoning, priceId: p.id, priceLabel: text(p.label) }
}
function statusIsError(status: unknown): boolean { return status !== 'success' }

// ── 供应商目录（服务器版：settings.yaml 不存在，目录来自事件 + 已知直连表） ──

const WELL_KNOWN_HOSTS: Record<string, string> = {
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
function hostOf(url: string): string {
  const u = text(url).trim()
  if (!u) return ''
  try { return new URL(u).host } catch { return u.replace(/^https?:\/\//, '').split('/')[0] }
}

// ═══ 中枢服务 ═══

/** 请求主体：面板会话（无 device）或设备会话（有 device）。 */
export interface Principal {
  username: string
  role: string
  device?: string
}

/** 一台上报机器。设备码由客户端生成并持久化，服务器只认码不认名。 */
export interface Machine {
  id: string
  title: string
  owner: string
  hostname: string
  platform: string
  firstSeenAt: string
  lastSeenAt: string | null
  revokedAt: string | null
}

export interface UsageHub {
  handle(req: any, res: any, opts: { principal: Principal | null; revokeSessions?: (device: string) => number }): Promise<void> | void
  /** 登录换设备会话时调用：新码自动建档，老码刷新元信息。被吊销的码返回 error。 */
  registerDevice(code: string, meta: { owner: string; hostname?: string; platform?: string }): { ok: true; machine: Machine } | { ok: false; error: string }
  /** 传 owner 则只列该账号名下的机器；不传 = 全部（面板管理员用）。 */
  machineList(owner?: string): Array<{ id: string; title: string; lastSeenAt: string | null; events: number }>
  /** 某账号名下的机器码集合。 */
  machinesOwnedBy(owner: string): Set<string>
  eventsCount(): number
}

export function createUsageHub(dataDir: string): UsageHub {
  const root = resolve(dataDir, 'usage')
  const settingsFile = join(root, 'settings.json')
  const eventsFile = join(root, 'events.jsonl')
  const stateFile = join(root, 'catalog.json')
  mkdirSync(root, { recursive: true })

  const disk = loadJson(settingsFile, {})
  const catalog = loadJson(stateFile, {})
  const settings: any = { ...DEFAULT_SETTINGS, ...(disk.settings || {}), ...(catalog.settings || {}) }
  let pricing: any[] = Array.isArray(catalog.pricing) ? catalog.pricing : []
  const machines: Record<string, Machine> = catalog.machines || {}
  for (const m of Object.values(machines)) {
    // 老档补齐字段，避免下面到处判 undefined
    m.owner ??= ''; m.hostname ??= ''; m.platform ??= ''; m.revokedAt ??= null
  }
  const rollupFile = join(root, 'rollup.json')

  // 内存里只留两样：去重用的 id 集合，和预聚合单元格。原始事件不常驻——
  // 需要逐条（导出）时再从磁盘流式读。
  const rollup = new Map<string, any>()
  const seenIds = new Set<string>()
  let builtBytes = 0

  function rebuildRollup(): void {
    rollup.clear(); seenIds.clear()
    builtBytes = scanEvents(eventsFile, 0, (event) => {
      seenIds.add(event.id)
      foldEvent(rollup, event, settings.timezone)
    })
    checkpointNow()
  }

  function loadRollup(): void {
    const snap = loadJson(rollupFile, null)
    const usable = snap && snap.version === ROLLUP_VERSION && snap.tz === settings.timezone
      && Array.isArray(snap.cells) && Array.isArray(snap.ids)
    let size = 0
    try { size = existsSync(eventsFile) ? statSync(eventsFile).size : 0 } catch { size = 0 }
    // 检查点比事件文件还「新」= 文件被压缩或换过，快照作废
    if (!usable || Number(snap.builtBytes) > size) { rebuildRollup(); return }
    for (const [key, cell] of snap.cells) rollup.set(key, cell)
    for (const id of snap.ids) seenIds.add(id)
    builtBytes = Number(snap.builtBytes) || 0
    // 只补检查点之后的增量
    builtBytes = scanEvents(eventsFile, builtBytes, (event) => {
      seenIds.add(event.id)
      foldEvent(rollup, event, settings.timezone)
    })
  }

  let checkpointTimer: NodeJS.Timeout | null = null
  function checkpointNow(): void {
    if (checkpointTimer) { clearTimeout(checkpointTimer); checkpointTimer = null }
    saveJson(rollupFile, { version: ROLLUP_VERSION, tz: settings.timezone, builtBytes, cells: [...rollup], ids: [...seenIds], meta: { updatedAt: now() } })
  }
  /** 写检查点是为了下次启动快，不是为了正确性——落后了无非重放尾部，所以合并延后写。 */
  function checkpointSoon(): void {
    if (checkpointTimer) return
    checkpointTimer = setTimeout(() => { checkpointTimer = null; try { checkpointNow() } catch { /* 下次再说 */ } }, CHECKPOINT_DEBOUNCE_MS)
    checkpointTimer.unref?.()
  }

  loadRollup()

  const saveCatalog = () => saveJson(stateFile, { version: VERSION, settings, pricing, machines, meta: { updatedAt: now() } })

  // ── 聚合核心（与上游 metrics/valueFor/aggregateRows/hierarchy 对齐；workspace 维度 → machine） ──

  const metrics = (list: any[]): any => {
    const out: any = { calls: 0, errors: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 0, cost: 0, costInput: 0, costOutput: 0, costCacheRead: 0, costCacheWrite: 0, costReasoning: 0, pricedCalls: 0, durationMs: 0, ttftMs: 0, ttftCount: 0, speed: 0, speedCount: 0, contextPeakTokens: 0, contextWindowTokens: 0 }
    for (const e of list) {
      const c = eventCost(e, pricing, settings.timezone) // 单元格里 token 已是总和，直接乘单价即为该批总成本
      // e 可能是一条原始事件，也可能是一个 rollup 单元格（预先加好的一批事件）
      const n = e.calls ?? 1
      out.calls += n; out.errors += e.errors ?? (statusIsError(e.status) ? 1 : 0)
      out.inputTokens += safeNumber(e.inputTokens); out.outputTokens += safeNumber(e.outputTokens); out.cacheReadTokens += safeNumber(e.cacheReadTokens); out.cacheWriteTokens += safeNumber(e.cacheWriteTokens); out.reasoningTokens += safeNumber(e.reasoningTokens); out.totalTokens += safeNumber(e.totalTokens)
      out.cost += c.total; out.costInput += safeNumber(c.input); out.costOutput += safeNumber(c.output); out.costCacheRead += safeNumber(c.cacheRead); out.costCacheWrite += safeNumber(c.cacheWrite); out.costReasoning += safeNumber(c.reasoning); out.pricedCalls += c.known ? n : 0; out.durationMs += safeNumber(e.durationMs)
      if (e.ttftMs !== null && e.ttftMs !== undefined) { out.ttftMs += safeNumber(e.ttftMs); out.ttftCount += e.ttftCount ?? 1 }
      if (e.tokensPerSec !== null && e.tokensPerSec !== undefined) { out.speed += safeNumber(e.tokensPerSec); out.speedCount += e.speedCount ?? 1 }
      out.contextPeakTokens = Math.max(out.contextPeakTokens, safeNumber(e.contextPeakTokens)); out.contextWindowTokens = Math.max(out.contextWindowTokens, safeNumber(e.contextWindowTokens))
    }
    return { ...out, errorRate: out.calls ? out.errors / out.calls : 0, avgTtftMs: out.ttftCount ? out.ttftMs / out.ttftCount : null, avgTokensPerSec: out.speedCount ? out.speed / out.speedCount : null, costKnown: out.calls > 0 && out.pricedCalls === out.calls }
  }

  const valueFor = (event: any, dimension: string, timezone?: string): string => {
    const parts = dateParts(event.ts, timezone || settings.timezone)
    if (dimension === 'date') return parts.date
    if (dimension === 'hour') return `${parts.date} ${String(parts.hour).padStart(2, '0')}:00`
    if (dimension === 'machine' || dimension === 'workspace') return event.machine || 'unknown'
    if (dimension === 'vendor') return event.vendor
    if (dimension === 'model') return event.model
    if (dimension === 'session') return event.rootSessionId || event.sessionId
    if (dimension === 'agent') return event.origin === 'subagent' || finite(event.delegationDepth) > 0 ? 'subagent' : 'user'
    return 'all'
  }
  function aggregateRows(list: any[], dimensions: string[], timezone?: string): any[] {
    const map = new Map()
    for (const event of list) {
      const keyParts = dimensions.map((d) => valueFor(event, d, timezone))
      const key = keyParts.join('\u0000') || 'all'
      if (!map.has(key)) map.set(key, { key, dimensions: Object.fromEntries(dimensions.map((d, i) => [d, keyParts[i]])), items: [] })
      map.get(key).items.push(event)
    }
    return [...map.values()].map((row: any) => ({ ...row.dimensions, metrics: metrics(row.items) })).sort((a: any, b: any) => String(a.date || a.vendor || a.model || '').localeCompare(String(b.date || b.vendor || b.model || '')))
  }
  function hierarchy(list: any[], timezone?: string): any[] {
    // 服务器维度：日期 → 机器 → 厂商 → 模型（上游为 date→workspace→project→vendor→model）
    const levels = ['date', 'machine', 'vendor', 'model']
    const SORTED = new Set(['date', 'vendor', 'model'])
    const build = (items: any[], depth: number): any[] => {
      const level = levels[depth]
      const groups = new Map()
      for (const event of items) {
        const value = valueFor(event, level, timezone)
        let bucket = groups.get(value)
        if (!bucket) { bucket = []; groups.set(value, bucket) }
        bucket.push(event)
      }
      let entries = [...groups.entries()] as [string, any[]][]
      if (SORTED.has(level)) entries = entries.sort((a, b) => String(a[0] ?? '').localeCompare(String(b[0] ?? '')))
      return entries.map(([value, bucket]) => ({
        level, key: value, label: value, metrics: metrics(bucket),
        children: depth + 1 < levels.length ? build(bucket, depth + 1) : [],
      }))
    }
    return build(list, 0)
  }
  /**
   * 聚合查询的数据源：默认吃 rollup 单元格，和事件总量脱钩。
   * 只有当请求的时区和 rollup 建桶时区不同（前端固定北京时间，基本不会发生），
   * 才退回逐条扫原始事件——慢，但结果对。
   */
  const filterEvents = (query: URLSearchParams, allow?: Set<string> | null): any[] => {
    const from = query.get('from') ? Date.parse(String(query.get('from'))) : 0
    const to = query.get('to') ? Date.parse(String(query.get('to'))) + DAY : Date.now() + DAY
    const machine = query.get('machine') || query.get('workspaceId') || ''
    const vendor = query.get('vendor') || ''
    const model = query.get('model') || ''
    const tz = query.get('tz') || settings.timezone
    const hit = (e: any) => e.ts >= from && e.ts < to
      && (!allow || allow.has(e.machine || 'unknown'))
      && (!machine || (e.machine || 'unknown') === machine)
      && (!vendor || e.vendor === vendor) && (!model || e.model === model)
    if (tz === settings.timezone) {
      const out: any[] = []
      for (const cell of rollup.values()) if (hit(cell)) out.push(cell)
      return out
    }
    const out: any[] = []
    scanEvents(eventsFile, 0, (event) => { if (hit(event)) out.push(event) })
    return out
  }

  /** 导出/下钻要的是逐条原始事件，不是预聚合单元格——始终流式读磁盘。 */
  const filterRawEvents = (query: URLSearchParams, allow?: Set<string> | null): any[] => {
    const from = query.get('from') ? Date.parse(String(query.get('from'))) : 0
    const to = query.get('to') ? Date.parse(String(query.get('to'))) + DAY : Date.now() + DAY
    const machine = query.get('machine') || query.get('workspaceId') || ''
    const vendor = query.get('vendor') || ''
    const model = query.get('model') || ''
    const out: any[] = []
    scanEvents(eventsFile, 0, (e) => {
      if (e.ts >= from && e.ts < to
        && (!allow || allow.has(e.machine || 'unknown'))
        && (!machine || (e.machine || 'unknown') === machine)
        && (!vendor || e.vendor === vendor) && (!model || e.model === model)) out.push(e)
    })
    return out
  }
  function csv(list: any[], timezone?: string): string {
    const header = ['date', 'hour', 'machine', 'vendor', 'model', 'status', 'calls', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens', 'totalTokens', 'estimatedCost', 'currency', 'durationMs', 'ttftMs', 'tokensPerSec', 'contextPeakTokens', 'contextWindowTokens']
    const esc = (value: unknown) => { const s = String(value ?? ''); return /^[=+\-@]/.test(s) ? "'" + s : (/[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s) }
    const lines = [header.join(',')]
    for (const e of list) {
      const p = dateParts(e.ts, timezone || settings.timezone); const c = eventCost(e, pricing, timezone || settings.timezone)
      lines.push([p.date, p.hour, e.machine, e.vendor, e.model, e.status, 1, e.inputTokens, e.outputTokens, e.cacheReadTokens, e.cacheWriteTokens, e.reasoningTokens, e.totalTokens, c.total, c.currency, e.durationMs, e.ttftMs ?? '', e.tokensPerSec ?? '', e.contextPeakTokens, e.contextWindowTokens].map(esc).join(','))
    }
    return '\ufeff' + lines.join('\n') + '\n'
  }

  const touchMachine = (id: string): void => {
    if (!machines[id]) return
    machines[id].lastSeenAt = now()
  }

  /** 设备建档 / 刷新。设备码由客户端生成，服务器不猜、不合并、不复用。 */
  function registerDevice(code: string, meta: { owner: string; hostname?: string; platform?: string }): { ok: true; machine: Machine } | { ok: false; error: string } {
    const id = text(code).trim()
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return { ok: false, error: '设备码格式不合法（8-64 位字母数字/下划线/连字符）' }
    const hostname = text(meta.hostname).trim().slice(0, 64)
    const platform = text(meta.platform).trim().slice(0, 32)
    const existing = machines[id]
    if (existing) {
      if (existing.revokedAt) return { ok: false, error: '该设备已被吊销，请在面板中恢复或换用新设备码' }
      if (existing.owner && existing.owner !== meta.owner) return { ok: false, error: '该设备码已归属其他账户' }
      if (hostname) existing.hostname = hostname
      if (platform) existing.platform = platform
      if (!existing.owner) existing.owner = meta.owner
      existing.lastSeenAt = now()
      saveCatalog()
      return { ok: true, machine: existing }
    }
    if (settings.allowNewDevices === false) return { ok: false, error: '服务端已关闭新设备注册' }
    const machine: Machine = {
      id,
      title: hostname || id.slice(0, 12),
      owner: meta.owner,
      hostname,
      platform,
      firstSeenAt: now(),
      lastSeenAt: now(),
      revokedAt: null,
    }
    machines[id] = machine
    saveCatalog()
    return { ok: true, machine }
  }

  function addEvent(event: any): void {
    seenIds.add(event.id)
    appendEvent(eventsFile, event)
    foldEvent(rollup, event, settings.timezone)
    try { builtBytes = statSync(eventsFile).size } catch { /* 下次检查点会纠正 */ }
    checkpointSoon()
  }

  function json(res: any, status: number, data: unknown): void {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  const response = (data: unknown, meta: Record<string, unknown> = {}) => ({ ok: true, data, meta: { schemaVersion: VERSION, generatedAt: now(), ...meta } })
  const errorResponse = (message: string, code = 'BAD_REQUEST') => ({ ok: false, error: { code, message }, meta: { schemaVersion: VERSION, generatedAt: now() } })

  async function readBody(req: any): Promise<any> {
    return new Promise((resolveBody) => {
      let body = ''
      req.on('data', (chunk: Buffer) => { body += String(chunk); if (body.length > 4_000_000) body = body.slice(0, 4_000_000) })
      req.on('end', () => { try { resolveBody(JSON.parse(body || '{}')) } catch { resolveBody({}) } })
      req.on('error', () => resolveBody({}))
    })
  }

  /** 某账号名下的机器码集合。用于把「可见范围」限死在自己的机器上。 */
  function machinesOwnedBy(owner: string): Set<string> {
    const out = new Set<string>()
    for (const m of Object.values(machines)) if (m.owner === owner) out.add(m.id)
    return out
  }

  async function handle(req: any, res: any, opts: { principal: Principal | null; revokeSessions?: (device: string) => number }): Promise<void> {
    const url = new URL(req.url || '/', 'http://localhost')
    const path = url.pathname.slice(USAGE_API.length) || '/'
    const principal = opts.principal
    // 设备会话永远不是管理员——哪怕它是用 admin 账号入网的。
    // 机器只该做两件事：上报、读。撤回/改定价/改设置必须坐在面板前面做。
    const isAdmin = principal?.role === 'admin' && !principal.device
    try {
      // 探活：未登录只回状态，登录后才给家底。监控探针不需要凭证。
      if (req.method === 'GET' && path === '/health') {
        if (!principal) return json(res, 200, response({ status: 'ok' }))
        return json(res, 200, response({ status: 'ok', collecting: false, hub: true, events: seenIds.size, machines: Object.keys(machines).length, cells: rollup.size, pricing: pricing.length, storage: { directory: root } }))
      }

      // 除探活外，一律要有身份：面板会话或设备会话。读接口不再裸奔。
      if (!principal) return json(res, 401, errorResponse('需要登录', 'UNAUTHORIZED'))
      // 设备会话额外查档：销档或吊销后，令牌即便没过期也一律拒绝。
      if (principal.device) {
        const self = machines[principal.device]
        if (!self) return json(res, 403, errorResponse('设备未建档', 'FORBIDDEN'))
        if (self.revokedAt) return json(res, 403, errorResponse('该设备已被吊销', 'FORBIDDEN'))
      }

      // 可见边界按账号算：我名下的机器互相看得见（要的就是「全部设备」这一档），
      // 别人账号的机器彼此隔离。管理员面板会话看全部。
      const visible = isAdmin ? null : machinesOwnedBy(principal.username)

      // 上报通道：只认设备会话（面板会话不能冒充机器上报）。
      if (req.method === 'POST' && path === '/ingest') {
        const machine = principal.device || ''
        if (!machine) return json(res, 403, errorResponse('上报需要设备会话，请用设备码登录', 'FORBIDDEN'))
        if (!machines[machine]) return json(res, 403, errorResponse('设备未建档', 'FORBIDDEN'))
        if (machines[machine].revokedAt) return json(res, 403, errorResponse('该设备已被吊销', 'FORBIDDEN'))
        const body = await readBody(req)
        const list = Array.isArray(body) ? body : (Array.isArray(body?.events) ? body.events : [])
        if (!list.length) return json(res, 400, errorResponse('events 为空或不是数组'))
        let accepted = 0; let duplicated = 0; let rejected = 0
        for (const raw of list) {
          const event = normalizeExternalEvent(raw, machine)
          if (!event) { rejected += 1; continue }
          if (seenIds.has(event.id)) { duplicated += 1; continue }  // 幂等：重传不会重复计账
          addEvent(event)
          accepted += 1
        }
        if (accepted > 0) { touchMachine(machine); saveCatalog() }
        return json(res, 200, response({ accepted, duplicated, rejected, machine, total: seenIds.size }))
      }
      if (req.method === 'DELETE' && path === '/ingest') {
        if (!isAdmin) return json(res, 403, errorResponse('仅管理员可撤回', 'FORBIDDEN'))
        const body = await readBody(req)
        const ids = Array.isArray(body.ids) ? new Set<string>(body.ids.map((x: unknown) => text(x))) : null
        const source = text(body.source).trim()
        const machine = text(body.machine).trim()
        if (!ids && !source && !machine) return json(res, 400, errorResponse('需要 ids / source / machine'))
        const [, removed] = rewriteEvents(eventsFile, (event) =>
          !((ids && ids.has(event.id)) || (source && event.source === source) || (machine && event.machine === machine)))
        // 单元格只能加不能减，撤回一律全量重建。这是低频操作，慢一点没关系。
        if (removed) rebuildRollup()
        return json(res, 200, response({ removed, total: seenIds.size }))
      }

      if (req.method === 'GET' && path === '/settings') return json(res, 200, response(settings))
      if (req.method === 'PUT' && path === '/settings') {
        if (!isAdmin) return json(res, 403, errorResponse('仅管理员可改设置', 'FORBIDDEN'))
        Object.assign(settings, await readBody(req)); saveCatalog(); return json(res, 200, response(settings))
      }
      // 「工作区」在服务器上即机器：计量司前端的工作区筛选/列表无需改动
      if (req.method === 'GET' && path === '/workspaces') {
        return json(res, 200, response(Object.values(machines).map((m) => ({ id: m.id, path: m.id, title: m.title }))))
      }
      if (req.method === 'GET' && path === '/projects') {
        return json(res, 200, response(Object.values(machines).map((m) => ({ id: 'project-' + hash(m.id), workspacePath: m.id, rootPath: m.id, name: m.title, source: 'default', enabled: true }))))
      }
      if (req.method === 'GET' && path === '/pricing') return json(res, 200, response(pricing))
      if (req.method === 'POST' && path === '/pricing') {
        if (!isAdmin) return json(res, 403, errorResponse('仅管理员可改定价', 'FORBIDDEN'))
        const body = await readBody(req)
        const p = normalizePrice(body, null, settings.currency)
        if (!p.vendor) return json(res, 400, errorResponse('供应商不能为空'))
        if (p.effectiveFrom && p.effectiveTo && p.effectiveFrom > p.effectiveTo) return json(res, 400, errorResponse('生效起始日期不能晚于截止日期'))
        pricing = [...pricing.filter((x) => x.id !== p.id), p]
        saveCatalog()
        return json(res, 200, response(p))
      }
      if (req.method === 'PUT' && path === '/pricing') {
        if (!isAdmin) return json(res, 403, errorResponse('仅管理员可改定价', 'FORBIDDEN'))
        const body = await readBody(req)
        const id = text(body.id).trim()
        const existing = pricing.find((x) => x.id === id)
        if (!existing) return json(res, 404, errorResponse('定价条目不存在', 'NOT_FOUND'))
        const p = normalizePrice(body, existing, settings.currency)
        if (!p.vendor) return json(res, 400, errorResponse('供应商不能为空'))
        if (p.effectiveFrom && p.effectiveTo && p.effectiveFrom > p.effectiveTo) return json(res, 400, errorResponse('生效起始日期不能晚于截止日期'))
        pricing = pricing.map((x) => (x.id === id ? p : x))
        saveCatalog()
        return json(res, 200, response(p))
      }
      if (req.method === 'DELETE' && path === '/pricing') {
        if (!isAdmin) return json(res, 403, errorResponse('仅管理员可改定价', 'FORBIDDEN'))
        const body = await readBody(req)
        pricing = pricing.filter((p) => p.id !== text(body.id)); saveCatalog()
        return json(res, 200, response({ deleted: true }))
      }
      // 供应商/模型目录：服务器没有 settings.yaml，目录来自事件实跑 + 已知直连表
      if (req.method === 'GET' && path === '/catalog') {
        const byVendor = new Map()
        const touch = (id: string) => {
          if (!byVendor.has(id)) byVendor.set(id, { id, displayName: id, baseURL: '', host: '', api: '', apiKeyEnv: '', configured: false, inferred: false, calls: 0, firstSeen: null, lastSeen: null, models: new Map() })
          return byVendor.get(id)
        }
        for (const raw of rollup.values()) {
          const v = touch(text(raw.vendor, 'unknown'))
          if (!v.baseURL && WELL_KNOWN_HOSTS[v.id]) { v.baseURL = WELL_KNOWN_HOSTS[v.id]; v.host = hostOf(v.baseURL); v.inferred = true }
          v.calls += raw.calls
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
          .map((v: any) => ({ ...v, models: [...v.models.values()].sort((a: any, b: any) => b.calls - a.calls || a.id.localeCompare(b.id)) }))
          .sort((a: any, b: any) => b.calls - a.calls || a.id.localeCompare(b.id))
        return json(res, 200, response({ vendors }))
      }
      if (req.method === 'GET' && path === '/overview') {
        const list = filterEvents(url.searchParams, visible)
        const timezone = url.searchParams.get('tz') || settings.timezone
        const totals = metrics(list)
        const groupByParam = url.searchParams.get('groupBy') || ''
        const rows = groupByParam ? aggregateRows(list, groupByParam.split(',').filter(Boolean), timezone) : []
        const machineTotals = aggregateRows(list, ['machine'], timezone)
        const vendorTotals = aggregateRows(list, ['vendor'], timezone)
        const machineModelTotals = aggregateRows(list, ['machine', 'model'], timezone)
        return json(res, 200, response({ totals, rows, workspaceTotals: machineTotals, vendorTotals, workspaceModelTotals: machineModelTotals, machineTotals }))
      }
      if (req.method === 'GET' && path === '/hierarchy') {
        const list = filterEvents(url.searchParams, visible)
        return json(res, 200, response({ totals: metrics(list), tree: hierarchy(list, url.searchParams.get('tz') || settings.timezone) }))
      }
      if (req.method === 'GET' && path === '/timeseries') {
        const list = filterEvents(url.searchParams, visible)
        const bucket = url.searchParams.get('bucket') === 'hour' ? 'hour' : 'date'
        return json(res, 200, response({ bucket, rows: aggregateRows(list, [bucket], url.searchParams.get('tz') || settings.timezone) }))
      }
      if (req.method === 'GET' && path === '/heatmap') {
        const list = filterEvents(url.searchParams, visible)
        const metric = ['calls', 'totalTokens', 'cost', 'errors'].includes(String(url.searchParams.get('metric'))) ? String(url.searchParams.get('metric')) : 'calls'
        const rows = aggregateRows(list, ['date'], url.searchParams.get('tz') || settings.timezone).map((r: any) => ({ date: r.date, value: r.metrics[metric] || 0, metrics: r.metrics }))
        return json(res, 200, response({ metric, days: rows }))
      }
      if (req.method === 'GET' && path === '/export.csv') {
        const list = filterRawEvents(url.searchParams)
        const body = csv(list, url.searchParams.get('tz') || settings.timezone)
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="usage-hub.csv"' })
        res.end(body)
        return
      }
      // ── 设备管理 ──
      if (req.method === 'GET' && path === '/devices') {
        // 同一账号名下的机器全给——前端「全部设备 / 某台设备」这个下拉就靠它
        const all = Object.values(machines)
        const list = visible ? all.filter((m) => visible.has(m.id)) : all
        const countOf = (id: string) => { let n = 0; for (const c of rollup.values()) if (c.machine === id) n += c.calls; return n }
        return json(res, 200, response({
          allowNewDevices: settings.allowNewDevices !== false,
          devices: list
            .map((m) => ({ ...m, events: countOf(m.id) }))
            .sort((a, b) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || ''))),
        }))
      }
      if (req.method === 'PATCH' && path === '/devices') {
        if (!isAdmin) return json(res, 403, errorResponse('仅管理员可改设备', 'FORBIDDEN'))
        const body = await readBody(req)
        const m = machines[text(body.code).trim()]
        if (!m) return json(res, 404, errorResponse('设备不存在', 'NOT_FOUND'))
        const title = text(body.title).trim().slice(0, 64)
        if (title) m.title = title
        if (body.revoked === false) m.revokedAt = null
        saveCatalog()
        return json(res, 200, response(m))
      }
      if (req.method === 'DELETE' && path === '/devices') {
        if (!isAdmin) return json(res, 403, errorResponse('仅管理员可吊销设备', 'FORBIDDEN'))
        const body = await readBody(req)
        const code = text(body.code).trim()
        const m = machines[code]
        if (!m) return json(res, 404, errorResponse('设备不存在', 'NOT_FOUND'))
        m.revokedAt = now()
        saveCatalog()
        // 令牌同步作废，不等它自然过期
        const dropped = opts.revokeSessions?.(code) ?? 0
        return json(res, 200, response({ code, revokedAt: m.revokedAt, sessionsDropped: dropped }))
      }

      return json(res, 404, errorResponse('not found', 'NOT_FOUND'))
    } catch (error) {
      return json(res, 400, errorResponse(String((error as Error)?.message || error)))
    }
  }

  saveCatalog()

  return {
    handle,
    registerDevice,
    machinesOwnedBy,
    machineList: (owner?: string) => Object.values(machines)
      .filter((m) => !owner || m.owner === owner)
      .map((m) => {
        let n = 0; for (const c of rollup.values()) if (c.machine === m.id) n += c.calls
        return { id: m.id, title: m.title, lastSeenAt: m.lastSeenAt, events: n }
      }),
    eventsCount: () => seenIds.size,
  }
}
