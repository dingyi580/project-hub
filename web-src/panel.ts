/**
 * project-hub 面板（独立网页版）。
 * 自 dsh 插件面板移植：保留皇家档案馆视觉与交互骨架，仓库层从
 * 「本地工作区探测」改为「远端 Gitee / GitHub 绑定」——纯闭源项目只绑
 * Gitee 私有仓库，开源项目 Gitee + GitHub 双绑，镜像提交按 hash 去重合并。
 */

type ProjectStatus = 'idea' | 'active' | 'paused' | 'done'
type ProviderKind = 'gitee' | 'github'

interface RepoRef {
  provider: ProviderKind
  owner: string
  repo: string
}

interface CommitInfo {
  hash: string
  short: string
  provider: ProviderKind
  owner: string
  repo: string
  repoName: string
  branch?: string
  author: string
  at: string
  subject: string
  body?: string
  files: number
  insertions: number
  deletions: number
  fileList?: string[]
  url?: string
}

interface ProgressEntry {
  id: string
  at: string
  kind: 'manual' | 'git-commit'
  text: string
  commit?: CommitInfo
}

interface Project {
  id: string
  name: string
  description: string
  status: ProjectStatus
  progress: number
  repos: RepoRef[]
  lastGitSyncAt?: string | null
  createdAt: string
  updatedAt: string
  log: ProgressEntry[]
}

interface RepoSummary {
  provider: ProviderKind
  fullName: string
  ok: boolean
  defaultBranch?: string
  description?: string
  isPrivate?: boolean
  htmlUrl?: string
  pushedAt?: string | null
  lastCommitAt?: string | null
  lastSubject?: string
  error?: string
}

interface ProvidersInfo {
  providers: Record<string, { label: string; configured: boolean }>
}

const API = '/api'

/** 插值进 innerHTML 前必须过一遍——提交信息里出现 < & " 会把结构拼碎。 */
function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string
  ))
}

const STATUS_CONFIG: Record<string, { label: string; seal: string; title: string; color: string; bg: string; border: string }> = {
  idea: {
    label: '构想', seal: '✨', title: '星芒·初生灵感',
    color: '#93a7d8', bg: 'rgba(147, 167, 216, 0.12)', border: 'rgba(147, 167, 216, 0.35)'
  },
  active: {
    label: '进行', seal: '⚜️', title: '皇家·全力督办',
    color: '#eed299', bg: 'rgba(238, 210, 153, 0.16)', border: 'rgba(211, 180, 119, 0.65)'
  },
  paused: {
    label: '静止', seal: '⏳', title: '沙漏·暂时封存',
    color: '#e2a85e', bg: 'rgba(226, 168, 94, 0.14)', border: 'rgba(226, 168, 94, 0.45)'
  },
  done: {
    label: '达成', seal: '👑', title: '桂冠·圆满陈列',
    color: '#7ee7c9', bg: 'rgba(126, 231, 201, 0.14)', border: 'rgba(126, 231, 201, 0.45)'
  },
}

const PROVIDER_META: Record<string, { label: string; color: string; bg: string }> = {
  gitee: { label: 'Gitee', color: '#8fd3ff', bg: 'rgba(80, 160, 220, 0.16)' },
  github: { label: 'GitHub', color: '#d6dde8', bg: 'rgba(200, 210, 225, 0.12)' },
}

function providerBadge(provider: string): string {
  const m = PROVIDER_META[provider]
  if (!m) return ''
  return `<span style="display:inline-block;padding:1px 7px;border-radius:99px;font-size:10px;font-weight:700;letter-spacing:.04em;color:${m.color};background:${m.bg};border:1px solid ${m.color}33;vertical-align:1px;">${m.label}</span>`
}

async function api(path: string, body?: unknown): Promise<any> {
  const res = await fetch(API + path, body === undefined
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (res.status === 401) {
    // 会话过期：整页回登录门，避免面板里到处弹错
    location.reload()
    throw new Error('登录已过期，正在返回登录')
  }
  const data = await res.json().catch(() => ({}))
  if (!data.ok) throw new Error(data.error || '请求失败')
  return data
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const sec = Math.floor(diff / 1000)
  if (sec < 60) return '片刻前'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} 分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小时前`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day} 天前`
  return iso.slice(0, 10)
}

