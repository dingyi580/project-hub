// 把主面板 + 5 个 variants 打包成单个自包含 HTML（演示用，可发送他人）。
// 用法：node scripts/build-gallery.mjs [快照文件]
//   快照文件 = 从服务器拉的 /api/state + 各项目 /api/project/repos（@@PH-n@@ 分隔），
//   不提供时用内置的极简假数据。
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const APPS = [
  { id: 'royal', label: '主方案', dir: '.' },
  { id: 'a', label: '方案 A', dir: 'variants/ui-a' },
  { id: 'b', label: '方案 B', dir: 'variants/ui-b' },
  { id: 'brutalist', label: '方案 C', dir: 'variants/ui-brutalist' },
  { id: 'chronos', label: '方案 D', dir: 'variants/ui-chronos' },
  { id: 'cyanotype', label: '方案 E', dir: 'variants/ui-cyanotype' },
]

// 标签名自动取自各应用 index.html 的 <title>（形如「星野观测台 · STELLAR OBSERVATORY」）
for (const a of APPS) {
  try {
    const html = readFileSync(join(root, a.dir, 'web', 'index.html'), 'utf8')
    const t = (html.match(/<title>([^<]+)<\/title>/i)?.[1] ?? a.label).trim()
    const [first, ...rest] = t.split('·')
    a.label = first.trim().slice(0, 12) || a.label
    a.desc = rest.join('·').trim()
  } catch { /* 保留 fallback */ }
}

// ── 演示数据 ──

function parseSnapshot(raw) {
  // expect 回显的 spawn 行里也带着标记字样，必须从 state JSON 起点之后找真分隔符
  const start = raw.indexOf('{"ok"')
  if (start < 0) throw new Error('快照里找不到 state JSON')
  const split = raw.indexOf('@@@SPLIT@@@', start)
  const state = JSON.parse(raw.slice(start, split < 0 ? undefined : split))
  const repos = {}
  const re = /@@(PH-\d+)@@\r?\n?([\s\S]*?)(?=@@PH-\d+@@|$)/g
  let m
  while ((m = re.exec(raw)) !== null) {
    const chunk = m[2].trim()
    if (!chunk.startsWith('{')) continue
    try { repos[m[1]] = JSON.parse(chunk).repos ?? [] } catch { /* 忽略坏块 */ }
  }
  return { state, repos }
}

/** 演示快照瘦身：每项目时间线只留最近 12 条，文件清单截到 6 条。 */
function slim(state) {
  const clone = JSON.parse(JSON.stringify(state))
  for (const p of clone.projects ?? []) {
    p.log = (p.log ?? []).slice(-12)
    for (const e of p.log) {
      if (e.commit?.fileList) e.commit.fileList = e.commit.fileList.slice(0, 6)
      if (e.commit?.body) e.commit.body = e.commit.body.slice(0, 120)
    }
  }
  return clone
}

const snapPath = process.argv[2] ?? '/tmp/demo-snapshot.raw'
let demo
if (existsSync(snapPath)) {
  try {
    const parsed = parseSnapshot(readFileSync(snapPath, 'utf8'))
    demo = { state: slim(parsed.state), repos: parsed.repos }
    console.log(`[gallery] 使用快照 ${snapPath}：${demo.state.projects.length} 个项目`)
  } catch (e) {
    console.warn('[gallery] 快照解析失败，回退假数据:', e.message)
  }
}
demo ??= {
  state: {
    ok: true,
    projects: [{
      id: 'PH-1', name: '演示项目', description: '快照不可用时展示的极简数据',
      status: 'active', progress: 40, repos: [{ provider: 'gitee', owner: 'demo', repo: 'demo' }],
      lastGitSyncAt: new Date().toISOString(), createdAt: '2026-09-01', updatedAt: new Date().toISOString(),
      log: [{ id: 'E1', at: new Date().toISOString(), kind: 'git-commit', text: 'demo · 00000000 提交示例', commit: { hash: '0'.repeat(40), short: '00000000', provider: 'gitee', owner: 'demo', repo: 'demo', repoName: 'demo/demo', author: 'demo', at: new Date().toISOString(), subject: '提交示例', files: 2, insertions: 10, deletions: 2 } }],
    }],
    meta: { lastSyncAt: new Date().toISOString() },
  },
  repos: {},
}

