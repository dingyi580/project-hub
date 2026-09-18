#!/usr/bin/env node
/**
 * project-hub MCP 服务器 —— 让智能体客户端（Trae 等）以「设备」身份
 * 读写中枢：项目管理（GitHub/Gitee 卷宗、时间线、待审 PR）+ 用量统计
 * （每日 token、近一周使用量、按机器/厂商/模型分组）。
 *
 * 零依赖，纯标准库；走 stdio JSON-RPC（MCP 规范），不带任何 DSH 技能。
 *
 * 环境变量：
 *   HUB_URL   中枢地址，如 https://hub.oaayeah.cloud（必填）
 *   HUB_TOKEN 设备令牌（经 /usage-analytics/enroll 注册获得，必填）
 *
 * Trae 的 MCP 配置示例（mcpServers 节）：
 *   "project-hub": {
 *     "command": "node",
 *     "args": ["/path/to/project-hub/mcp/project-hub-mcp.mjs"],
 *     "env": { "HUB_URL": "https://hub.oaayeah.cloud", "HUB_TOKEN": "…" }
 *   }
 */
import { createInterface } from 'node:readline'

const HUB_URL = (process.env.HUB_URL || '').replace(/\/+$/, '')
const HUB_TOKEN = process.env.HUB_TOKEN || ''

if (!HUB_URL || !HUB_TOKEN) {
  process.stderr.write('project-hub MCP 需要 HUB_URL 与 HUB_TOKEN 环境变量\n')
  process.exit(1)
}

// ── 中枢 REST 帮手 ──