export function ensureStyles(): void {
  const ID = 'dsh-project-hub-royal-archive-styles'
  if (document.getElementById(ID)) return
  const s = document.createElement('style')
  s.id = ID
  s.textContent = `
    /* ─── 沉浸式皇家档案馆背景 ─── */
    .dsh-ph-overlay {
      --gold-100: #fff9e6;
      --gold-200: #eed299;
      --gold-400: #c5a468;
      --gold-600: #9e7532;
      --navy-950: #060e24;
      --navy-900: #0a163a;
      --navy-850: #0f1f4d;
      --navy-800: #152a65;
      --porcelain: #f8f6f0;

      position: fixed; inset: 0; z-index: 99999;
      background:
        radial-gradient(ellipse at 50% 0%, rgba(30, 56, 126, 0.4) 0%, transparent 60%),
        radial-gradient(circle at 10% 90%, rgba(20, 36, 80, 0.5) 0%, transparent 50%),
        linear-gradient(180deg, #07102b 0%, #040918 100%);
      color: var(--porcelain);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Songti SC", "Hiragino Mincho ProN", serif;
      display: flex; flex-direction: column; opacity: 0; transform: scale(0.995);
      transition: opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1), transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
      box-sizing: border-box;
      overflow: hidden;
    }
    .dsh-ph-overlay.open { opacity: 1; transform: scale(1); }
    .dsh-ph-overlay * { box-sizing: border-box; }

    /* 顶部与底部的古典花纹装饰栏 */
    .dsh-ph-overlay::before {
      content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; z-index: 100;
      background: linear-gradient(90deg, transparent 0%, #9e7532 20%, #eed299 50%, #9e7532 80%, transparent 100%);
      box-shadow: 0 0 14px rgba(238, 210, 153, 0.6);
    }

    /* ─── 皇家档案馆顶部条 ─── */
    .dsh-ph-nav {
      display: flex; align-items: center; justify-content: space-between;
      padding: 16px 36px;
      background: rgba(10, 22, 58, 0.75);
      border-bottom: 1px solid rgba(225, 207, 170, 0.2);
      backdrop-filter: blur(16px);
      box-shadow: 0 4px 30px rgba(0, 0, 0, 0.4);
      flex-shrink: 0; position: relative;
    }
    .dsh-ph-brand { display: flex; align-items: center; gap: 16px; }
    .dsh-ph-crest {
      width: 42px; height: 42px; border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #fff7e0, #c5a468 60%, #855f20);
      display: flex; align-items: center; justify-content: center;
      font-size: 22px; color: #07102b; border: 1.5px solid #fff5d7;
      box-shadow: 0 0 16px rgba(238, 210, 153, 0.5), inset 0 2px 2px rgba(255, 255, 255, 0.8);
    }
    .dsh-ph-title-box { display: flex; flex-direction: column; }
    .dsh-ph-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', 'Source Han Serif SC', serif;
      font-size: 20px; font-weight: 700; color: #fffdf8; letter-spacing: 0.08em;
      text-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
    }
    .dsh-ph-subtitle {
      font-size: 11px; color: #9ab0da; letter-spacing: 0.05em; margin-top: 1px;
      font-family: -apple-system, sans-serif;
    }

    /* ─── 欧式按钮与操作体系 ─── */
    .dsh-ph-btn {
      padding: 8px 18px; border-radius: 6px; font-size: 13px; font-weight: 600;
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      border: 1px solid rgba(225, 207, 170, 0.35);
      background: rgba(18, 35, 78, 0.7); color: #f8f6f0;
      cursor: pointer; display: inline-flex; align-items: center; gap: 8px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.1);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .dsh-ph-btn:hover {
      background: rgba(30, 56, 126, 0.85); border-color: rgba(238, 210, 153, 0.8);
      color: #fff; transform: translateY(-1px);
      box-shadow: 0 4px 16px rgba(225, 191, 124, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.25);
    }
    .dsh-ph-btn:active { transform: translateY(0); }

    /* 鎏金烫印立项按钮 */
    .dsh-ph-btn-primary {
      background: linear-gradient(135deg, #fff2d1 0%, #d8b87e 40%, #a87f39 100%);
      border: 1px solid #ffffff; color: #08112e !important; font-weight: 800;
      box-shadow: 0 4px 16px rgba(197, 164, 104, 0.5), inset 0 1px 2px #ffffff;
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.4);
    }
    .dsh-ph-btn-primary:hover {
      background: linear-gradient(135deg, #ffffff 0%, #eed299 50%, #be914b 100%);
      box-shadow: 0 6px 22px rgba(238, 210, 153, 0.8);
    }

    .dsh-ph-btn-icon {
      width: 34px; height: 34px; padding: 0; justify-content: center;
      border-radius: 50%; font-size: 14px;
    }
    .dsh-ph-btn-close:hover {
      background: rgba(180, 40, 40, 0.35); border-color: #f87171; color: #fca5a5;
    }

    /* ─── 主陈列区布局 ─── */
    .dsh-ph-layout {
      flex: 1; overflow: hidden; display: flex;
    }

    /* 左侧工坊档案馆目录 (Cabinet Sidebar) */
    .dsh-ph-aside {
      width: 280px; flex-shrink: 0; overflow-y: auto;
      background: rgba(7, 16, 42, 0.65);
      border-right: 1px solid rgba(225, 207, 170, 0.18);
      display: flex; flex-direction: column; padding: 24px 20px;
      backdrop-filter: blur(12px);
    }
    .dsh-ph-aside-title {
      font-size: 11px; font-weight: 700; color: #eed299; letter-spacing: 0.12em;
      text-transform: uppercase; margin-bottom: 12px; font-family: Georgia, serif;
      display: flex; align-items: center; justify-content: space-between;
    }
    .dsh-ph-menu { display: flex; flex-direction: column; gap: 4px; }
    .dsh-ph-menu-item {
      padding: 10px 14px; border-radius: 8px; font-size: 13px; font-weight: 500;
      color: #9ab0da; background: transparent; border: 1px solid transparent;
      cursor: pointer; display: flex; align-items: center; justify-content: space-between;
      transition: all 0.18s ease; font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-menu-item:hover {
      color: #fff; background: rgba(225, 207, 170, 0.08); border-color: rgba(225, 207, 170, 0.15);
    }
    .dsh-ph-menu-item.active {
      background: linear-gradient(90deg, rgba(197, 164, 104, 0.22) 0%, rgba(197, 164, 104, 0.05) 100%);
      border-color: rgba(238, 210, 153, 0.45); color: #eed299; font-weight: 700;
      box-shadow: inset 3px 0 0 #eed299;
    }
    .dsh-ph-badge {
      font-size: 10px; padding: 2px 7px; border-radius: 10px;
      background: rgba(225, 207, 170, 0.12); color: #b5c1dd;
    }
    .dsh-ph-menu-item.active .dsh-ph-badge {
      background: #c5a468; color: #07102b; font-weight: 700;
    }

    /* 左侧底部档案概览统计 */
    .dsh-ph-aside-stats {
      margin-top: auto; flex-shrink: 0; padding: 18px 14px; border-radius: 10px;
      background: rgba(14, 28, 70, 0.5); border: 1px solid rgba(225, 207, 170, 0.15);
    }
    .dsh-ph-aside-stat-row {
      display: flex; justify-content: space-between; font-size: 12px; color: #9ab0da;
      margin-bottom: 6px; font-family: Georgia, serif;
    }
    .dsh-ph-aside-stat-row:last-child { margin-bottom: 0; }
    .dsh-ph-aside-stat-val { font-weight: 700; color: #eed299; }

    /* 右侧卷轴展示主体 (The Exhibition Gallery) */
    .dsh-ph-content {
      flex: 1; min-width: 0; overflow-y: auto; padding: 30px 42px 60px;
      display: flex; flex-direction: column;
    }
    .dsh-ph-content-header {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 28px; gap: 20px;
    }
    .dsh-ph-view-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      font-size: 22px; font-weight: 700; color: #fffdf8; letter-spacing: 0.04em;
    }
    .dsh-ph-search-bar {
      position: relative; width: 280px;
    }
    .dsh-ph-search-input {
      width: 100%; padding: 8px 14px 8px 34px; border-radius: 6px;
      border: 1px solid rgba(225, 207, 170, 0.25); background: rgba(9, 19, 51, 0.7);
      color: #f8f6f0; font-size: 13px; outline: none; transition: all 0.2s;
    }
    .dsh-ph-search-input:focus {
      border-color: #eed299; background: rgba(14, 28, 70, 0.95);
      box-shadow: 0 0 14px rgba(225, 191, 124, 0.3);
    }
    .dsh-ph-search-icon {
      position: absolute; left: 11px; top: 50%; transform: translateY(-50%);
      color: #eed299; font-size: 13px; opacity: 0.75; pointer-events: none;
    }

    /* ─── 古典典藏卡片网格 ─── */
    .dsh-ph-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 24px;
    }
    .dsh-ph-card {
      background:
        linear-gradient(135deg, rgba(20, 40, 95, 0.45) 0%, rgba(9, 20, 52, 0.6) 100%);
      border: 1px solid rgba(225, 207, 170, 0.22);
      border-radius: 12px; padding: 24px; cursor: pointer;
      display: flex; flex-direction: column; justify-content: space-between; position: relative;
      backdrop-filter: blur(10px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.04);
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    /* 卡片四角微型金饰印记 */
    .dsh-ph-card::before {
      content: '⚜'; position: absolute; top: 8px; right: 10px;
      font-size: 10px; color: rgba(225, 207, 170, 0.25); pointer-events: none;
      transition: all 0.2s;
    }
    .dsh-ph-card:hover {
      transform: translateY(-5px);
      background: linear-gradient(135deg, rgba(28, 54, 125, 0.65) 0%, rgba(13, 28, 72, 0.8) 100%);
      border-color: rgba(238, 210, 153, 0.7);
      box-shadow: 0 16px 40px rgba(2, 6, 20, 0.65), 0 0 18px rgba(225, 191, 124, 0.25);
    }
    .dsh-ph-card:hover::before { color: #eed299; }

    .dsh-ph-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
    .dsh-ph-card-id {
      font-family: Georgia, serif; font-size: 11px; font-weight: 700;
      color: #eed299; letter-spacing: 0.1em;
    }
    .dsh-ph-seal-tag {
      font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 4px;
      display: inline-flex; align-items: center; gap: 5px;
      font-family: Georgia, 'Songti SC', serif;
    }

    .dsh-ph-card-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', 'Source Han Serif SC', serif;
      font-size: 18px; font-weight: 700; color: #fffdf8; line-height: 1.4; margin-top: 4px;
    }
    .dsh-ph-card-desc {
      font-size: 13px; color: #9ab0da; line-height: 1.6; margin: 8px 0 20px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      min-height: 42px; font-family: -apple-system, sans-serif;
    }

    /* 沉金质感流光进度 */
    .dsh-ph-progress-box { margin-top: auto; }
    .dsh-ph-progress-info {
      display: flex; justify-content: space-between; font-size: 11px; color: #9ab0da;
      margin-bottom: 6px; font-family: Georgia, serif;
    }
    .dsh-ph-track {
      height: 6px; border-radius: 3px; background: rgba(5, 12, 34, 0.8);
      border: 1px solid rgba(225, 207, 170, 0.2); overflow: hidden; position: relative;
    }
    .dsh-ph-fill {
      height: 100%; border-radius: 2px;
      background: linear-gradient(90deg, #855f20 0%, #c5a468 50%, #fff4d1 100%);
      box-shadow: 0 0 10px rgba(238, 210, 153, 0.7);
      transition: width 0.35s ease;
    }
    .dsh-ph-card-foot {
      display: flex; align-items: center; justify-content: space-between;
      margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(225, 207, 170, 0.12);
      font-size: 11px; color: #788eb5;
    }
    .dsh-ph-ws-chips { display: flex; gap: 5px; flex-wrap: wrap; }
    .dsh-ph-ws-chip-sm {
      padding: 2px 7px; border-radius: 4px;
      background: rgba(225, 207, 170, 0.08); border: 1px solid rgba(225, 207, 170, 0.18);
      color: #eed299; font-size: 10px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }

    /* ─── 项目典藏卷轴详情 (Archival Scroll Dossier) ─── */
    .dsh-ph-dossier { max-width: 900px; margin: 0 auto; width: 100%; }
    .dsh-ph-dossier-panel {
      background:
        radial-gradient(ellipse at 50% 0%, rgba(28, 54, 125, 0.4) 0%, transparent 70%),
        linear-gradient(180deg, rgba(14, 28, 70, 0.85) 0%, rgba(8, 18, 48, 0.95) 100%);
      border: 1px solid rgba(225, 207, 170, 0.35);
      border-radius: 14px; padding: 36px 40px; backdrop-filter: blur(16px);
      box-shadow: 0 14px 44px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.05);
      position: relative;
    }
    .dsh-ph-dossier-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 20px;
      padding-bottom: 24px; border-bottom: 1px solid rgba(225, 207, 170, 0.2); margin-bottom: 26px;
    }
    .dsh-ph-dossier-title-edit {
      font-family: Georgia, 'Times New Roman', 'Songti SC', 'Source Han Serif SC', serif;
      font-size: 24px; font-weight: 700; color: #fffdf8; background: transparent;
      border: 1px solid transparent; border-radius: 6px; padding: 4px 8px; margin: -4px -8px; width: 100%;
      outline: none; transition: all 0.2s;
    }
    .dsh-ph-dossier-title-edit:focus {
      background: rgba(9, 18, 48, 0.9); border-color: #eed299;
      box-shadow: 0 0 12px rgba(225, 207, 170, 0.3);
    }
    .dsh-ph-meta-line { font-size: 12px; color: #8a9fc4; margin-top: 6px; }

    .dsh-ph-form-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 24px;
    }
    .dsh-ph-field-lbl {
      font-size: 12px; font-weight: 700; color: #eed299; margin-bottom: 7px; display: block;
      font-family: Georgia, serif; letter-spacing: 0.04em;
    }
    .dsh-ph-control {
      width: 100%; padding: 10px 14px; border-radius: 6px;
      border: 1px solid rgba(225, 207, 170, 0.28);
      background: rgba(8, 18, 48, 0.8); color: #f8f6f0; font-size: 13px; outline: none;
      transition: all 0.18s;
    }
    .dsh-ph-control:focus {
      border-color: #eed299; background: rgba(12, 25, 66, 0.95);
      box-shadow: 0 0 12px rgba(225, 207, 170, 0.3);
    }
    .dsh-ph-textarea { min-height: 90px; resize: vertical; line-height: 1.6; }

    /* 滑块与刻度 */
    .dsh-ph-range-row { display: flex; align-items: center; gap: 14px; }
    .dsh-ph-range {
      flex: 1; -webkit-appearance: none; appearance: none; height: 6px; border-radius: 3px;
      background: rgba(4, 10, 30, 0.85); border: 1px solid rgba(225, 207, 170, 0.25);
      outline: none; cursor: pointer;
    }
    .dsh-ph-range::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none; width: 18px; height: 18px; border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, #fffdf8, #c5a468);
      cursor: pointer; box-shadow: 0 0 12px rgba(238, 210, 153, 0.85);
      border: 2px solid #fff; transition: transform 0.1s;
    }
    .dsh-ph-range::-webkit-slider-thumb:hover { transform: scale(1.15); }
    .dsh-ph-range-val {
      font-size: 16px; font-weight: 700; color: #eed299; width: 46px; text-align: right;
      font-family: Georgia, serif;
    }

    .dsh-ph-shortcuts { display: flex; gap: 6px; margin-top: 8px; }
    .dsh-ph-sc-btn {
      padding: 3px 8px; font-size: 11px; border-radius: 4px;
      border: 1px solid rgba(225, 207, 170, 0.2);
      background: rgba(225, 207, 170, 0.06); color: #9ab0da; cursor: pointer;
      font-family: Georgia, serif;
    }
    .dsh-ph-sc-btn:hover {
      background: rgba(197, 164, 104, 0.25); color: #eed299; border-color: #eed299;
    }

    /* 工作区多选药丸 */
    .dsh-ph-ws-wrap { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
    .dsh-ph-ws-pill {
      padding: 6px 13px; border-radius: 6px; border: 1px solid rgba(225, 207, 170, 0.22);
      background: rgba(8, 18, 48, 0.65); color: #9ab0da; font-size: 12px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 6px; transition: all 0.18s;
    }
    .dsh-ph-ws-pill:hover { border-color: rgba(225, 207, 170, 0.45); color: #fff; }
    .dsh-ph-ws-pill.checked {
      background: rgba(197, 164, 104, 0.25); border-color: #eed299; color: #fff5d7; font-weight: 700;
      box-shadow: 0 0 12px rgba(197, 164, 104, 0.3);
    }

    /* 进展印记时间线 (The Chronology) */
    .dsh-ph-timeline-box { margin-top: 36px; }
    .dsh-ph-timeline-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      font-size: 16px; font-weight: 700; color: #eed299; margin-bottom: 18px;
      display: flex; align-items: center; justify-content: space-between;
    }
    .dsh-ph-composer { display: flex; gap: 10px; margin-bottom: 24px; }

    .dsh-ph-stream {
      position: relative; padding-left: 24px; display: flex; flex-direction: column; gap: 16px;
    }
    .dsh-ph-stream::before {
      content: ''; position: absolute; left: 8px; top: 6px; bottom: 6px; width: 2px;
      background: linear-gradient(180deg, rgba(238, 210, 153, 0.5), rgba(225, 207, 170, 0.05));
    }
    .dsh-ph-entry {
      position: relative; background: rgba(9, 20, 52, 0.6);
      border: 1px solid rgba(225, 207, 170, 0.16);
      border-radius: 8px; padding: 15px 18px; transition: all 0.18s;
    }
    .dsh-ph-entry:hover {
      background: rgba(15, 32, 78, 0.85); border-color: rgba(225, 207, 170, 0.4);
    }
    .dsh-ph-node-dot {
      position: absolute; left: -21px; top: 18px; width: 10px; height: 10px; border-radius: 50%;
      background: #eed299; border: 2px solid #060e24; box-shadow: 0 0 0 2px rgba(225, 207, 170, 0.4);
    }
    .dsh-ph-node-dot.auto {
      background: #7ee7c9; box-shadow: 0 0 0 2px rgba(126, 231, 201, 0.4);
    }
    .dsh-ph-entry-head {
      display: flex; justify-content: space-between; font-size: 11px; color: #788eb5; margin-bottom: 5px;
    }
    .dsh-ph-entry-source {
      color: #eed299; font-weight: 600; display: inline-flex; align-items: center; gap: 5px;
      font-family: Georgia, serif;
    }
    .dsh-ph-entry-text { font-size: 13px; color: #f8f6f0; line-height: 1.65; word-break: break-word; }

    /* ─── 沉金火漆 Modal 弹窗 ─── */
    .dsh-ph-modal-mask {
      position: fixed; inset: 0; z-index: 100000; background: rgba(2, 6, 20, 0.8);
      backdrop-filter: blur(10px); display: flex; align-items: center; justify-content: center;
      padding: 20px; opacity: 0; animation: dshPhFadeIn 0.2s forwards;
    }
    .dsh-ph-modal-card {
      width: 100%; max-width: 490px;
      background:
        radial-gradient(ellipse at 50% 0%, rgba(30, 56, 126, 0.5) 0%, transparent 80%),
        linear-gradient(180deg, #0e1e48 0%, #060e24 100%);
      border: 1px solid rgba(225, 207, 170, 0.45);
      border-radius: 14px; padding: 28px 32px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.8), 0 0 24px rgba(225, 191, 124, 0.3);
      transform: scale(0.96); animation: dshPhPopIn 0.2s forwards;
    }
    @keyframes dshPhFadeIn { to { opacity: 1; } }
    @keyframes dshPhPopIn { to { transform: scale(1); } }
    .dsh-ph-modal-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      font-size: 19px; font-weight: 700; color: #eed299; margin-bottom: 20px; letter-spacing: 0.04em;
    }
    .dsh-ph-modal-foot { display: flex; justify-content: flex-end; gap: 12px; margin-top: 24px; }

    /* ─── 典藏 Toast 浮层 ─── */
    .dsh-ph-toast {
      position: fixed; bottom: 36px; left: 50%; transform: translateX(-50%) translateY(20px);
      padding: 11px 24px; border-radius: 8px;
      background: rgba(10, 22, 58, 0.96);
      border: 1px solid rgba(225, 207, 170, 0.6);
      color: #fff4d1; font-size: 13px; font-weight: 600; font-family: Georgia, serif;
      box-shadow: 0 12px 34px rgba(0, 0, 0, 0.7), 0 0 16px rgba(225, 191, 124, 0.35);
      z-index: 100001; opacity: 0; pointer-events: none;
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1); backdrop-filter: blur(14px);
      display: flex; align-items: center; gap: 10px;
    }
    .dsh-ph-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

    /* 空状态 */
    .dsh-ph-empty { text-align: center; padding: 90px 20px; color: #788eb5; }
    .dsh-ph-empty-icon { font-size: 52px; margin-bottom: 14px; opacity: 0.85; }
    .dsh-ph-empty-text { font-size: 16px; color: #eed299; font-weight: 700; font-family: Georgia, serif; }

    /* ═══ 典藏计量司（用量分析页面 — 融入金鱼娘·皇家档案馆宫廷美学）═══ */
    .dsh-ph-ua { min-width: 0; max-width: 100%; font: 13px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #f8f6f0; }
    .dsh-ph-ua .dsh-ua-toolbar {
      display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 18px; color: #eed299;
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua select, .dsh-ph-ua input {
      background: rgba(9, 19, 51, 0.8); border: 1px solid rgba(225, 207, 170, 0.28);
      color: #f8f6f0; border-radius: 6px; padding: 7px 11px; max-width: 100%; outline: none;
      transition: all 0.18s ease; font-family: -apple-system, sans-serif;
    }
    .dsh-ph-ua select:focus, .dsh-ph-ua input:focus {
      border-color: #eed299; background: rgba(14, 28, 70, 0.95); box-shadow: 0 0 12px rgba(225, 191, 124, 0.25);
    }
    .dsh-ph-ua .dsh-ua-btn {
      border: 1px solid rgba(225, 207, 170, 0.35); background: rgba(18, 35, 78, 0.7);
      color: #f8f6f0; border-radius: 6px; padding: 7px 14px; cursor: pointer;
      font-family: Georgia, 'Songti SC', serif; font-weight: 600; font-size: 12px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.1);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .dsh-ph-ua .dsh-ua-btn:hover {
      background: rgba(30, 56, 126, 0.85); border-color: rgba(238, 210, 153, 0.8); color: #fff;
      transform: translateY(-1px); box-shadow: 0 4px 14px rgba(225, 191, 124, 0.25);
    }
    .dsh-ph-ua .dsh-ua-btn:active { transform: translateY(0); }

    /* KPI 典藏指标晶石卡片 */
    .dsh-ph-ua .dsh-ua-kpis {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-bottom: 18px;
    }
    .dsh-ph-ua .dsh-ua-card {
      background: linear-gradient(135deg, rgba(20, 40, 95, 0.5) 0%, rgba(9, 20, 52, 0.65) 100%);
      border: 1px solid rgba(225, 207, 170, 0.22); border-radius: 10px; padding: 12px 14px;
      min-width: 0; overflow: hidden; backdrop-filter: blur(10px);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25), inset 0 0 0 1px rgba(255, 255, 255, 0.04);
      position: relative; transition: all 0.2s ease;
    }
    .dsh-ph-ua .dsh-ua-card:hover {
      border-color: rgba(238, 210, 153, 0.6); transform: translateY(-2px);
      box-shadow: 0 8px 24px rgba(2, 6, 20, 0.5), 0 0 12px rgba(225, 191, 124, 0.2);
    }
    .dsh-ph-ua .dsh-ua-card b {
      font-size: 19px; display: block; color: #eed299; font-weight: 700;
      font-family: Georgia, 'Times New Roman', serif; letter-spacing: 0.02em;
      text-shadow: 0 0 10px rgba(238, 210, 153, 0.3);
    }
    .dsh-ph-ua .dsh-ua-card span { color: #9ab0da; font-size: 11px; font-weight: 500; font-family: Georgia, 'Songti SC', serif; }

    /* 沉浸式典藏分析面板 */
    .dsh-ph-ua .dsh-ua-panel {
      background: linear-gradient(180deg, rgba(14, 28, 70, 0.7) 0%, rgba(8, 18, 48, 0.85) 100%);
      border: 1px solid rgba(225, 207, 170, 0.25); border-radius: 12px; margin: 16px 0;
      overflow: hidden; min-width: 0; backdrop-filter: blur(12px);
      box-shadow: 0 8px 26px rgba(0, 0, 0, 0.35);
    }
    .dsh-ph-ua .dsh-ua-panel h3 {
      font-size: 14px; font-weight: 700; margin: 0; padding: 13px 18px;
      border-bottom: 1px solid rgba(225, 207, 170, 0.18); color: #fffdf8;
      font-family: Georgia, 'Songti SC', serif; letter-spacing: 0.04em;
      background: linear-gradient(90deg, rgba(197, 164, 104, 0.12) 0%, transparent 100%);
      display: flex; align-items: center; gap: 8px;
    }
    .dsh-ph-ua .dsh-ua-panel-body { padding: 16px 18px; overflow-x: auto; }

    /* ── Git 仓库板块 ── */
    .dsh-ph-repo-list { display: flex; flex-direction: column; gap: 10px; }
    .dsh-ph-repo {
      display: flex; align-items: center; gap: 14px; padding: 12px 16px;
      background: rgba(14, 28, 70, 0.55); border: 1px solid rgba(225, 207, 170, 0.18);
      border-radius: 9px;
    }
    .dsh-ph-repo.pinned { border-color: rgba(238, 210, 153, 0.6); background: rgba(197, 164, 104, 0.14); }
    .dsh-ph-repo-name {
      font-size: 13px; font-weight: 700; color: #fffdf8; font-family: Georgia, 'Songti SC', serif;
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    }
    .dsh-ph-repo-branch { font-size: 11px; font-weight: 600; color: #9ab0da; }
    .dsh-ph-repo-dirty { font-size: 11px; font-weight: 600; color: #eed299; }
    .dsh-ph-repo-clean { font-size: 11px; font-weight: 600; color: #7ee7c9; }
    .dsh-ph-repo-meta {
      font-size: 12px; color: #b5c1dd; margin-top: 5px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .dsh-ph-repo-path { font-size: 10px; color: #6f7c99; margin-top: 3px; font-family: ui-monospace, monospace; }
    .dsh-ph-repo-pin {
      flex: none; padding: 6px 12px; border-radius: 7px; cursor: pointer; font-size: 11px; font-weight: 600;
      color: #b5c1dd; background: rgba(9, 19, 51, 0.6); border: 1px solid rgba(225, 207, 170, 0.25);
      font-family: Georgia, 'Songti SC', serif; transition: all .18s ease;
    }
    .dsh-ph-repo-pin:hover { color: #eed299; border-color: rgba(238, 210, 153, 0.6); }
    .dsh-ph-repo-empty {
      padding: 16px 18px; border-radius: 9px; border: 1px dashed rgba(238, 210, 153, 0.4);
      background: rgba(14, 28, 70, 0.4);
    }
    .dsh-ph-repo-empty code {
      font-family: ui-monospace, monospace; font-size: 11px;
      background: rgba(9, 19, 51, 0.8); padding: 1px 5px; border-radius: 4px; color: #eed299;
    }
    .dsh-ph-repo-adder { display: flex; gap: 8px; margin-top: 10px; }
    .dsh-ph-repo-adder input { flex: 1; }

    /* ── 时间线分栏筛选 ── */
    .dsh-ph-tl-filters { display: flex; gap: 6px; flex-wrap: wrap; }
    .dsh-ph-tl-chip {
      padding: 4px 11px; border-radius: 20px; cursor: pointer; font-size: 11px; font-weight: 600;
      color: #9ab0da; background: rgba(9, 19, 51, 0.55); border: 1px solid rgba(225, 207, 170, 0.2);
      font-family: Georgia, 'Songti SC', serif; transition: all .18s ease;
    }
    .dsh-ph-tl-chip:hover { color: #eed299; }
    .dsh-ph-tl-chip.on { color: #07102b; background: #c5a468; border-color: #eed299; }

    /* ── Git 提交条目 ── */
    .dsh-ph-node-dot.git { background: #7ee7c9; box-shadow: 0 0 8px rgba(126, 231, 201, 0.7); }
    .dsh-ph-git-hash {
      font-family: ui-monospace, monospace; font-size: 11px; color: #07102b;
      background: #c5a468; padding: 1px 7px; border-radius: 4px; font-weight: 700;
    }
    .dsh-ph-git-stat {
      display: flex; gap: 12px; align-items: center; flex-wrap: wrap;
      margin-top: 7px; font-size: 11px; color: #9ab0da; font-family: ui-monospace, monospace;
    }
    .dsh-ph-git-stat .add { color: #7ee7c9; }
    .dsh-ph-git-stat .del { color: #fca5a5; }
    .dsh-ph-git-more {
      background: none; border: none; cursor: pointer; padding: 0;
      color: #eed299; font-size: 11px; text-decoration: underline; font-family: Georgia, serif;
    }
    .dsh-ph-git-files {
      margin-top: 8px; padding: 9px 12px; border-radius: 7px;
      background: rgba(5, 12, 34, 0.55); border: 1px solid rgba(225, 207, 170, 0.12);
      font-family: ui-monospace, monospace; font-size: 11px; color: #b5c1dd; line-height: 1.75;
      max-height: 220px; overflow: auto;
    }

    /* 鎏金流光柱状图 */
    .dsh-ph-ua .dsh-ua-chart {
      height: 155px; display: flex; align-items: end; gap: 4px; padding: 10px 4px 28px; min-width: 0;
      background: rgba(5, 12, 34, 0.4); border-radius: 8px; border: 1px solid rgba(225, 207, 170, 0.1);
    }
    .dsh-ph-ua .dsh-ua-bar {
      min-width: 6px; flex: 1;
      background: linear-gradient(180deg, #eed299 0%, #c5a468 45%, #7a5316 100%);
      border-radius: 3px 3px 0 0; position: relative;
      box-shadow: 0 0 8px rgba(238, 210, 153, 0.4);
      transition: opacity 0.15s, transform 0.15s;
    }
    .dsh-ph-ua .dsh-ua-bar:hover {
      transform: scaleY(1.05); filter: brightness(1.2);
    }
    .dsh-ph-ua .dsh-ua-bar i {
      position: absolute; bottom: -22px; left: 50%; transform: translateX(-50%);
      font-style: normal; font-size: 9px; color: #9ab0da; white-space: nowrap;
      font-family: Georgia, serif;
    }

    /* 图表顶部读数条 */
    .dsh-ph-ua .dsh-ua-readout {
      display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap;
      margin-bottom: 10px; font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-readout b {
      font-size: 19px; color: #eed299; letter-spacing: 0.02em;
      font-family: ui-monospace, monospace;
    }
    .dsh-ph-ua .dsh-ua-readout span { font-size: 12px; color: #9ab0da; }

    /* 热力图标题栏 */
    .dsh-ph-ua .dsh-ua-chart-head {
      display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
      flex-wrap: wrap; margin-bottom: 10px; font-size: 12px; color: #b5c1dd;
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-chart-head b { color: #eed299; }

    /* 热力图图例 */
    .dsh-ph-ua .dsh-ua-legend {
      display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
      margin-top: 12px; font-size: 11px; color: #b5c1dd; font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-legend-item { display: inline-flex; align-items: center; gap: 5px; }
    .dsh-ph-ua .dsh-ua-legend i {
      display: inline-block; width: 12px; height: 12px; border-radius: 2px; flex: none;
    }

    /* 定价表单：时效与联动提示 */
    .dsh-ph-ua .dsh-ua-editing {
      padding: 10px 14px; border-radius: 8px; margin-bottom: 14px;
      font-size: 12px; line-height: 1.7; color: #b5c1dd;
      background: rgba(197, 164, 104, 0.12); border: 1px solid rgba(238, 210, 153, 0.35);
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-editing b { color: #eed299; }
    .dsh-ph-ua .dsh-ua-hints { margin: 10px 0 16px; display: flex; flex-direction: column; gap: 4px; }
    .dsh-ph-ua .dsh-ua-hint {
      font-size: 11px; color: #8a9fc4; line-height: 1.7;
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-validity {
      margin-top: 18px; padding: 14px 16px; border-radius: 9px;
      background: rgba(9, 19, 51, 0.45); border: 1px solid rgba(225, 207, 170, 0.18);
    }
    .dsh-ph-ua .dsh-ua-validity-title {
      font-size: 12px; font-weight: 700; color: #eed299; margin-bottom: 12px;
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-validity-title .dsh-ua-muted { font-weight: normal; margin-left: 8px; }
    .dsh-ph-ua .dsh-ua-windows { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
    .dsh-ph-ua .dsh-ua-window-row { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #b5c1dd; }
    .dsh-ph-ua .dsh-ua-window-row input { width: 130px; }
    .dsh-ph-ua .dsh-ua-table td button { margin-left: 6px; }
    .dsh-ph-ua .dsh-ua-table td:first-child { white-space: pre-line; }

    /* 翡翠与金沙热力图 */
    .dsh-ph-ua .dsh-ua-heat {
      display: grid; grid-template-columns: repeat(53, minmax(8px, 1fr)); grid-auto-flow: column;
      grid-template-rows: repeat(7, 12px); gap: 3px; min-width: 540px; padding: 4px;
    }
    .dsh-ph-ua .dsh-ua-cell {
      border-radius: 2px; background: rgba(14, 28, 70, 0.6); min-width: 8px;
      border: 1px solid rgba(225, 207, 170, 0.08); transition: transform 0.1s;
    }
    .dsh-ph-ua .dsh-ua-cell:hover { transform: scale(1.25); z-index: 2; }
    .dsh-ph-ua .dsh-ua-cell[data-v="1"] { background: #1c4b5e; border-color: rgba(126, 231, 201, 0.3); }
    .dsh-ph-ua .dsh-ua-cell[data-v="2"] { background: #267c69; border-color: rgba(126, 231, 201, 0.5); }
    .dsh-ph-ua .dsh-ua-cell[data-v="3"] { background: #3ab789; box-shadow: 0 0 4px rgba(126, 231, 201, 0.5); }
    .dsh-ph-ua .dsh-ua-cell[data-v="4"] { background: #eed299; box-shadow: 0 0 6px rgba(238, 210, 153, 0.8); }

    /* 古典典藏表格 */
    .dsh-ph-ua .dsh-ua-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .dsh-ph-ua .dsh-ua-table th, .dsh-ph-ua .dsh-ua-table td {
      padding: 9px 12px; text-align: right; border-bottom: 1px solid rgba(225, 207, 170, 0.12);
      white-space: nowrap; font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-table tr:hover td { background: rgba(225, 207, 170, 0.06); color: #fff; }
    .dsh-ph-ua .dsh-ua-table th:first-child, .dsh-ph-ua .dsh-ua-table td:first-child { text-align: left; }
    .dsh-ph-ua .dsh-ua-table th {
      color: #eed299; font-weight: 700; font-size: 11px; letter-spacing: 0.05em;
      border-bottom: 1px solid rgba(225, 207, 170, 0.25); background: rgba(9, 19, 51, 0.5);
    }

    /* 树形节点 */
    .dsh-ph-ua .dsh-ua-tree { border-left: 1px solid rgba(225, 207, 170, 0.3); margin: 6px 0 0 14px; }
    .dsh-ph-ua .dsh-ua-node { padding: 8px 12px; border-bottom: 1px solid rgba(225, 207, 170, 0.1); }
    .dsh-ph-ua .dsh-ua-node strong { cursor: pointer; color: #eed299; font-family: Georgia, serif; }
    .dsh-ph-ua .dsh-ua-node strong:hover { color: #fff; text-decoration: underline; }
    .dsh-ph-ua .dsh-ua-node small { color: #9ab0da; margin-left: 10px; }

    /* 表单与交互 */
    .dsh-ph-ua .dsh-ua-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .dsh-ph-ua .dsh-ua-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .dsh-ph-ua .dsh-ua-field label { font-size: 11px; font-weight: 700; color: #eed299; font-family: Georgia, serif; }
    .dsh-ph-ua .dsh-ua-field.full { grid-column: 1 / -1; }
    .dsh-ph-ua .dsh-ua-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
    .dsh-ph-ua .dsh-ua-muted { color: #9ab0da; font-size: 12px; }
    @media (max-width: 900px) { .dsh-ph-ua .dsh-ua-form { grid-template-columns: 1fr; } }

    /* 左栏计量司分栏与其下的动作按钮 */
    .dsh-ph-aside-divider {
      margin: 14px 0 10px; border-top: 1px solid rgba(225, 207, 170, 0.18);
    }
    .dsh-ph-aside-actions { display: flex; gap: 8px; margin-top: 10px; }
    .dsh-ph-aside-actions button {
      flex: 1; padding: 7px 8px; border-radius: 7px; cursor: pointer;
      font-size: 11px; font-weight: 600; font-family: Georgia, 'Songti SC', serif;
      color: #b5c1dd; background: rgba(14, 28, 70, 0.55);
      border: 1px solid rgba(225, 207, 170, 0.22); transition: all 0.18s ease;
    }
    .dsh-ph-aside-actions button:hover { color: #eed299; border-color: rgba(238, 210, 153, 0.5); background: rgba(197, 164, 104, 0.16); }
    .dsh-ph-aside-actions button:disabled { opacity: 0.55; cursor: default; }
  `
  document.head.appendChild(s)
}