// ── 每个应用的 iframe 内容 ──

function appHtml(app) {
  const dir = join(root, app.dir)
  let html = readFileSync(join(dir, 'web', 'index.html'), 'utf8')
  // 内联脚本里出现 </script> 会提前闭合标签，必须转义（JS 字符串里 \/ 等价 /）
  const bundle = readFileSync(join(dir, 'web', 'main.js'), 'utf8').replace(/<\/script/gi, '<\\/script')

  html = html.replace(/<link\s+rel="icon"[^>]*>\s*/gi, '')          // 去 favicon 引用（srcdoc 里 404）
  html = html.replace(/<script[^>]*src=["']\/?main\.js["'][^>]*>\s*<\/script>/i, () =>
    `<script>${SHIM}<\/script>\n<script>${bundle}<\/script>`)

  if (!html.includes('SHIM_MARKER')) {
    // 上面的替换没命中时兜底：直接把入口追加到 body 末尾
    html = html.replace(/<\/body>/i, () => `<script>${SHIM}<\/script>\n<script>${bundle}<\/script>\n</body>`)
  }
  return html
}

const SHIM = `
var __DEMO__ = ${JSON.stringify(demo)};
(function () {
  var J = function (obj, status) {
    return Promise.resolve(new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json' } }));
  };
  var body = function (init) {
    try { return JSON.parse((init && init.body) || '{}') || {}; } catch (e) { return {}; }
  };
  var findP = function (id) { return __DEMO__.state.projects.find(function (p) { return p.id === id; }); };
  var now = function () { return new Date().toISOString(); };
  var parseRefs = function (arr) {
    return (Array.isArray(arr) ? arr : []).map(function (s) {
      var m = String(s).match(/^(gitee|github):([^/]+)\\/(.+)$/i);
      return m ? { provider: m[1].toLowerCase(), owner: m[2], repo: m[3] } : null;
    }).filter(Boolean);
  };
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var path = url.replace(/^[a-z]+:\\/\\/[^/]+/i, '').split('?')[0];
    var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var b = body(init);
    if (path === '/api/auth/me' || path === '/api/auth/login') return J({ ok: true, username: '演示访客' });
    if (path === '/api/auth/logout' || path === '/api/auth/password') return J({ ok: true });
    if (path === '/api/health') return J({ ok: true, uptime: 3600, providers: { gitee: true, github: false } });
    if (path === '/api/providers') return J({ ok: true, providers: { gitee: { label: 'Gitee', configured: true }, github: { label: 'GitHub', configured: false } } });
    if (path === '/api/state') return J(__DEMO__.state);
    if (path.indexOf('/api/project/repos') === 0) {
      var id = new URLSearchParams(url.split('?')[1] || '').get('id');
      return J({ ok: true, repos: __DEMO__.repos[id] || [], lastGitSyncAt: (__DEMO__.state.meta || {}).lastSyncAt || null });
    }
    if (path === '/api/sync' || path === '/api/project/sync') return J({ ok: true, added: 0, imported: [], repos: 1, projects: [] });
    if (path === '/api/validate-repo') return J({ ok: true, summary: { ok: true, provider: 'gitee', fullName: 'demo/repo' } });
    if (method === 'POST' && path === '/api/project') {
      var np = { id: 'PH-' + (__DEMO__.state.projects.length + 1), name: b.name || '未命名', description: b.description || '', status: b.status || 'idea', progress: 0, repos: parseRefs(b.repos), lastGitSyncAt: null, createdAt: now(), updatedAt: now(), log: [] };
      __DEMO__.state.projects.push(np);
      return J({ ok: true, project: np });
    }
    if (method === 'POST' && path === '/api/project/update') {
      var p = findP(String(b.id || ''));
      if (p) {
        ['name', 'description', 'status', 'progress'].forEach(function (k) { if (b[k] !== undefined) p[k] = b[k]; });
        if (b.repos !== undefined) p.repos = parseRefs(b.repos);
        p.updatedAt = now();
      }
      return J({ ok: true, project: p });
    }
    if (method === 'POST' && path === '/api/project/log') {
      var p2 = findP(String(b.id || ''));
      var entry = { id: 'E' + Date.now(), at: now(), kind: 'manual', text: String(b.text || '') };
      if (p2) { p2.log.push(entry); p2.updatedAt = now(); }
      return J({ ok: true, entry: entry });
    }
    if (method === 'POST' && path === '/api/project/delete') {
      __DEMO__.state.projects = __DEMO__.state.projects.filter(function (p) { return p.id !== String(b.id || ''); });
      return J({ ok: true });
    }
    if (method === 'POST') return J({ ok: true });
    return J({ ok: false, error: '演示模式：此接口未内置' }, 404);
  };
})();
/*! SHIM_MARKER */`

// ── 画廊壳 ──

const tabs = APPS.map((a, i) => `<button class="tab" data-app="${a.id}" title="${a.desc || a.label}">${i + 1}. ${a.label}</button>`).join('')

const shell = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>project-hub · 六款前端方案速览</title>
<style>
  html, body { margin: 0; height: 100%; background: #0b0f1a; color: #e8e4d8; font-family: -apple-system, "PingFang SC", "Songti SC", Georgia, serif; display: flex; flex-direction: column; }
  header { display: flex; align-items: center; gap: 16px; padding: 10px 18px; border-bottom: 1px solid #2a3350; background: #10162a; flex-wrap: wrap; }
  header h1 { font-size: 15px; margin: 0; letter-spacing: 0.08em; color: #d8c48a; font-weight: 700; }
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .tab { padding: 6px 14px; border-radius: 8px; border: 1px solid #2e3a5e; background: #16203c; color: #aab6d8; font-size: 13px; cursor: pointer; font-family: inherit; }
  .tab:hover { border-color: #58679a; color: #e8e4d8; }
  .tab.on { background: linear-gradient(135deg, #d8c48a, #b99e5f); color: #14192b; border-color: #d8c48a; font-weight: 700; }
  .hint { font-size: 11px; color: #6a7699; margin-left: auto; }
  iframe { flex: 1; width: 100%; border: 0; display: none; background: #04070f; }
  iframe.on { display: block; }
</style>
</head>
<body>
<header>
  <h1>⚜️ project-hub · 六款前端方案</h1>
  <nav class="tabs">${tabs}</nav>
  <span class="hint">演示模式 · 数据为快照，写操作不保存 · 数字键 1-6 切换</span>
</header>
<script>
var APPS = ${JSON.stringify(APPS.map((a) => ({ id: a.id })))};
var DATA = ${JSON.stringify(APPS.map((a) => Buffer.from(appHtml(a), 'utf8').toString('base64')))};
var built = {};
var current = null;
function show(id) {
  if (current === id) return;
  current = id;
  document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('on', t.dataset.app === id); });
  var frame = document.getElementById('app-' + id);
  if (!frame) {
    frame = document.createElement('iframe');
    frame.id = 'app-' + id;
    frame.srcdoc = b64utf8(DATA[APPS.findIndex(function (a) { return a.id === id; })]);
    document.body.appendChild(frame);
  }
  document.querySelectorAll('iframe').forEach(function (f) { f.classList.toggle('on', f.id === 'app-' + id); });
}
function b64utf8(s) {
  var bin = atob(s);
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}
document.querySelectorAll('.tab').forEach(function (t) { t.onclick = function () { show(t.dataset.app); }; });
window.addEventListener('keydown', function (e) {
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  var n = parseInt(e.key, 10);
  if (n >= 1 && n <= APPS.length) show(APPS[n - 1].id);
});
show('${APPS[0].id}');
</script>
</body>
</html>`

const out = join(root, 'gallery.html')
writeFileSync(out, shell)
console.log(`[gallery] 已生成 ${out}（${(shell.length / 1024).toFixed(0)} KB，含 6 款前端 + 演示数据）`)