async function hub(method, path, body) {
  const res = await fetch(HUB_URL + path, {
    method,
    headers: {
      authorization: `Bearer ${HUB_TOKEN}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || `HTTP ${res.status}`)
  }
  return data
}

function daysAgoIso(n) {
  const d = new Date(Date.now() - n * 86400000)
  return d.toISOString().slice(0, 10)
}

/** 数字太长没人看，给 MCP 的结果都做适度收敛。 */
function pickMetrics(m) {
  if (!m) return null
  return {
    calls: m.calls, errors: m.errors, errorRate: m.errorRate,
    inputTokens: m.inputTokens, outputTokens: m.outputTokens,
    cacheReadTokens: m.cacheReadTokens, cacheWriteTokens: m.cacheWriteTokens,
    reasoningTokens: m.reasoningTokens, totalTokens: m.totalTokens,
    cost: Number((m.cost || 0).toFixed(4)), costKnown: m.costKnown,
    avgTtftMs: m.avgTtftMs, avgTokensPerSec: m.avgTokensPerSec,
  }
}

// ── 工具实现 ──

const TOOLS = [
  // ── 项目管理（GitHub / Gitee）──
  {
    name: 'project_list',
    description: '列出全部项目卷宗：id、名称、状态（idea/active/paused/done）、进度、绑定仓库、最近动态。可按状态过滤。',
    inputSchema: { type: 'object', properties: { status: { type: 'string', enum: ['idea', 'active', 'paused', 'done'], description: '按状态过滤（可选）' } } },
    async run(args) {
      const st = await hub('GET', '/api/state?machine=__all__')
      let ps = st.projects || []
      if (args.status) ps = ps.filter((p) => p.status === args.status)
      return ps.map((p) => ({
        id: p.id, name: p.name, status: p.status, progress: p.progress,
        description: (p.description || '').slice(0, 120),
        repos: (p.repos || []).map((r) => `${r.provider}:${r.owner}/${r.repo}`),
        updatedAt: p.updatedAt, logCount: (p.log || []).length,
        latest: p.log?.length ? { at: p.log[p.log.length - 1].at, text: p.log[p.log.length - 1].text.slice(0, 100) } : null,
      }))
    },
  },
  {
    name: 'project_detail',
    description: '单个项目详情 + 最新进展时间线（Git 提交为主记录，含提交哈希/作者/文件增删）。',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string', description: '项目 id（如 PH-1）' }, limit: { type: 'number', description: '时间线条数上限，默认 15' } } },
    async run(args) {
      const r = await hub('GET', '/api/state?machine=__all__')
      const p = (r.projects || []).find((x) => x.id === args.id)
      if (!p) throw new Error('项目不存在: ' + args.id)
      const limit = Math.max(1, Math.min(100, args.limit || 15))
      return {
        id: p.id, name: p.name, status: p.status, progress: p.progress, description: p.description,
        repos: p.repos, createdAt: p.createdAt, updatedAt: p.updatedAt, lastGitSyncAt: p.lastGitSyncAt,
        timeline: [...(p.log || [])].slice(-limit).reverse().map((e) => ({
          at: e.at, kind: e.kind, text: e.text.slice(0, 160),
          commit: e.commit ? { short: e.commit.short, provider: e.commit.provider, repoName: e.commit.repoName, author: e.commit.author, subject: e.commit.subject, files: e.commit.files, insertions: e.commit.insertions, deletions: e.commit.deletions, url: e.commit.url } : undefined,
        })),
      }
    },
  },
  {
    name: 'open_pulls',
    description: '全部项目的待审拉取请求（Gitee + GitHub 双源合并），按更新时间排序。',
    inputSchema: { type: 'object', properties: {} },
    async run() {
      const d = await hub('GET', '/api/pulls')
      return (d.pulls || []).map((p) => ({
        repo: p.fullName, provider: p.provider, number: p.number, title: p.title,
        author: p.author, branch: p.branch, updatedAt: p.updatedAt, draft: p.draft, url: p.url,
      }))
    },
  },
  {
    name: 'repo_status',
    description: '某项目绑定仓库的远端状态：默认分支、公私、最后提交、可达性。',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string', description: '项目 id' } } },
    async run(args) {
      const d = await hub('GET', `/api/project/repos?id=${encodeURIComponent(args.id)}`)
      return (d.repos || []).map((r) => ({
        provider: r.provider, repo: r.fullName, ok: r.ok, branch: r.defaultBranch,
        private: r.isPrivate, lastCommitAt: r.lastCommitAt, lastSubject: (r.lastSubject || '').slice(0, 100),
        error: r.error, url: r.htmlUrl,
      }))
    },
  },
  // ── 用量统计 ──
  {
    name: 'usage_overview',
    description: '用量总览 KPI：调用次数、各类 token、估算成本、错误率。默认最近 30 天，可指定天数。',
    inputSchema: { type: 'object', properties: { days: { type: 'number', description: '统计窗口天数，默认 30' } } },
    async run(args) {
      const days = Math.max(1, Math.min(3650, args.days || 30))
      const r = await hub('GET', `/usage-analytics/overview?from=${daysAgoIso(days)}`)
      const d = r.data ?? r
      return { days, totals: pickMetrics(d.totals) }
    },
  },
  {
    name: 'usage_daily',
    description: '每天的 token 用量统计（按天一行：调用、输入/输出/缓存/推理 token、成本）。默认最近 14 天。',
    inputSchema: { type: 'object', properties: { days: { type: 'number', description: '天数，默认 14' } } },
    async run(args) {
      const days = Math.max(1, Math.min(365, args.days || 14))
      const r = await hub('GET', `/usage-analytics/timeseries?bucket=date&from=${daysAgoIso(days)}`)
      const d = r.data ?? r
      return (d.rows || []).map((row) => ({ date: row.date, metrics: pickMetrics(row.metrics) }))
    },
  },
  {
    name: 'usage_last_week',
    description: '最近一周使用量：7 天总 KPI + 每日明细 + 按机器/厂商的分布。',
    inputSchema: { type: 'object', properties: {} },
    async run() {
      const from = daysAgoIso(7)
      const [a, b] = await Promise.all([
        hub('GET', `/usage-analytics/overview?from=${from}`),
        hub('GET', `/usage-analytics/timeseries?bucket=date&from=${from}`),
      ])
      const ov = a.data ?? a
      const ts = b.data ?? b
      const daily = (ts.rows || []).map((row) => ({ date: row.date, calls: row.metrics.calls, totalTokens: row.metrics.totalTokens, cost: Number((row.metrics.cost || 0).toFixed(4)) }))
      const byMachine = (ov.machineTotals || ov.workspaceTotals || []).map((row) => ({ machine: row.machine ?? row.workspace, metrics: pickMetrics(row.metrics) }))
      const byVendor = (ov.vendorTotals || []).map((row) => ({ vendor: row.vendor, metrics: pickMetrics(row.metrics) }))
      return { window: '最近 7 天', totals: pickMetrics(ov.totals), daily, byMachine, byVendor }
    },
  },
  {
    name: 'usage_by',
    description: '按维度分组统计用量：machine（每台设备）/ vendor（供应商）/ model（模型），可组合，如 ["machine","model"]。',
    inputSchema: { type: 'object', required: ['dimensions'], properties: { dimensions: { type: 'array', items: { type: 'string', enum: ['date', 'machine', 'vendor', 'model'] }, description: '分组维度' }, days: { type: 'number', description: '窗口天数，默认 7' } } },
    async run(args) {
      const days = Math.max(1, Math.min(3650, args.days || 7))
      const dims = (args.dimensions || []).filter((x) => ['date', 'machine', 'vendor', 'model'].includes(x))
      if (!dims.length) throw new Error('至少一个有效维度')
      const r = await hub('GET', `/usage-analytics/overview?from=${daysAgoIso(days)}&groupBy=${dims.join(',')}`)
      const d = r.data ?? r
      return (d.rows || []).map((row) => {
        const out = {}
        for (const dim of dims) out[dim] = row[dim]
        out.metrics = pickMetrics(row.metrics)
        return out
      })
    },
  },
]

// ── MCP stdio JSON-RPC ──

const PROTOCOL = '2024-11-05'

function reply(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
}
function replyErr(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n')
}

const rl = createInterface({ input: process.stdin })
rl.on('line', (line) => {
  if (!line.trim()) return
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  const { id, method, params } = msg
  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: PROTOCOL,
      capabilities: { tools: {} },
      serverInfo: { name: 'project-hub', version: '0.1.0' },
    })
  }
  if (method === 'notifications/initialized' || method.startsWith('notifications/')) return
  if (method === 'ping') return reply(id, {})
  if (method === 'tools/list') {
    return reply(id, { tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) })
  }
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params?.name)
    if (!tool) return replyErr(id, -32602, '未知工具: ' + params?.name)
    void tool.run(params.arguments || {})
      .then((data) => reply(id, { content: [{ type: 'text', text: JSON.stringify(data, null, 1) }] }))
      .catch((e) => reply(id, { content: [{ type: 'text', text: '失败: ' + (e?.message || e) }], isError: true }))
    return
  }
  if (id !== undefined) return replyErr(id, -32601, '未实现: ' + method)
})

process.stderr.write(`project-hub MCP 就绪 → ${HUB_URL}（工具 ${TOOLS.length} 个）\n`)