function showToast(msg: string, icon = '⚜️'): void {
  const t = document.createElement('div')
  t.className = 'dsh-ph-toast'
  t.innerHTML = `<span>${icon}</span> <span>${msg}</span>`
  document.body.appendChild(t)
  requestAnimationFrame(() => t.classList.add('show'))
  setTimeout(() => {
    t.classList.remove('show')
    setTimeout(() => t.remove(), 300)
  }, 2200)
}

// ═══ 面板主体 ═══

/** 组装全屏面板。独立网页场景不传 close（无退出按钮）；传了则显示 ✕。 */
export function buildOverlay(close?: () => void): HTMLElement {
  const root = document.createElement('div')
  root.className = 'dsh-ph-overlay'

  let state: { projects: Project[]; meta: { lastSyncAt: string | null } } = { projects: [], meta: { lastSyncAt: null } }
  let providers: ProvidersInfo['providers'] = {}
  let activeTab = 'all'
  let searchKeyword = ''
  let detailId: string | null = null
  let timelineFilter = 'all' // 全部 / git / manual

  // ─── 导航栏 ───
  const nav = document.createElement('div')
  nav.className = 'dsh-ph-nav'
  nav.innerHTML = `
    <div class="dsh-ph-brand">
      <div class="dsh-ph-crest">⚜️</div>
      <div class="dsh-ph-title-box">
        <div class="dsh-ph-title">皇家项目档案馆</div>
        <div class="dsh-ph-subtitle">ROYAL ARCHIVES · 以 Git 提交为准绳的卷宗编年</div>
      </div>
    </div>
    <div style="display:flex; align-items:center; gap:12px;">
      <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-new"><span>＋</span> 签署立项</button>
      <button class="dsh-ph-btn" id="btn-sync"><span>↻</span> 同步全部提交</button>
      <button class="dsh-ph-btn" id="btn-logout" title="退出登录"><span>👤</span> 退出</button>
      ${close ? '<button class="dsh-ph-btn dsh-ph-btn-icon dsh-ph-btn-close" id="btn-close" title="按 ESC 退出">✕</button>' : ''}
    </div>
  `
  root.appendChild(nav)

  const layout = document.createElement('div')
  layout.className = 'dsh-ph-layout'
  root.appendChild(layout)

  // ─── 左侧档案馆分类栏 ───
  const aside = document.createElement('div')
  aside.className = 'dsh-ph-aside'
  layout.appendChild(aside)

  // ─── 右侧卷轴展示主体 ───
  const content = document.createElement('div')
  content.className = 'dsh-ph-content'
  layout.appendChild(content)

  nav.querySelector('#btn-close')?.addEventListener('click', () => close?.())

  nav.querySelector('#btn-logout')?.addEventListener('click', async () => {
    try { await api('/auth/logout', {}) } catch { /* 会话已失效也一样回登录 */ }
    location.reload()
  })

  const btnSync = nav.querySelector('#btn-sync') as HTMLButtonElement
  btnSync?.addEventListener('click', async () => {
    btnSync.disabled = true
    btnSync.innerHTML = `<span>⏳</span> 同步中…`
    try {
      const res = await api('/sync', {})
      const imported = (res.imported ?? []).length
      showToast(
        imported > 0
          ? `同步完成：自动立项 ${imported} 个项目，新增 ${res.added ?? 0} 条提交`
          : `同步完成：新增 ${res.added ?? 0} 条提交`,
        (res.added ?? 0) > 0 || imported > 0 ? '📦' : 'ℹ️',
      )
      await refresh()
    } catch (e: any) {
      showToast('同步失败: ' + e.message, '⚠️')
    } finally {
      btnSync.disabled = false
      btnSync.innerHTML = `<span>↻</span> 同步全部提交`
    }
  })

  nav.querySelector('#btn-new')?.addEventListener('click', () => openCreateModal())

  // ─── 新建立项 Modal ───
  function openCreateModal(): void {
    const mask = document.createElement('div')
    mask.className = 'dsh-ph-modal-mask'
    mask.innerHTML = `
      <div class="dsh-ph-modal-card">
        <div class="dsh-ph-modal-title">⚜️ 签署全新项目卷轴</div>
        <div style="margin-bottom: 16px;">
          <label class="dsh-ph-field-lbl">项目典藏名称 *</label>
          <input type="text" id="new-name" class="dsh-ph-control" placeholder="例如：金鱼娘工作流重构 / 知识库索引优化..." autofocus />
        </div>
        <div style="margin-bottom: 16px;">
          <label class="dsh-ph-field-lbl">初始印章状态</label>
          <select id="new-status" class="dsh-ph-control">
            <option value="idea">✨ 星芒·初生灵感 (构想)</option>
            <option value="active" selected>⚜️ 皇家·全力督办 (推进中)</option>
            <option value="paused">⏳ 沙漏·暂时封存 (搁置)</option>
            <option value="done">👑 桂冠·圆满陈列 (已完成)</option>
          </select>
        </div>
        <div style="margin-bottom: 16px;">
          <label class="dsh-ph-field-lbl">卷宗背景与规划目标</label>
          <textarea id="new-desc" class="dsh-ph-control dsh-ph-textarea" placeholder="记录这份卷宗的核心背景、里程碑与预期成效..."></textarea>
        </div>
        <div style="font-size:12px;color:#8a9fc4;line-height:1.7;margin-bottom:8px;">
          立项后进入详情页绑定仓库：纯闭源项目绑 Gitee 私有仓库；有开源部分的项目 Gitee + GitHub 各绑一个，镜像提交自动合并。
        </div>
        <div class="dsh-ph-modal-foot">
          <button class="dsh-ph-btn" id="modal-cancel">搁置</button>
          <button class="dsh-ph-btn dsh-ph-btn-primary" id="modal-submit">烫印立项</button>
        </div>
      </div>
    `
    document.body.appendChild(mask)

    const nameIn = mask.querySelector('#new-name') as HTMLInputElement
    const statusIn = mask.querySelector('#new-status') as HTMLSelectElement
    const descIn = mask.querySelector('#new-desc') as HTMLTextAreaElement

    const closeMask = () => mask.remove()
    mask.querySelector('#modal-cancel')?.addEventListener('click', closeMask)
    mask.addEventListener('click', (e) => { if (e.target === mask) closeMask() })

    mask.querySelector('#modal-submit')?.addEventListener('click', async () => {
      const name = nameIn.value.trim()
      if (!name) { nameIn.focus(); return }
      try {
        const res = await api('/project', {
          name, status: statusIn.value, description: descIn.value.trim()
        })
        closeMask()
        showToast(`项目「${res.project.name}」已烫印入库`, '⚜️')
        detailId = res.project.id
        await refresh()
      } catch (e: any) {
        showToast(e.message, '⚠️')
      }
    })
  }

  // ─── 确认删除 Modal ───
  function confirmModal(title: string, msg: string, onConfirm: () => void): void {
    const mask = document.createElement('div')
    mask.className = 'dsh-ph-modal-mask'
    mask.innerHTML = `
      <div class="dsh-ph-modal-card" style="max-width: 400px;">
        <div class="dsh-ph-modal-title" style="color: #f87171;">⚠️ ${title}</div>
        <div style="font-size: 13px; color: #9ab0da; line-height: 1.6;">${msg}</div>
        <div class="dsh-ph-modal-foot">
          <button class="dsh-ph-btn" id="conf-cancel">取消</button>
          <button class="dsh-ph-btn" id="conf-ok" style="background: #991b1b; border-color: #f87171; color: #fff;">确认销毁</button>
        </div>
      </div>
    `
    document.body.appendChild(mask)
    mask.querySelector('#conf-cancel')?.addEventListener('click', () => mask.remove())
    mask.querySelector('#conf-ok')?.addEventListener('click', () => {
      mask.remove()
      onConfirm()
    })
  }

  // ─── 渲染左侧导航 ───
  function renderAside(): void {
    aside.innerHTML = ''

    const counts = { total: state.projects.length, active: 0, idea: 0, done: 0, paused: 0 }
    for (const p of state.projects) {
      if (counts[p.status] !== undefined) counts[p.status]++
    }
    const repoCount = new Set(state.projects.flatMap((p) => p.repos.map((r) => `${r.provider}/${r.owner}/${r.repo}`))).size
    const provRows = Object.entries(providers).map(([k, v]) => `
      <div class="dsh-ph-aside-stat-row">
        <span>${providerBadge(k)}</span>
        <span class="dsh-ph-aside-stat-val">${v.configured ? '✓ 已配置' : '— 未配置'}</span>
      </div>
    `).join('')

    aside.innerHTML = `
      <div class="dsh-ph-aside-title">
        <span>档案卷宗目录</span>
        <span>${counts.total} 卷</span>
      </div>
      <div class="dsh-ph-menu">
        <button class="dsh-ph-menu-item ${activeTab === 'all' && !detailId ? 'active' : ''}" data-tab="all">
          <span>📜 全部馆藏卷宗</span>
          <span class="dsh-ph-badge">${counts.total}</span>
        </button>
        <button class="dsh-ph-menu-item ${activeTab === 'active' && !detailId ? 'active' : ''}" data-tab="active">
          <span>⚜️ 皇家全力督办</span>
          <span class="dsh-ph-badge">${counts.active}</span>
        </button>
        <button class="dsh-ph-menu-item ${activeTab === 'idea' && !detailId ? 'active' : ''}" data-tab="idea">
          <span>✨ 初生灵感星芒</span>
          <span class="dsh-ph-badge">${counts.idea}</span>
        </button>
        <button class="dsh-ph-menu-item ${activeTab === 'paused' && !detailId ? 'active' : ''}" data-tab="paused">
          <span>⏳ 暂时封存沙漏</span>
          <span class="dsh-ph-badge">${counts.paused}</span>
        </button>
        <button class="dsh-ph-menu-item ${activeTab === 'done' && !detailId ? 'active' : ''}" data-tab="done">
          <span>👑 桂冠圆满陈列</span>
          <span class="dsh-ph-badge">${counts.done}</span>
        </button>
      </div>

      <div class="dsh-ph-aside-stats">
        <div style="font-size:11px; font-weight:700; color:#eed299; margin-bottom:10px; letter-spacing:0.06em; font-family:Georgia,serif;">
          馆藏总督概况
        </div>
        <div class="dsh-ph-aside-stat-row">
          <span>活跃督办率</span>
          <span class="dsh-ph-aside-stat-val">${counts.total ? Math.round((counts.active / counts.total) * 100) : 0}%</span>
        </div>
        <div class="dsh-ph-aside-stat-row">
          <span>圆满达成数</span>
          <span class="dsh-ph-aside-stat-val">${counts.done} 卷</span>
        </div>
        <div class="dsh-ph-aside-stat-row">
          <span>关联远端仓库</span>
          <span class="dsh-ph-aside-stat-val">${repoCount} 个</span>
        </div>
        <div style="height:1px;background:rgba(225,207,170,0.12);margin:10px 0;"></div>
        ${provRows}
      </div>
    `

    aside.querySelectorAll('.dsh-ph-menu-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-tab') || 'all'
        detailId = null
        render()
      })
    })
  }

  // ─── 渲染右侧项目网格 ───
  function renderGrid(): void {
    content.innerHTML = ''

    let list = state.projects.filter((p) => activeTab === 'all' || p.status === activeTab)
    if (searchKeyword) {
      list = list.filter((p) => p.name.toLowerCase().includes(searchKeyword) || p.description.toLowerCase().includes(searchKeyword))
    }

    const head = document.createElement('div')
    head.className = 'dsh-ph-content-header'
    const tabNameMap: Record<string, string> = {
      all: '全部馆藏卷宗', active: '皇家全力督办中', idea: '初生灵感星芒', paused: '暂时封存沙漏', done: '桂冠圆满陈列'
    }
    head.innerHTML = `
      <div class="dsh-ph-view-title">${tabNameMap[activeTab] || '卷宗列表'} (${list.length})</div>
      <div class="dsh-ph-search-bar">
        <span class="dsh-ph-search-icon">🔍</span>
        <input type="text" class="dsh-ph-search-input" placeholder="检索馆藏卷宗、描述..." value="${esc(searchKeyword)}" />
      </div>
    `
    const searchIn = head.querySelector('input') as HTMLInputElement
    searchIn.oninput = () => {
      searchKeyword = searchIn.value.trim().toLowerCase()
      renderGridBody()
    }
    content.appendChild(head)

    const bodyWrap = document.createElement('div')
    bodyWrap.id = 'grid-body'
    content.appendChild(bodyWrap)

    renderGridBody()
  }

  function renderGridBody(): void {
    const wrap = content.querySelector('#grid-body')
    if (!wrap) return
    wrap.innerHTML = ''

    let list = state.projects.filter((p) => activeTab === 'all' || p.status === activeTab)
    if (searchKeyword) {
      list = list.filter((p) => p.name.toLowerCase().includes(searchKeyword) || p.description.toLowerCase().includes(searchKeyword))
    }

    if (list.length === 0) {
      wrap.innerHTML = `
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">📜</div>
          <div class="dsh-ph-empty-text">${searchKeyword ? '未觅得匹配的卷宗印记' : '此处尚无卷宗入库'}</div>
          <div style="margin-top: 16px;">
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-empty-new">＋ 签署第一份卷轴</button>
          </div>
        </div>
      `
      wrap.querySelector('#btn-empty-new')?.addEventListener('click', openCreateModal)
      return
    }

    const grid = document.createElement('div')
    grid.className = 'dsh-ph-grid'

    for (const p of list) {
      const cfg = STATUS_CONFIG[p.status] || STATUS_CONFIG.idea
      const card = document.createElement('div')
      card.className = 'dsh-ph-card'
      card.onclick = () => {
        detailId = p.id
        render()
      }

      const repoChips = p.repos.length
        ? p.repos.map((r) => `<span class="dsh-ph-ws-chip-sm" title="${esc(r.provider + ':' + r.owner + '/' + r.repo)}">${providerBadge(r.provider)} ${esc(r.owner)}/${esc(r.repo)}</span>`).join(' ')
        : '<span style="color:#6f7c99;">未关联远端仓库</span>'

      card.innerHTML = `
        <div>
          <div class="dsh-ph-card-top">
            <span class="dsh-ph-card-id">${esc(p.id)}</span>
            <span class="dsh-ph-seal-tag" style="background:${cfg.bg}; color:${cfg.color}; border:1px solid ${cfg.border};">
              ${cfg.seal} ${cfg.label}
            </span>
          </div>
          <div class="dsh-ph-card-title">${esc(p.name)}</div>
          <div class="dsh-ph-card-desc">${esc(p.description) || '<span style="opacity:0.4;font-style:italic;">暂无详细背景记录</span>'}</div>
        </div>

        <div class="dsh-ph-progress-box">
          <div class="dsh-ph-progress-info">
            <span>督办达成度</span>
            <span style="font-weight:700; color:#eed299;">${p.progress}%</span>
          </div>
          <div class="dsh-ph-track">
            <div class="dsh-ph-fill" style="width: ${p.progress}%;"></div>
          </div>
          <div class="dsh-ph-card-foot">
            <div class="dsh-ph-ws-chips">${repoChips}</div>
            <span>${timeAgo(p.updatedAt)}</span>
          </div>
        </div>
      `
      grid.appendChild(card)
    }

    wrap.appendChild(grid)
  }

  /** 一条时间线印记。Git 提交是主记录，渲染得比手工记录更实。 */
  function renderEntry(entry: ProgressEntry): HTMLElement {
    const item = document.createElement('div')
    item.className = 'dsh-ph-entry'
    const when = `${timeAgo(entry.at)} · ${entry.at.slice(0, 16).replace('T', ' ')}`

    if (entry.kind === 'git-commit' && entry.commit) {
      const c = entry.commit
      const net = c.insertions - c.deletions
      item.innerHTML = `
        <div class="dsh-ph-node-dot git"></div>
        <div class="dsh-ph-entry-head">
          <span class="dsh-ph-entry-source">
            ${providerBadge(c.provider)}
            ${c.url
              ? `<a class="dsh-ph-git-hash" href="${esc(c.url)}" target="_blank" rel="noreferrer" style="text-decoration:none;">${esc(c.short)}</a>`
              : `<span class="dsh-ph-git-hash">${esc(c.short)}</span>`}
            <span style="color:#eed299;">📦 ${esc(c.repoName)}</span>
            ${c.branch ? `<span style="color:#8a9fc4;">· ⑂ ${esc(c.branch)}</span>` : ''}
            ${c.author ? `<span style="color:#8a9fc4;">· ${esc(c.author)}</span>` : ''}
          </span>
          <span>${when}</span>
        </div>
        <div class="dsh-ph-entry-text" style="font-weight:600;">${esc(c.subject)}</div>
        <div class="dsh-ph-git-stat">
          <span>${c.files} 文件</span>
          <span class="add">+${c.insertions}</span>
          <span class="del">-${c.deletions}</span>
          <span style="color:${net >= 0 ? '#7ee7c9' : '#fca5a5'};">净 ${net >= 0 ? '+' : ''}${net}</span>
          ${c.fileList && c.fileList.length ? '<button class="dsh-ph-git-more">展开改动文件</button>' : ''}
        </div>
      `
      if (c.fileList && c.fileList.length) {
        const files = document.createElement('div')
        files.className = 'dsh-ph-git-files'
        files.style.display = 'none'
        files.innerHTML = c.fileList.map((x) => `<div>${esc(x)}</div>`).join('')
          + (c.files > c.fileList.length ? `<div style="color:#8a9fc4;">…另有 ${c.files - c.fileList.length} 个文件</div>` : '')
        item.appendChild(files)
        const more = item.querySelector('.dsh-ph-git-more') as HTMLButtonElement
        more.onclick = () => {
          const on = files.style.display === 'none'
          files.style.display = on ? 'block' : 'none'
          more.textContent = on ? '收起改动文件' : '展开改动文件'
        }
      }
      return item
    }

    item.innerHTML = `
      <div class="dsh-ph-node-dot"></div>
      <div class="dsh-ph-entry-head">
        <span class="dsh-ph-entry-source">✍️ 手工记录</span>
        <span>${when}</span>
      </div>
      <div class="dsh-ph-entry-text">${esc(entry.text)}</div>
    `
    return item
  }

  /**
   * 仓库板块：远端绑定列表（Gitee / GitHub）+ 绑定/解绑。
   * 仓库不可达时明确写出原因，不能一片空白。
   */
  async function renderRepoBox(box: HTMLElement, p: Project): Promise<void> {
    let repos: RepoSummary[] = []
    try {
      const r = await api(`/project/repos?id=${encodeURIComponent(p.id)}`)
      repos = r.repos ?? []
    } catch (e: any) {
      box.innerHTML = `<div style="font-size:12px;color:#fca5a5;">仓库勘查失败：${esc(e.message)}</div>`
      return
    }

    box.textContent = ''
    if (p.repos.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'dsh-ph-repo-empty'
      empty.innerHTML = `
        <div style="font-size:13px;color:#eed299;font-weight:600;margin-bottom:6px;">尚未绑定远端仓库</div>
        <div style="font-size:12px;color:#8a9fc4;line-height:1.7;">
          进展时间线以仓库提交为准绳——没有绑定就没有编年记录。<br>
          纯闭源项目绑 Gitee 私有仓库即可；有开源部分的项目把 Gitee 和 GitHub 各绑一个，镜像提交自动按 hash 合并。
        </div>
      `
      box.appendChild(empty)
    } else {
      const list = document.createElement('div')
      list.className = 'dsh-ph-repo-list'
      for (let i = 0; i < p.repos.length; i++) {
        const ref = p.repos[i]
        const r = repos[i]
        const card = document.createElement('div')
        card.className = 'dsh-ph-repo'
        const metaHtml = !r
          ? '<div class="dsh-ph-repo-meta">状态未知</div>'
          : r.ok
            ? `
              <div class="dsh-ph-repo-meta">
                ${r.lastCommitAt ? `最后提交 ${timeAgo(r.lastCommitAt)}：${esc(r.lastSubject || '')}` : '尚无提交'}
              </div>
              ${r.description ? `<div class="dsh-ph-repo-meta" style="opacity:0.75;">${esc(r.description)}</div>` : ''}
            `
            : `<div class="dsh-ph-repo-meta" style="color:#fca5a5;">⚠️ ${esc(r.error || '无法访问')}</div>`
        card.innerHTML = `
          <div style="min-width:0;flex:1;">
            <div class="dsh-ph-repo-name">
              ${providerBadge(ref.provider)}
              ${r?.htmlUrl
                ? `<a href="${esc(r.htmlUrl)}" target="_blank" rel="noreferrer" style="color:#fffdf8;text-decoration:none;">${esc(ref.owner)}/${esc(ref.repo)}</a>`
                : `<span>${esc(ref.owner)}/${esc(ref.repo)}</span>`}
              ${r?.ok && r.defaultBranch ? `<span class="dsh-ph-repo-branch">⑂ ${esc(r.defaultBranch)}</span>` : ''}
              ${r?.ok ? (r.isPrivate ? '<span class="dsh-ph-repo-dirty">🔒 私有</span>' : '<span class="dsh-ph-repo-clean">🌍 公开</span>') : ''}
            </div>
            ${metaHtml}
          </div>
          <button class="dsh-ph-repo-pin">解除绑定</button>
        `
        const unpin = card.querySelector('.dsh-ph-repo-pin') as HTMLButtonElement
        unpin.onclick = async () => {
          const next = p.repos.filter((x) => !(x.provider === ref.provider && x.owner === ref.owner && x.repo === ref.repo))
          try {
            await api('/project/update', { id: p.id, repos: next.map((x) => `${x.provider}:${x.owner}/${x.repo}`) })
            showToast('已解除绑定', '📦')
            await refresh()
          } catch (e: any) { showToast(e.message, '⚠️') }
        }
        list.appendChild(card)
      }
      box.appendChild(list)
    }

    // 绑定新仓库
    const adder = document.createElement('div')
    adder.className = 'dsh-ph-repo-adder'
    adder.innerHTML = `
      <input type="text" class="dsh-ph-control" placeholder="绑定仓库：https://gitee.com/owner/repo 或 github:owner/repo" />
      <button class="dsh-ph-btn">绑定</button>
    `
    const input = adder.querySelector('input') as HTMLInputElement
    const btn = adder.querySelector('button') as HTMLButtonElement
    const add = async () => {
      const v = input.value.trim()
      if (!v) return
      try {
        await api('/project/update', { id: p.id, repos: [...p.repos.map((x) => `${x.provider}:${x.owner}/${x.repo}`), v] })
        showToast('仓库已绑定', '📦')
        await refresh()
      } catch (e: any) { showToast(e.message, '⚠️') }
    }
    btn.onclick = add
    input.onkeydown = (e) => { if (e.key === 'Enter') void add() }
    box.appendChild(adder)
  }

  // ─── 渲染详情页 ───
  function renderDetail(): void {
    const p = state.projects.find((x) => x.id === detailId)
    if (!p) {
      detailId = null
      render()
      return
    }

    content.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'dsh-ph-dossier'

    wrap.innerHTML = `
      <div style="margin-bottom: 18px;">
        <button class="dsh-ph-btn" id="btn-back"><span>←</span> 返回卷宗陈列</button>
      </div>

      <div class="dsh-ph-dossier-panel">
        <div class="dsh-ph-dossier-head">
          <div style="flex: 1;">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
              <span class="dsh-ph-card-id">${esc(p.id)}</span>
              <span style="font-size:12px; color:#8a9fc4;">· 始建于 ${esc(p.createdAt.slice(0, 10))}</span>
            </div>
            <input type="text" id="detail-name" class="dsh-ph-dossier-title-edit" value="${esc(p.name)}" />
          </div>
          <div>
            <button class="dsh-ph-btn" id="btn-pass" title="修改登录密码" style="padding:6px 10px;font-size:12px;"><span>🔑</span> 改密</button>
            <button class="dsh-ph-btn" id="btn-del" style="color: #fca5a5; border-color: rgba(239, 68, 68, 0.45); background: rgba(180, 50, 50, 0.25);">
              <span>🗑️</span> 销毁卷宗
            </button>
          </div>
        </div>

        <div class="dsh-ph-form-grid">
          <div>
            <label class="dsh-ph-field-lbl">卷宗状态印记</label>
            <select id="detail-status" class="dsh-ph-control">
              ${Object.entries(STATUS_CONFIG).map(([k, v]) => `
                <option value="${k}" ${k === p.status ? 'selected' : ''}>${v.seal} ${v.title}</option>
              `).join('')}
            </select>
          </div>

          <div>
            <label class="dsh-ph-field-lbl">督办达成度</label>
            <div class="dsh-ph-range-row">
              <input type="range" id="detail-progress" class="dsh-ph-range" min="0" max="100" value="${p.progress}" />
              <span class="dsh-ph-range-val" id="progress-val">${p.progress}%</span>
            </div>
            <div class="dsh-ph-shortcuts">
              <button class="dsh-ph-sc-btn" data-pct="0">0%</button>
              <button class="dsh-ph-sc-btn" data-pct="25">25%</button>
              <button class="dsh-ph-sc-btn" data-pct="50">50%</button>
              <button class="dsh-ph-sc-btn" data-pct="75">75%</button>
              <button class="dsh-ph-sc-btn" data-pct="100">100%</button>
            </div>
          </div>
        </div>

        <div style="margin-bottom: 24px;">
          <label class="dsh-ph-field-lbl">卷宗背景与纲领目标</label>
          <textarea id="detail-desc" class="dsh-ph-control dsh-ph-textarea" placeholder="填写项目目标、关键里程碑、待办备忘...">${esc(p.description || '')}</textarea>
        </div>

        <!-- 代码仓库：项目进展的事实来源 -->
        <div style="margin-bottom: 30px;">
          <label class="dsh-ph-field-lbl" style="display:flex; align-items:center; justify-content:space-between;">
            <span>📦 关联远端仓库 <span style="font-weight:normal;color:#8a9fc4;">(进展以这些仓库的提交为准)</span></span>
            <button class="dsh-ph-btn" id="btn-git-sync" style="padding:5px 12px;font-size:11px;"><span>⟳</span> 拉取新提交</button>
          </label>
          <div id="repo-box"><div style="font-size:12px;color:#8a9fc4;padding:10px 0;">正在勘查仓库…</div></div>
        </div>

        <!-- 进展印记时间线 -->
        <div class="dsh-ph-timeline-box">
          <div class="dsh-ph-timeline-title">
            <span>🕒 编年史·进展印记 (${p.log.length})</span>
            <span class="dsh-ph-tl-filters" id="tl-filters"></span>
          </div>

          <div class="dsh-ph-composer">
            <input type="text" id="new-log-text" class="dsh-ph-control" placeholder="书写一条新的进展印记，按 Enter 烫印保存..." />
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-add-log">烫印印记</button>
          </div>

          <div class="dsh-ph-stream" id="timeline-stream"></div>
        </div>
      </div>
    `

    // 返回按钮
    wrap.querySelector('#btn-back')?.addEventListener('click', () => {
      detailId = null
      render()
    })

    // 修改密码
    wrap.querySelector('#btn-pass')?.addEventListener('click', () => openPasswordModal())

    // 删除按钮
    wrap.querySelector('#btn-del')?.addEventListener('click', () => {
      confirmModal('销毁项目卷宗', `确定彻底移除项目「${esc(p.name)}」吗？所有历史印记也将一并封存销毁。`, async () => {
        try {
          await api('/project/delete', { id: p.id })
          showToast('卷宗已销毁', '🗑️')
          detailId = null
          await refresh()
        } catch (e: any) {
          showToast(e.message, '⚠️')
        }
      })
    })

    // 名称修改
    const titleInput = wrap.querySelector('#detail-name') as HTMLInputElement
    titleInput?.addEventListener('change', async () => {
      const val = titleInput.value.trim()
      if (!val) return
      await api('/project/update', { id: p.id, name: val })
      showToast('卷宗名称已更新')
      await refresh()
    })

    // 状态修改
    const statusSel = wrap.querySelector('#detail-status') as HTMLSelectElement
    statusSel?.addEventListener('change', async () => {
      await api('/project/update', { id: p.id, status: statusSel.value })
      showToast(`状态已切换为 ${STATUS_CONFIG[statusSel.value]?.label || statusSel.value}`)
      await refresh()
    })

    // 进度调节
    const progressSlider = wrap.querySelector('#detail-progress') as HTMLInputElement
    const progressVal = wrap.querySelector('#progress-val') as HTMLElement
    progressSlider?.addEventListener('input', () => {
      progressVal.textContent = progressSlider.value + '%'
    })
    progressSlider?.addEventListener('change', async () => {
      await api('/project/update', { id: p.id, progress: Number(progressSlider.value) })
      await refresh()
    })

    // 进度快捷键
    wrap.querySelectorAll('.dsh-ph-sc-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const val = Number(btn.getAttribute('data-pct'))
        progressSlider.value = String(val)
        progressVal.textContent = val + '%'
        await api('/project/update', { id: p.id, progress: val })
        showToast(`进度设为 ${val}%`)
        await refresh()
      })
    })

    // 描述修改
    const descArea = wrap.querySelector('#detail-desc') as HTMLTextAreaElement
    descArea?.addEventListener('change', async () => {
      await api('/project/update', { id: p.id, description: descArea.value })
      showToast('卷宗描述已保存')
      await refresh()
    })

    // 增加进展印记
    const logInput = wrap.querySelector('#new-log-text') as HTMLInputElement
    const btnAddLog = wrap.querySelector('#btn-add-log') as HTMLButtonElement
    const handleAddLog = async () => {
      const text = logInput.value.trim()
      if (!text) return
      try {
        await api('/project/log', { id: p.id, text })
        logInput.value = ''
        showToast('进展印记已烫印入库', '⚜️')
        await refresh()
      } catch (e: any) {
        showToast(e.message, '⚠️')
      }
    }
    btnAddLog?.addEventListener('click', handleAddLog)
    logInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleAddLog() })

    // ── 仓库板块 ──
    const repoBox = wrap.querySelector('#repo-box') as HTMLElement
    void renderRepoBox(repoBox, p)

    const btnGitSync = wrap.querySelector('#btn-git-sync') as HTMLButtonElement
    btnGitSync?.addEventListener('click', async () => {
      btnGitSync.disabled = true
      const old = btnGitSync.innerHTML
      btnGitSync.innerHTML = '<span>⏳</span> 拉取中…'
      try {
        const r = await api('/project/sync', { id: p.id, full: true })
        const fails = (r.outcomes ?? []).filter((o: any) => !o.ok)
        if (fails.length) showToast(`部分仓库同步失败：${fails.map((o: any) => `${o.fullName}（${o.error}）`).join('；')}`, '⚠️')
        showToast(r.repos === 0 ? '未绑定仓库，无提交可拉' : `拉入 ${r.added} 条新提交（${r.repos} 个仓库）`, r.added ? '📦' : 'ℹ️')
        await refresh()
      } catch (e: any) {
        showToast(e.message, '⚠️')
      } finally {
        btnGitSync.disabled = false
        btnGitSync.innerHTML = old
      }
    })

    // ── 时间线：按类型分栏筛选 ──
    const stream = wrap.querySelector('#timeline-stream') as HTMLElement
    const filterBar = wrap.querySelector('#tl-filters') as HTMLElement
    const counts = {
      all: p.log.length,
      git: p.log.filter((e) => e.kind === 'git-commit').length,
      manual: p.log.filter((e) => e.kind === 'manual').length,
    }
    const FILTERS: Array<[string, string, number]> = [
      ['all', '全部', counts.all],
      ['git', '📦 Git 提交', counts.git],
      ['manual', '✍️ 手工', counts.manual],
    ]
    for (const [key, label, n] of FILTERS) {
      const b = document.createElement('button')
      b.className = 'dsh-ph-tl-chip' + (timelineFilter === key ? ' on' : '')
      b.textContent = `${label} ${n}`
      b.onclick = () => { timelineFilter = key; render() }
      filterBar.appendChild(b)
    }

    const visible = p.log.filter((e) => timelineFilter === 'all' || (timelineFilter === 'git' ? e.kind === 'git-commit' : e.kind === 'manual'))

    if (visible.length === 0) {
      stream.innerHTML = `
        <div style="padding: 28px 0; font-size:13px; color:#8a9fc4; text-align:center; font-family:Georgia,serif;">
          ${p.log.length === 0
            ? '尚无编年印记。绑定远端仓库后点「拉取新提交」，或手工记上一笔。'
            : '此分栏下暂无印记。'}
        </div>
      `
    } else {
      for (const entry of [...visible].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
        stream.appendChild(renderEntry(entry))
      }
    }

    content.appendChild(wrap)
  }

  // ─── 修改密码 Modal ───
  function openPasswordModal(): void {
    const mask = document.createElement('div')
    mask.className = 'dsh-ph-modal-mask'
    mask.innerHTML = `
      <div class="dsh-ph-modal-card" style="max-width:420px;">
        <div class="dsh-ph-modal-title">🔑 更换登录密钥</div>
        <div style="margin-bottom:14px;">
          <label class="dsh-ph-field-lbl">原密码</label>
          <input type="password" id="pass-old" class="dsh-ph-control" autocomplete="current-password" />
        </div>
        <div style="margin-bottom:14px;">
          <label class="dsh-ph-field-lbl">新密码（至少 6 位）</label>
          <input type="password" id="pass-new" class="dsh-ph-control" autocomplete="new-password" />
        </div>
        <div style="margin-bottom:8px;">
          <label class="dsh-ph-field-lbl">确认新密码</label>
          <input type="password" id="pass-new2" class="dsh-ph-control" autocomplete="new-password" />
        </div>
        <div class="dsh-ph-modal-foot">
          <button class="dsh-ph-btn" id="pass-cancel">取消</button>
          <button class="dsh-ph-btn dsh-ph-btn-primary" id="pass-ok">更换密钥</button>
        </div>
      </div>
    `
    document.body.appendChild(mask)
    mask.querySelector('#pass-cancel')?.addEventListener('click', () => mask.remove())
    mask.addEventListener('click', (e) => { if (e.target === mask) mask.remove() })
    mask.querySelector('#pass-ok')?.addEventListener('click', async () => {
      const oldP = (mask.querySelector('#pass-old') as HTMLInputElement).value
      const newP = (mask.querySelector('#pass-new') as HTMLInputElement).value
      const newP2 = (mask.querySelector('#pass-new2') as HTMLInputElement).value
      if (newP.length < 6) return showToast('新密码至少 6 位', '⚠️')
      if (newP !== newP2) return showToast('两次输入的新密码不一致', '⚠️')
      try {
        await api('/auth/password', { oldPassword: oldP, newPassword: newP })
        showToast('密码已更换，下次登录请使用新密码', '🔑')
        mask.remove()
      } catch (e: any) {
        showToast(e.message, '⚠️')
      }
    })
  }

  // ─── 统一视图渲染 ───
  function render(): void {
    renderAside()
    if (detailId) {
      renderDetail()
    } else {
      renderGrid()
    }
  }

  // ─── 数据刷新 ───
  async function refresh(): Promise<void> {
    try {
      const [st, prov] = await Promise.all([api('/state'), api('/providers')])
      state = {
        projects: st.projects ?? [],
        meta: st.meta ?? { lastSyncAt: null },
      }
      providers = prov.providers ?? {}
      render()
    } catch (e: any) {
      content.innerHTML = `
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">⚠️</div>
          <div class="dsh-ph-empty-text">加载项目卷宗失败: ${esc(e?.message || e)}</div>
        </div>
      `
    }
  }

  // 自动刷新：页面可见、没有正在编辑的输入框、没有弹窗时才刷
  setInterval(() => {
    if (document.hidden) return
    if (document.querySelector('.dsh-ph-modal-mask')) return
    const ae = document.activeElement
    if (ae && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName)) return
    void refresh()
  }, 60_000)

  content.innerHTML = `
    <div class="dsh-ph-empty">
      <div class="dsh-ph-empty-icon">⚜️</div>
      <div class="dsh-ph-empty-text">正在展开皇家档案馆卷轴...</div>
    </div>
  `
  void refresh()

  return root
}
