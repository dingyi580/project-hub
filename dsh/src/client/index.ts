/**
 * @dsh-external/dsh-project-hub — client 面板（sidebar.footer.action slot）。
 * 🌊 金鱼娘·皇家档案馆 (Royal Archival Portfolio Edition):
 *  - 融入深海女仆工坊原生古典艺术饰条与皇室纹章（Gold Crest / Archival Ribbon）
 *  - 欧式羊皮纸与古籍卷宗卡片布局，打破标准 CRUD 工具感
 *  - 维多利亚古典花体排版（Cinzel / Bodoni / Georgia / 仿宋）
 *  - 沉金火漆印章状态系统（Wax Seals）与流金沙漏时间线
 *  - 左右分栏“项目陈列室 (Cabinet of Curiosities)”画廊沉浸感
 */
import * as React from 'react'
import type { SlotsService } from '@deepseek-ai/dsh-client-ui-slots'

type ClientContext = {
  slots: SlotsService
}

export const inject = ['slots']

const API = '/dsh-project-hub/api'

// 引入金鱼娘主题同源的精致纹章与蕾丝 Base64
const ROYAL_CREST = 'data:image/webp;base64,UklGRpYqAABXRUJQVlA4WAoAAAAQAAAACwEAeAAAQUxQSGgKAAABwEZb27FJkq77ft6MjFRURhbS2Sjbtm3b7J4p27Zt27aRKtvtziw79d7Pff0Ifd/zPm/Uv5mImAA0XAAMWmjDPQ474YT/2WXbRUYOQKdFUEHvWLQIio6tM7f/ecOtdj1w/4M3GD0ACEhfgfVu+3gKu7TvPnzusm0WaEXHEFR6OaJB0bFt5GpHXfbu37/8gZ1///7tS0AlNcHQe9nRY4zRnZ1O++yFozafpwCAEKS3oqEIANAy946nPPreg=='

interface CommitInfo {
  hash: string
  short: string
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
}

interface ProgressEntry {
  id: string
  at: string
  kind: 'manual' | 'auto-archive' | 'git-commit'
  source?: string
  sessionId?: string
  text: string
  commit?: CommitInfo
}

interface RepoStatus {
  path: string
  name: string
  branch: string
  dirty: number
  ahead: number
  behind: number
  lastCommitAt: string | null
  lastSubject: string
}

interface Project {
  /** 以下四个只有服务端来的项目才有：本机项目没有设备概念。 */
  origin?: 'git' | 'device'
  machines?: string[]
  localPath?: string
  localId?: string
  id: string
  name: string
  description: string
  status: 'idea' | 'active' | 'paused' | 'done'
  progress: number
  workspaces: string[]
  repos?: string[]
  lastGitSyncAt?: string | null
  createdAt: string
  updatedAt: string
  log: ProgressEntry[]
}

interface Unassigned {
  sessionId: string
  title: string
  workspace?: string
  at: string
}

/** 插值进 innerHTML 前必须过一遍——提交信息里出现 < & " 会把结构拼碎。 */
function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string
  ))
}

interface Workspace {
  id: string
  path: string
  title: string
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

async function api(path: string, body?: unknown): Promise<any> {
  const res = await fetch(API + path, body === undefined
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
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

function ensureStyles(): void {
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
    /* 看服务器上的卷宗时进只读：远端卷宗只能看，改要回到它自己那台机上改 */
    .dsh-ph-readonly .dsh-ph-btn-danger,
    .dsh-ph-readonly .dsh-ph-detail-actions,
    .dsh-ph-readonly .dsh-ph-entry-form,
    .dsh-ph-readonly .dsh-ph-ws-picker { display: none !important; }
    .dsh-ph-readonly .dsh-ph-card { cursor: default; }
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
    /* 服务器视角下立项/归档是关着的，得让人看出来它关了 */
    .dsh-ph-btn:disabled, .dsh-ph-btn:disabled:hover {
      opacity: 0.38; cursor: not-allowed; transform: none; filter: grayscale(0.7);
      box-shadow: none;
    }

    /* 顶栏的来源/设备下拉：外形跟 .dsh-ph-btn 一致，只是把三角自己画上去，
       否则原生 select 一放进这排烫金按钮里就露馅。 */
    .dsh-ph-sel {
      appearance: none; -webkit-appearance: none;
      padding: 8px 30px 8px 14px; border-radius: 6px; font-size: 13px; font-weight: 600;
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      border: 1px solid rgba(225, 207, 170, 0.35);
      background-color: rgba(18, 35, 78, 0.7); color: #f8f6f0;
      background-image: linear-gradient(45deg, transparent 50%, rgba(238, 210, 153, 0.9) 50%),
                        linear-gradient(135deg, rgba(238, 210, 153, 0.9) 50%, transparent 50%);
      background-position: calc(100% - 16px) 52%, calc(100% - 11px) 52%;
      background-size: 5px 5px, 5px 5px;
      background-repeat: no-repeat;
      cursor: pointer; outline: none; max-width: 260px;
      text-overflow: ellipsis; white-space: nowrap;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.1);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .dsh-ph-sel:hover {
      background-color: rgba(30, 56, 126, 0.85); border-color: rgba(238, 210, 153, 0.8);
      color: #fff; transform: translateY(-1px);
    }
    .dsh-ph-sel:focus { border-color: #eed299; box-shadow: 0 0 12px rgba(225, 191, 124, 0.3); }
    .dsh-ph-sel option { background: #0b1738; color: #f8f6f0; font-family: -apple-system, sans-serif; }
    /* 顶栏一组：来源和设备贴在一起，读起来是一个整体控件 */
    .dsh-ph-scope { display: inline-flex; align-items: center; gap: 6px; }
    .dsh-ph-scope::before {
      content: '视野'; font-size: 11px; letter-spacing: 2px; color: rgba(238, 210, 153, 0.6);
      font-family: Georgia, 'Songti SC', serif; margin-right: 2px;
    }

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
    .dsh-ph-ua .dsh-ua-table th[data-sortable] { cursor: pointer; user-select: none; }
    .dsh-ph-ua .dsh-ua-table th[data-sortable]:hover { color: #fff; }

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

export function apply(ctx: ClientContext): void {
  ensureStyles()

  function ProjectHubButton(): React.ReactElement {
    const [open, setOpen] = React.useState(false)

    React.useEffect(() => {
      if (!open) return
      ensureStyles()
      const overlay = buildOverlay(() => setOpen(false))
      document.body.appendChild(overlay)
      requestAnimationFrame(() => overlay.classList.add('open'))

      const handleKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setOpen(false)
      }
      window.addEventListener('keydown', handleKey)
      return () => {
        window.removeEventListener('keydown', handleKey)
        overlay.classList.remove('open')
        setTimeout(() => overlay.remove(), 200)
      }
    }, [open])

    return React.createElement('button', {
      style: {
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
        padding: '6px 12px', border: '1px solid rgba(225, 207, 170, 0.45)', borderRadius: '6px',
        background: 'rgba(28, 44, 84, 0.85)', color: '#f8f6f0', cursor: 'pointer',
        fontSize: '12px', fontWeight: 600, width: '100%',
        fontFamily: "Georgia, 'Times New Roman', 'Songti SC', serif",
        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
        transition: 'all 0.2s ease',
      } as React.CSSProperties,
      title: '打开皇家档案馆·项目管理',
      onClick: () => setOpen(true),
    }, '⚜️ 项目管理')
  }

  ctx.effect(() => ctx.slots.inject('sidebar.footer.action', () =>
    ctx.slots.register({
      name: 'sidebar.footer.action',
      id: '@dsh-external/dsh-project-hub-panel',
      label: () => '项目管理',
    }, ProjectHubButton),
  ), '@dsh-external/dsh-project-hub: panel')
}

// ═══════════════════════════════════════════════════════════════════
// 典藏计量司 — 用量分析页面
//
// host 仍是独立的 @dsh-external/dsh-usage-analytics（/usage-analytics API），
// 这里只把它原来的三块前端（总览下钻 / 模型定价 / 工作区项目）搬进档案馆面板，
// 视觉沿用原插件的深蓝仪表盘，未做皇家档案馆化改造。
// ═══════════════════════════════════════════════════════════════════

const UA_API = '/usage-analytics'

/**
 * 看哪份数据：'local' = 本机 dsh 自己的库；'hub' = 自建服务端的汇总库。
 * 选 hub 时再配 uaMachine 决定看全部设备还是某一台（空 = 全部）。
 * 服务端数据不往本机复制——面板直接透过插件带令牌代取，避免双向同步那一堆坑。
 */
let uaSource: 'local' | 'hub' = 'local'
let uaMachine = ''
/** 设备筛选里的特殊档：服务端从远端拉的、还没归到任何机器上的项目。与服务端常量一致。 */
const UNMACHINED = '__unmachined__'
const ALL_PROJECTS = '__all__'
/** 服务端设备表 + 未归机计数，供顶栏下拉和卡片标签共用。 */
let uaMachineList: Array<{ id: string; title: string }> = []
let uaUnmachined = 0
let uaAllCount = 0
let uaOnDeviceCount = 0

async function uaApi(path: string, init?: RequestInit): Promise<any> {
  const isRead = !init?.method || init.method === 'GET'
  if (uaSource === 'hub' && isRead) {
    const [pathname, query] = path.split('?')
    const qs = new URLSearchParams(query || '')
    if (uaMachine) qs.set('machine', uaMachine)
    qs.set('path', UA_API + pathname)
    const res = await fetch(`${API}/hub/proxy?${qs.toString()}`)
    const payload = await res.json().catch(() => ({}))
    if (!res.ok || payload?.ok === false) throw new Error(payload?.error || '中枢接口请求失败')
    return payload.upstream?.data
  }
  const res = await fetch(UA_API + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers || {}) },
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok || payload?.ok === false) throw new Error(payload?.error?.message || '计量司接口请求失败')
  return payload.data
}

/** 服务端的设备清单（本机模式下用不上）。失败返回空数组，面板照常显示本机数据。 */
async function uaDevices(): Promise<Array<{ id: string; title: string }>> {
  try {
    const res = await fetch(`${API}/hub/proxy?path=${encodeURIComponent('/usage-analytics/devices')}`)
    const payload = await res.json().catch(() => ({}))
    if (!res.ok || payload?.ok === false) return []
    return (payload.upstream?.data?.devices ?? []).map((d: any) => ({ id: d.id, title: d.title || d.id }))
  } catch { return [] }
}

const uaFmt = (v: unknown, digits = 0): string =>
  Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: digits })
const uaMoney = (v: unknown, currency = 'USD'): string => `${currency} ${Number(v || 0).toFixed(4)}`
const uaMetricsText = (m: any): string =>
  `调用 ${uaFmt(m?.calls)} · Token ${uaFmt(m?.totalTokens)} · 成本 ${uaMoney(m?.cost)}`

function uaBtn(label: string): HTMLButtonElement {
  const b = document.createElement('button')
  b.className = 'dsh-ua-btn'
  b.textContent = label
  return b
}

function uaPanel(title: string): { section: HTMLElement; body: HTMLElement } {
  const section = document.createElement('section')
  section.className = 'dsh-ua-panel'
  const h = document.createElement('h3')
  h.textContent = title
  section.appendChild(h)
  const body = document.createElement('div')
  body.className = 'dsh-ua-panel-body'
  section.appendChild(body)
  return { section, body }
}

function uaField(label: string, control: HTMLElement, full = false): HTMLElement {
  const f = document.createElement('div')
  f.className = 'dsh-ua-field' + (full ? ' full' : '')
  const l = document.createElement('label')
  l.textContent = label
  f.append(l, control)
  return f
}

function renderUaKpis(el: HTMLElement, m: any): void {
  el.textContent = ''
  const rows: Array<[string, string]> = [
    ['调用次数', uaFmt(m.calls)],
    ['总 Token', uaFmt(m.totalTokens)],
    ['输入', uaFmt(m.inputTokens)],
    ['输出', uaFmt(m.outputTokens)],
    ['缓存读取', uaFmt(m.cacheReadTokens)],
    ['缓存写入', uaFmt(m.cacheWriteTokens)],
    ['推理', uaFmt(m.reasoningTokens)],
    ['估算费用', uaMoney(m.cost)],
    ['错误率', (Number(m.errorRate || 0) * 100).toFixed(2) + '%'],
    ['平均速度', m.avgTokensPerSec == null ? '—' : uaFmt(m.avgTokensPerSec, 2) + ' t/s'],
    ['峰值上下文', uaFmt(m.contextPeakTokens)],
    ['平均 TTFT', m.avgTtftMs == null ? '—' : uaFmt(m.avgTtftMs) + ' ms'],
  ]
  for (const [label, value] of rows) {
    const c = document.createElement('div')
    c.className = 'dsh-ua-card'
    const b = document.createElement('b')
    b.textContent = value
    const sp = document.createElement('span')
    sp.textContent = label
    c.append(b, sp)
    el.appendChild(c)
  }
}

function renderUaSummaries(el: HTMLElement, workspaceRows: any[], vendorRows: any[], workspaceModelRows: any[]): void {
  el.textContent = ''
  const sets: Array<[string, any[], string]> = [
    ['工作区总览', workspaceRows || [], 'workspace'],
    ['供应商总览', vendorRows || [], 'vendor'],
  ]
  for (const [title, rows, key] of sets) {
    const box = document.createElement('div')
    box.className = 'dsh-ua-card'
    const heading = document.createElement('span')
    heading.textContent = title
    box.appendChild(heading)
    for (const row of rows.slice(0, 4)) {
      const line = document.createElement('div')
      line.style.cssText = 'margin-top:5px;display:flex;justify-content:space-between;gap:8px'
      const label = document.createElement('span')
      label.textContent = row[key] || '—'
      const value = document.createElement('b')
      value.style.fontSize = '12px'
      value.textContent = `${uaFmt(row.metrics.totalTokens)} · ${uaMoney(row.metrics.cost)}`
      line.append(label, value)
      box.appendChild(line)
    }
    el.appendChild(box)
  }
  const modelBox = document.createElement('div')
  modelBox.className = 'dsh-ua-card'
  const modelTitle = document.createElement('span')
  modelTitle.textContent = '工作区内模型占比'
  modelBox.appendChild(modelTitle)
  const byWorkspace = new Map<string, any[]>()
  for (const row of workspaceModelRows || []) {
    const key = row.workspace || '—'
    if (!byWorkspace.has(key)) byWorkspace.set(key, [])
    byWorkspace.get(key)!.push(row)
  }
  for (const [workspace, rows] of byWorkspace) {
    const total = rows.reduce((n, row) => n + Number(row.metrics.totalTokens || 0), 0)
    const line = document.createElement('div')
    line.style.marginTop = '5px'
    line.textContent = workspace + ': '
    rows.slice(0, 4).forEach((row, i) => {
      if (i) line.append(' · ')
      const span = document.createElement('span')
      const pct = total ? (Number(row.metrics.totalTokens || 0) / total) * 100 : 0
      span.textContent = `${row.model} ${pct.toFixed(1)}%`
      line.appendChild(span)
    })
    modelBox.appendChild(line)
  }
  el.appendChild(modelBox)
}

/** 图表可选指标——趋势图和热力图共用同一套口径。 */
const UA_METRICS: Array<{ key: string; label: string; kind: 'count' | 'money' | 'rate' }> = [
  { key: 'calls', label: '调用次数', kind: 'count' },
  { key: 'totalTokens', label: '总 Token', kind: 'count' },
  { key: 'inputTokens', label: '输入 Token', kind: 'count' },
  { key: 'outputTokens', label: '输出 Token', kind: 'count' },
  { key: 'cost', label: '成本', kind: 'money' },
  { key: 'errors', label: '错误数', kind: 'count' },
  { key: 'errorRate', label: '错误率', kind: 'rate' },
]

function uaMetricMeta(key: string) {
  return UA_METRICS.find((m) => m.key === key) ?? UA_METRICS[0]
}

/** 按指标口径格式化——成本要带币种，错误率要带百分号，别混着显示。 */
function uaMetricValue(value: number, key: string): string {
  const meta = uaMetricMeta(key)
  if (meta.kind === 'money') return uaMoney(value)
  if (meta.kind === 'rate') return (value * 100).toFixed(2) + '%'
  return uaFmt(value)
}

/**
 * 趋势图。柱子高度按当前选中的口径画，顶部读数条给出具体数值——
 * 鼠标移到哪根柱子，顶部就显示那一格是多少；移开回到区间峰值。
 */
function renderUaTrend(body: HTMLElement, rows: any[], metric: string, bucketLabel: string): void {
  body.textContent = ''
  const meta = uaMetricMeta(metric)
  const data = rows.slice(-80)
  const valueOf = (r: any) => Number(r?.metrics?.[metric] || 0)
  const max = Math.max(1, ...data.map(valueOf))
  const peak = Math.max(0, ...data.map(valueOf))

  const readout = document.createElement('div')
  readout.className = 'dsh-ua-readout'
  const resetReadout = (): void => {
    readout.innerHTML = `<b>${esc(uaMetricValue(peak, metric))}</b><span>${esc(meta.label)}峰值 · 每根柱子 = 1 ${esc(bucketLabel)}</span>`
  }
  resetReadout()
  body.appendChild(readout)

  const chart = document.createElement('div')
  chart.className = 'dsh-ua-chart'
  data.forEach((r) => {
    const v = valueOf(r)
    const label = String(r.date || r.hour || '')
    const bar = document.createElement('div')
    bar.className = 'dsh-ua-bar'
    bar.style.height = `${Math.max(3, (v / max) * 100)}%`
    bar.title = `${label} ${uaMetricsText(r.metrics)}`
    bar.addEventListener('mouseenter', () => {
      readout.innerHTML = `<b>${esc(uaMetricValue(v, metric))}</b><span>${esc(meta.label)} · ${esc(label)}</span>`
    })
    bar.addEventListener('mouseleave', resetReadout)
    const i = document.createElement('i')
    i.textContent = label.slice(-5)
    bar.appendChild(i)
    chart.appendChild(bar)
  })
  body.appendChild(chart)
}

/**
 * 热力图。之前的分档写死成 <2/<5/<10——换成 Token 或成本口径后完全失真，
 * 而且没有图例，金色绿色各代表什么全靠猜。现在按当期非零值的分位数分档，
 * 并把每档的真实数值区间写进图例。
 */
function renderUaHeat(body: HTMLElement, days: any[], metric: string): void {
  body.textContent = ''
  const meta = uaMetricMeta(metric)
  const map = new Map(days.map((d) => [d.date, d]))
  const positives = days.map((d) => Number(d.value || 0)).filter((v) => v > 0).sort((a, b) => a - b)
  // 分位数分档：q(25/50/75/100)，数据稀疏时自动退化为更少的档位
  const quantile = (p: number) => positives.length ? positives[Math.min(positives.length - 1, Math.floor(p * positives.length))] : 0
  const cuts = [quantile(0.25), quantile(0.5), quantile(0.75)]
  const levelOf = (v: number): number => {
    if (v <= 0) return 0
    if (v <= cuts[0]) return 1
    if (v <= cuts[1]) return 2
    if (v <= cuts[2]) return 3
    return 4
  }

  const head = document.createElement('div')
  head.className = 'dsh-ua-chart-head'
  head.innerHTML = `<span>色阶口径：<b>${esc(meta.label)}</b></span><span class="dsh-ua-muted">近一年，每格 1 天</span>`
  body.appendChild(head)

  const grid = document.createElement('div')
  grid.className = 'dsh-ua-heat'
  for (let i = 370; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)
    const row = map.get(date)
    const value = Number(row?.value || 0)
    const cell = document.createElement('div')
    cell.className = 'dsh-ua-cell'
    cell.dataset.v = String(levelOf(value))
    cell.title = value > 0
      ? `${date}\n${meta.label}：${uaMetricValue(value, metric)}\n${uaMetricsText(row?.metrics ?? {})}`
      : `${date}\n无记录`
    grid.appendChild(cell)
  }
  body.appendChild(grid)

  // 图例：把每一档对应的真实区间写出来
  const legend = document.createElement('div')
  legend.className = 'dsh-ua-legend'
  // 数据稀疏时相邻分位会撞在同一个值上，重复档位没有信息量——按阈值去重后再画
  const bounds: Array<[number, string]> = [[0, '无记录']]
  let prev = 0
  cuts.forEach((cut, i) => {
    if (cut <= prev) return
    bounds.push([i + 1, `≤ ${uaMetricValue(cut, metric)}`])
    prev = cut
  })
  bounds.push([4, positives.length ? `> ${uaMetricValue(prev, metric)}（最高档）` : '无数据'])
  legend.innerHTML = `<span class="dsh-ua-muted">少</span>` + bounds.map(([lv, label]) =>
    `<span class="dsh-ua-legend-item"><i class="dsh-ua-cell" data-v="${lv}"></i>${esc(label)}</span>`
  ).join('') + `<span class="dsh-ua-muted">多</span>`
  body.appendChild(legend)
}

function uaTreeNode(node: any, depth: number): HTMLElement {
  const row = document.createElement('div')
  row.className = 'dsh-ua-node'
  row.style.marginLeft = `${Math.min(depth, 5) * 12}px`
  const strong = document.createElement('strong')
  strong.textContent = `${node.children?.length ? '▸ ' : '• '}${node.label}`
  const small = document.createElement('small')
  small.textContent = uaMetricsText(node.metrics || {})
  row.append(strong, small)
  let children: HTMLElement | null = null
  strong.onclick = () => {
    if (!node.children?.length) return
    if (children) {
      children.remove()
      children = null
      strong.textContent = '▸ ' + node.label
    } else {
      children = document.createElement('div')
      children.className = 'dsh-ua-tree'
      node.children.forEach((c: any) => children!.appendChild(uaTreeNode(c, depth + 1)))
      row.appendChild(children)
      strong.textContent = '▾ ' + node.label
    }
  }
  return row
}

function renderUaTree(body: HTMLElement, nodes: any[]): void {
  body.textContent = ''
  if (!nodes?.length) {
    body.textContent = '暂无数据'
    return
  }
  for (const node of nodes) body.appendChild(uaTreeNode(node, 0))
}

/** 汇总表的列定义。取值与格式化跟原来逐列一致，排序只是多挂了 sort/numeric 两个属性。 */
const UA_TABLE_COLUMNS: Array<{ label: string; numeric: boolean; cell: (r: any) => any; sort: (r: any) => any }> = [
  { label: '供应商', numeric: false, cell: (r) => r.vendor || '—', sort: (r) => String(r.vendor || '') },
  { label: '模型', numeric: false, cell: (r) => r.model || '—', sort: (r) => String(r.model || '') },
  { label: '调用', numeric: true, cell: (r) => uaFmt(r.metrics.calls), sort: (r) => r.metrics?.calls },
  { label: 'Token', numeric: true, cell: (r) => uaFmt(r.metrics.totalTokens), sort: (r) => r.metrics?.totalTokens },
  { label: '输入', numeric: true, cell: (r) => uaFmt(r.metrics.inputTokens), sort: (r) => r.metrics?.inputTokens },
  { label: '输出', numeric: true, cell: (r) => uaFmt(r.metrics.outputTokens), sort: (r) => r.metrics?.outputTokens },
  { label: '缓存', numeric: true, cell: (r) => uaFmt(r.metrics.cacheReadTokens), sort: (r) => r.metrics?.cacheReadTokens },
  { label: '推理', numeric: true, cell: (r) => uaFmt(r.metrics.reasoningTokens), sort: (r) => r.metrics?.reasoningTokens },
  { label: '成本', numeric: true, cell: (r) => uaMoney(r.metrics.cost), sort: (r) => r.metrics?.cost },
]

// 排序状态放模块级：刷新（切范围/切口径）会重建表格，状态得跨重建活着。
let uaTableSort: { index: number; dir: 1 | -1 } | null = null

function renderUaTable(body: HTMLElement, rows: any[]): void {
  body.textContent = ''
  const table = document.createElement('table')
  table.className = 'dsh-ua-table'
  const tr = document.createElement('tr')
  UA_TABLE_COLUMNS.forEach((col, index) => {
    const th = document.createElement('th')
    const active = uaTableSort?.index === index
    th.textContent = active ? col.label + (uaTableSort!.dir > 0 ? ' ▲' : ' ▼') : col.label
    th.dataset.sortable = '1'
    th.title = active ? '再次点击反转，第三次恢复默认顺序' : '点击按此列排序'
    th.addEventListener('click', () => {
      // 数字列先降序（大的先看），文本列先升序；同列再点反转，反转后再点回到默认顺序。
      if (!active) uaTableSort = { index, dir: col.numeric ? -1 : 1 }
      else if (uaTableSort!.dir === (col.numeric ? -1 : 1)) uaTableSort = { index, dir: col.numeric ? 1 : -1 }
      else uaTableSort = null
      renderUaTable(body, rows)
    })
    tr.appendChild(th)
  })
  table.appendChild(document.createElement('thead')).appendChild(tr)

  let list = rows || []
  if (uaTableSort) {
    const col = UA_TABLE_COLUMNS[uaTableSort.index]
    const dir = uaTableSort.dir
    list = list.slice().sort((a, b) => {
      if (col.numeric) return ((Number(col.sort(a)) || 0) - (Number(col.sort(b)) || 0)) * dir
      return String(col.sort(a)).localeCompare(String(col.sort(b)), 'zh-Hans-CN') * dir
    })
  }

  const tb = document.createElement('tbody')
  list.forEach((r) => {
    const row = document.createElement('tr')
    UA_TABLE_COLUMNS.forEach((col) => {
      const td = document.createElement('td')
      td.textContent = String(col.cell(r))
      row.appendChild(td)
    })
    tb.appendChild(row)
  })
  table.appendChild(tb)
  body.appendChild(table)
}

function renderUaOverview(host: HTMLElement): void {
  host.textContent = ''
  const toolbar = document.createElement('div')
  toolbar.className = 'dsh-ua-toolbar'
  const range = document.createElement('select')
  ;([['7', '7 天'], ['30', '30 天'], ['90', '90 天'], ['365', '1 年']] as Array<[string, string]>)
    .forEach(([v, l]) => range.appendChild(new Option(l, v)))
  const bucket = document.createElement('select')
  bucket.append(new Option('按天', 'day'), new Option('按小时', 'hour'))
  const trendMetric = document.createElement('select')
  UA_METRICS.forEach((m) => trendMetric.appendChild(new Option(m.label, m.key)))
  const heatMetric = document.createElement('select')
  UA_METRICS.filter((m) => m.kind !== 'rate').forEach((m) => heatMetric.appendChild(new Option(m.label, m.key)))
  // 数据源和设备是整个面板共用的，选择器只在顶栏那一套，这里不再重复摆
  const status = document.createElement('span')
  status.className = 'dsh-ua-muted'
  toolbar.append('范围 ', range, ' 趋势粒度 ', bucket, ' 趋势口径 ', trendMetric, ' 热力口径 ', heatMetric, status)
  host.appendChild(toolbar)

  const kpis = document.createElement('div')
  kpis.className = 'dsh-ua-kpis'
  host.appendChild(kpis)
  const summaries = document.createElement('div')
  summaries.className = 'dsh-ua-kpis'
  host.appendChild(summaries)
  const trend = uaPanel('趋势图（口径可切换，顶部显示数值）')
  host.appendChild(trend.section)
  const heat = uaPanel('活动热力图（色阶口径可切换，图例见下方）')
  host.appendChild(heat.section)
  const tree = uaPanel('层级总览：日期 → 工作区/项目 → 供应商 → 模型')
  host.appendChild(tree.section)
  const table = uaPanel('供应商 / 模型汇总')
  host.appendChild(table.section)

  // 连点筛选器会并发发请求，回来的顺序不保证；用序号丢弃过期响应，
  // 并把口径在发请求那一刻就固定下来——否则会出现「拿的是调用次数、标的是成本」。
  let uaSeq = 0
  async function refreshUa(): Promise<void> {
    const seq = ++uaSeq
    status.textContent = '加载中…'
    const end = new Date()
    const start = new Date(Date.now() - Number(range.value) * 86400000)
    const q = `?from=${start.toISOString().slice(0, 10)}&to=${end.toISOString().slice(0, 10)}`
    const askedTrend = trendMetric.value
    const askedHeat = heatMetric.value
    const askedBucket = bucket.value
    try {
      const [o, h, t, hm] = await Promise.all([
        uaApi('/overview' + q + '&groupBy=vendor,model'),
        uaApi('/hierarchy' + q),
        uaApi('/timeseries' + q + '&bucket=' + askedBucket),
        uaApi('/heatmap' + q + '&metric=' + askedHeat),
      ])
      if (seq !== uaSeq) return // 已有更新的请求在路上，这份结果作废
      renderUaKpis(kpis, o.totals)
      renderUaSummaries(summaries, o.workspaceTotals, o.vendorTotals, o.workspaceModelTotals)
      renderUaTrend(trend.body, t.rows, askedTrend, askedBucket === 'hour' ? '小时' : '天')
      renderUaHeat(heat.body, hm.days, askedHeat)
      renderUaTree(tree.body, h.tree)
      renderUaTable(table.body, o.rows)
      status.textContent = ''
    } catch (e: any) {
      if (seq !== uaSeq) return
      status.textContent = e?.message || String(e)
    }
  }
  range.onchange = refreshUa
  bucket.onchange = refreshUa
  trendMetric.onchange = refreshUa
  heatMetric.onchange = refreshUa
  void refreshUa()
}

/** 中枢：入网、状态、手动同步。密码只在提交那一刻存在于输入框，不写任何地方。 */
async function renderUaHub(host: HTMLElement): Promise<void> {
  host.textContent = ''
  const statusPanel = uaPanel('中枢连接状态')
  const formPanel = uaPanel('入网 —— 填服务端地址与面板账号，换取本机设备令牌')
  const collPanel = uaPanel('用量采集器 —— 装上插件即自动布设，无需手工配置')
  host.append(statusPanel.section, formPanel.section, collPanel.section)

  const line = (k: string, v: string): HTMLElement => {
    const row = document.createElement('div')
    row.className = 'dsh-ua-kpi'
    row.innerHTML = `<span class="dsh-ua-kpi-label">${esc(k)}</span><span class="dsh-ua-kpi-value">${esc(v)}</span>`
    return row
  }

  async function paint(): Promise<void> {
    statusPanel.body.textContent = ''
    const grid = document.createElement('div')
    grid.className = 'dsh-ua-kpis'
    let hub: any = {}
    try { hub = (await api('/hub')).hub ?? {} } catch (e: any) { grid.appendChild(line('读取失败', e?.message || String(e))) }
    grid.append(
      line('状态', hub.configured ? '已入网' : '未入网'),
      line('服务端', hub.baseUrl || '—'),
      line('设备码', hub.deviceCode || '—'),
      line('机器名', hub.hostname || '—'),
      line('上次用量同步', hub.lastUsageAt ? timeAgo(hub.lastUsageAt) : '—'),
      line('上次项目同步', hub.lastProjectAt ? timeAgo(hub.lastProjectAt) : '—'),
      line('同步间隔', `${hub.intervalMin ?? '—'} 分钟`),
      line('最近错误', hub.lastError || '无'),
    )
    statusPanel.body.appendChild(grid)

    const actions = document.createElement('div')
    actions.className = 'dsh-ua-toolbar'
    const syncBtn = uaBtn('⇅ 立即同步')
    syncBtn.onclick = async () => {
      syncBtn.disabled = true
      syncBtn.textContent = '同步中…'
      try {
        const r = await api('/hub/sync', {})
        showToast(`同步完成：用量 ${r.result?.usage?.sent ?? 0} 条`, '⇅')
      } catch (e: any) { showToast(e?.message || '同步失败', '⚠️') }
      syncBtn.disabled = false
      syncBtn.textContent = '⇅ 立即同步'
      void paint()
    }
    const pathToggle = document.createElement('label')
    const cb = document.createElement('input')
    cb.type = 'checkbox'
    cb.checked = Boolean(hub.pushLocalPath)
    cb.onchange = async () => {
      try { await api('/hub/settings', { pushLocalPath: cb.checked }) } catch { cb.checked = !cb.checked }
    }
    pathToggle.append(cb, document.createTextNode(' 上报本地全路径（默认只推目录名+哈希）'))
    const offBtn = uaBtn('⏻ 断开')
    offBtn.onclick = async () => {
      try { await api('/hub/disconnect', {}); showToast('已断开，设备码保留', '⏻') } catch (e: any) { showToast(e?.message || '失败', '⚠️') }
      void paint()
    }
    if (hub.configured) actions.append(syncBtn, offBtn, pathToggle)
    statusPanel.body.appendChild(actions)
  }

  /** 采集器一览：各家装没装、接没接、靠什么触发。 */
  async function paintCollectors(): Promise<void> {
    collPanel.body.textContent = ''
    let c: any = {}
    try { c = (await api('/collectors')).collectors ?? {} } catch (e: any) {
      collPanel.body.appendChild(line('读取失败', e?.message || String(e)))
      return
    }
    const head = document.createElement('div')
    head.className = 'dsh-ua-kpis'
    head.append(
      line('落地目录', c.dir || '—'),
      line('Python', c.python || (c.pythonHint ?? '未找到（采集不会跑）')),
      line('定时兜底', c.enabled ? `每 ${c.intervalMin} 分钟` : '已关闭'),
      line('已采文件', c.events ? `${(Number(c.events) / 1048576).toFixed(1)} MB` : '—'),
    )
    collPanel.body.appendChild(head)

    const table = document.createElement('table')
    table.className = 'dsh-ua-table'
    table.innerHTML = '<thead><tr><th>来源</th><th>本机</th><th>接入</th><th>触发方式</th><th>上次采集</th></tr></thead>'
    const tb = document.createElement('tbody')
    for (const srcRow of (c.sources ?? [])) {
      const tr = document.createElement('tr')
      const dot = (ok: boolean, yes: string, no: string) =>
        `<span style="color:${ok ? '#7fd1a0' : '#9ab0da'}">${ok ? '● ' + yes : '○ ' + no}</span>`
      tr.innerHTML = `<td>${esc(srcRow.label)}</td>`
        + `<td>${dot(srcRow.installed, '已装', '未装')}</td>`
        + `<td>${srcRow.installed ? dot(srcRow.wired, '已接入', '未接入') : '<span style="opacity:.4">—</span>'}</td>`
        + `<td style="opacity:.75">${esc(srcRow.trigger)}</td>`
        + `<td>${srcRow.lastAt ? esc(timeAgo(srcRow.lastAt)) : '—'}</td>`
      tb.appendChild(tr)
    }
    table.appendChild(tb)
    collPanel.body.appendChild(table)

    const note = document.createElement('div')
    note.className = 'dsh-ua-muted'
    note.style.margin = '10px 0'
    note.textContent = '经 DSH 自己发起的调用（各家网关、Kimi Coding 等）由计量司原生记账，不在此列；'
      + '这里只管 DSH 之外的软件。'
    collPanel.body.appendChild(note)

    const acts = document.createElement('div')
    acts.className = 'dsh-ua-toolbar'
    const runBtn = uaBtn('⟳ 立即采集')
    runBtn.onclick = async () => {
      runBtn.disabled = true
      runBtn.textContent = '采集中…'
      try {
        const r = await api('/collectors/run', {})
        const got = r.result?.collected ?? {}
        const parts = Object.entries(got).map(([k, v]) => `${k} ${v}`).join('，')
        showToast(parts ? `采集完成：${parts}` : (r.result?.skipped || '完成'), '⟳')
      } catch (e: any) { showToast(e?.message || '采集失败', '⚠️') }
      runBtn.disabled = false
      runBtn.textContent = '⟳ 立即采集'
      void paintCollectors()
    }
    const fixBtn = uaBtn('✚ 修复接入')
    fixBtn.onclick = async () => {
      try {
        const r = await api('/collectors/repair', {})
        const rep = r.report ?? {}
        showToast(`已布设：${[rep.claude?.detail, rep.codex?.detail].filter(Boolean).join('；') || '无需改动'}`, '✚')
      } catch (e: any) { showToast(e?.message || '布设失败', '⚠️') }
      void paintCollectors()
    }
    acts.append(runBtn, fixBtn)
    collPanel.body.appendChild(acts)
  }

  const baseUrl = document.createElement('input')
  baseUrl.placeholder = 'https://hub.example.com'
  const username = document.createElement('input')
  username.placeholder = '账号'
  const password = document.createElement('input')
  password.type = 'password'
  password.placeholder = '密码（只用于换取令牌，不会保存）'
  const submit = uaBtn('⚿ 入网')
  submit.onclick = async () => {
    submit.disabled = true
    try {
      await api('/hub/enroll', { baseUrl: baseUrl.value.trim(), username: username.value.trim(), password: password.value })
      password.value = '' // 用完立刻从输入框抹掉
      showToast('入网成功', '⚿')
    } catch (e: any) { showToast(e?.message || '入网失败', '⚠️') }
    submit.disabled = false
    void paint()
  }
  const form = document.createElement('div')
  form.className = 'dsh-ua-form'
  form.append(uaField('服务端地址', baseUrl, true), uaField('账号', username), uaField('密码', password), uaField('', submit))
  formPanel.body.appendChild(form)

  await paint()
  await paintCollectors()
}

interface CatalogModel { id: string; calls: number; configured: boolean; lastSeen: string | null }
interface CatalogVendor {
  id: string; displayName: string; baseURL: string; host: string; api: string; apiKeyEnv: string
  configured: boolean; inferred: boolean; calls: number; models: CatalogModel[]
}

/** 供应商在下拉里怎么显示——名字后面必须挂出处，否则「供应商 A」根本认不出是哪家。 */
function vendorOptionLabel(v: CatalogVendor): string {
  const where = v.host ? `${v.host}${v.inferred ? ' 推测' : ''}` : (v.configured ? '未配置 baseURL' : '设置中已无此供应商')
  return `${v.displayName}（${where}）· ${v.calls} 次调用`
}

const PRICE_FIELDS: Array<[string, string, string]> = [
  ['inputPer1M', '输入价格', '每百万输入 Token'],
  ['outputPer1M', '输出价格', '每百万输出 Token'],
  ['cacheReadPer1M', '缓存读取价格', '每百万缓存读 Token'],
  ['cacheWritePer1M', '缓存写入价格', '每百万缓存写 Token'],
  ['reasoningPer1M', '推理价格', '每百万推理 Token'],
]

/** 一条定价的时效摘要，表格里一眼能看出「这价什么时候算数」。 */
function validityText(p: any): string {
  const from = String(p.effectiveFrom || '').trim()
  const to = String(p.effectiveTo || '').trim()
  const windows: Array<{ from: string; to: string }> = Array.isArray(p.windows) ? p.windows : []
  const span = from && to ? `${from} → ${to}` : from ? `${from} 起` : to ? `截至 ${to}` : '长期有效'
  const win = windows.length ? ' · 每日 ' + windows.map((w) => `${w.from}-${w.to}`).join('、') : ' · 全天'
  return span + win
}

async function renderUaPricing(host: HTMLElement): Promise<void> {
  host.textContent = ''

  let vendors: CatalogVendor[] = []
  let list: any[] = []
  try {
    const [cat, pricing] = await Promise.all([uaApi('/catalog'), uaApi('/pricing')])
    vendors = cat.vendors ?? []
    list = pricing ?? []
  } catch (e: any) {
    host.innerHTML = `<div class="dsh-ua-muted">读取定价与供应商目录失败：${esc(e?.message || String(e))}</div>`
    return
  }

  // 编辑中的条目；null = 新建
  let editing: any = null

  const box = uaPanel('模型 / 供应商分项定价（每百万 Token）')
  host.appendChild(box.section)
  const listBox = uaPanel(`现有定价表（${list.length} 条）`)
  host.appendChild(listBox.section)

  function buildForm(): void {
    box.body.textContent = ''
    const values: Record<string, any> = {
      vendor: editing?.vendor ?? (vendors[0]?.id ?? ''),
      model: editing?.model ?? '*',
      matchType: editing?.matchType ?? 'exact',
      label: editing?.label ?? '',
      effectiveFrom: editing?.effectiveFrom ?? '',
      effectiveTo: editing?.effectiveTo ?? '',
      inputPer1M: editing?.inputPer1M ?? '',
      outputPer1M: editing?.outputPer1M ?? '',
      cacheReadPer1M: editing?.cacheReadPer1M ?? '',
      cacheWritePer1M: editing?.cacheWritePer1M ?? '',
      reasoningPer1M: editing?.reasoningPer1M ?? '',
    }
    let windows: Array<{ from: string; to: string }> = Array.isArray(editing?.windows) ? editing.windows.map((w: any) => ({ ...w })) : []

    const banner = document.createElement('div')
    banner.className = 'dsh-ua-editing'
    banner.innerHTML = editing
      ? `正在修改：<b>${esc(editing.vendor)} / ${esc(editing.model)}</b>${editing.label ? `（${esc(editing.label)}）` : ''} — 保存后原地更新，不会新增一条`
      : '新增一条定价。同一个模型可以建多条：分日期段、分每日峰谷时段，取用时按调用发生的时刻自动选价。'
    box.body.appendChild(banner)

    const form = document.createElement('div')
    form.className = 'dsh-ua-form'

    // ── 供应商：下拉，标签里带出处 URL ──
    const vendorSel = document.createElement('select')
    if (vendors.length === 0) vendorSel.appendChild(new Option('（尚无供应商记录）', ''))
    vendors.forEach((v) => vendorSel.appendChild(new Option(vendorOptionLabel(v), v.id)))
    if (values.vendor && !vendors.some((v) => v.id === values.vendor)) {
      vendorSel.appendChild(new Option(`${values.vendor}（历史条目）`, values.vendor))
    }
    vendorSel.value = values.vendor
    const vendorHint = document.createElement('div')
    vendorHint.className = 'dsh-ua-hint'

    // ── 模型：跟随供应商联动 ──
    const modelSel = document.createElement('select')
    const modelHint = document.createElement('div')
    modelHint.className = 'dsh-ua-hint'
    const syncModels = (): void => {
      const v = vendors.find((x) => x.id === vendorSel.value)
      modelSel.textContent = ''
      modelSel.appendChild(new Option('* 该供应商全部模型（兜底价）', '*'))
      ;(v?.models ?? []).forEach((m) => {
        const tag = m.calls > 0 ? `${m.calls} 次` : '仅配置中'
        modelSel.appendChild(new Option(`${m.id}（${tag}）`, m.id))
      })
      if (values.model && values.model !== '*' && !(v?.models ?? []).some((m) => m.id === values.model)) {
        modelSel.appendChild(new Option(`${values.model}（历史条目）`, values.model))
      }
      modelSel.value = values.model || '*'
      vendorHint.textContent = v
        ? (v.baseURL ? `接口地址：${v.baseURL}${v.inferred ? '（按供应商名推测，settings.yaml 里没写 baseURL）' : ''}` : '这个供应商在 settings.yaml 里没有 baseURL')
          + (v.apiKeyEnv ? ` · 密钥变量 ${v.apiKeyEnv}` : '')
        : '该供应商已不在当前设置中，仅存在于历史事件里'
      modelHint.textContent = `${v?.models.length ?? 0} 个模型可选（含配置中未调用过的）；选 * 表示该供应商未单独定价的模型都走这个价`
    }
    vendorSel.onchange = () => { values.vendor = vendorSel.value; values.model = '*'; syncModels() }
    modelSel.onchange = () => { values.model = modelSel.value }

    const matchSel = document.createElement('select')
    matchSel.append(new Option('精确匹配这个模型名', 'exact'), new Option('按前缀匹配（同系列都算）', 'prefix'))
    matchSel.value = values.matchType
    matchSel.onchange = () => { values.matchType = matchSel.value }

    const labelInput = document.createElement('input')
    labelInput.placeholder = '如：谷时 / 峰时 / 涨价前'
    labelInput.value = values.label
    labelInput.oninput = () => { values.label = labelInput.value }

    form.appendChild(uaField('供应商', vendorSel))
    form.appendChild(uaField('模型', modelSel))
    form.appendChild(uaField('匹配方式', matchSel))
    form.appendChild(uaField('档位标签（可选）', labelInput))
    box.body.appendChild(form)

    const hints = document.createElement('div')
    hints.className = 'dsh-ua-hints'
    hints.append(vendorHint, modelHint)
    box.body.appendChild(hints)

    // ── 价格 ──
    const priceForm = document.createElement('div')
    priceForm.className = 'dsh-ua-form'
    PRICE_FIELDS.forEach(([key, label, placeholder]) => {
      const input = document.createElement('input')
      input.type = 'number'
      input.step = '0.0001'
      input.min = '0'
      input.placeholder = placeholder
      input.value = values[key] === '' ? '' : String(values[key])
      input.oninput = () => { values[key] = input.value }
      priceForm.appendChild(uaField(label, input))
    })
    box.body.appendChild(priceForm)

    // ── 时效：日期段 + 每日时段 ──
    const validity = document.createElement('div')
    validity.className = 'dsh-ua-validity'
    validity.innerHTML = '<div class="dsh-ua-validity-title">⏱ 生效时效 <span class="dsh-ua-muted">留空 = 长期有效、全天适用</span></div>'
    const dateForm = document.createElement('div')
    dateForm.className = 'dsh-ua-form'
    const fromInput = document.createElement('input')
    fromInput.type = 'date'
    fromInput.value = values.effectiveFrom
    fromInput.oninput = () => { values.effectiveFrom = fromInput.value }
    const toInput = document.createElement('input')
    toInput.type = 'date'
    toInput.value = values.effectiveTo
    toInput.oninput = () => { values.effectiveTo = toInput.value }
    dateForm.appendChild(uaField('生效起始日（含当天）', fromInput))
    dateForm.appendChild(uaField('生效截止日（含当天）', toInput))
    validity.appendChild(dateForm)

    const winWrap = document.createElement('div')
    winWrap.className = 'dsh-ua-windows'
    const renderWindows = (): void => {
      winWrap.textContent = ''
      const title = document.createElement('div')
      title.className = 'dsh-ua-hint'
      title.textContent = windows.length === 0
        ? '每日时段：未设置 = 全天都按这个价。峰谷计价请分别建两条（如谷时 00:30–08:30 一条、峰时 08:30–00:30 一条）。'
        : '每日时段（按调用发生的本地时刻判定，结束时间早于开始时间即视为跨零点）：'
      winWrap.appendChild(title)
      windows.forEach((w, i) => {
        const row = document.createElement('div')
        row.className = 'dsh-ua-window-row'
        const a = document.createElement('input')
        a.type = 'time'
        a.value = w.from
        a.oninput = () => { windows[i].from = a.value }
        const b = document.createElement('input')
        b.type = 'time'
        b.value = w.to
        b.oninput = () => { windows[i].to = b.value }
        const del = uaBtn('移除')
        del.onclick = () => { windows.splice(i, 1); renderWindows() }
        row.append(a, document.createTextNode(' 至 '), b, del)
        winWrap.appendChild(row)
      })
      const add = uaBtn('＋ 添加时段')
      add.onclick = () => { windows.push({ from: '00:30', to: '08:30' }); renderWindows() }
      winWrap.appendChild(add)
    }
    renderWindows()
    validity.appendChild(winWrap)
    box.body.appendChild(validity)

    // ── 提交 ──
    const actions = document.createElement('div')
    actions.className = 'dsh-ua-actions'
    if (editing) {
      const cancel = uaBtn('取消修改')
      cancel.onclick = () => { editing = null; buildForm() }
      actions.appendChild(cancel)
    }
    const save = uaBtn(editing ? '保存修改' : '新增定价')
    save.onclick = async () => {
      const payload: Record<string, unknown> = {
        vendor: vendorSel.value,
        model: modelSel.value,
        matchType: matchSel.value,
        label: values.label,
        effectiveFrom: values.effectiveFrom,
        effectiveTo: values.effectiveTo,
        windows: windows.filter((w) => w.from && w.to),
      }
      PRICE_FIELDS.forEach(([key]) => { payload[key] = Number(values[key] || 0) })
      if (!payload.vendor) { showToast('请选择供应商', '⚠️'); return }
      try {
        if (editing) {
          await uaApi('/pricing', { method: 'PUT', body: JSON.stringify({ ...payload, id: editing.id }) })
          showToast('定价已更新', '💰')
        } else {
          await uaApi('/pricing', { method: 'POST', body: JSON.stringify(payload) })
          showToast('定价已新增', '💰')
        }
        void renderUaPricing(host)
      } catch (e: any) {
        showToast(e?.message || String(e), '⚠️')
      }
    }
    actions.appendChild(save)
    box.body.appendChild(actions)

    syncModels()
  }

  function buildList(): void {
    listBox.body.textContent = ''
    if (list.length === 0) {
      listBox.body.innerHTML = '<div class="dsh-ua-muted">还没有定价条目。没有价格时成本一律按 0 计。</div>'
      return
    }
    const table = document.createElement('table')
    table.className = 'dsh-ua-table'
    const head = document.createElement('tr')
    ;['供应商', '模型', '档位', '生效时效', '输入', '输出', '缓存读', '缓存写', '推理', '操作'].forEach((x) => {
      const th = document.createElement('th')
      th.textContent = x
      head.appendChild(th)
    })
    table.appendChild(document.createElement('thead')).appendChild(head)
    const tb = document.createElement('tbody')
    const sorted = [...list].sort((a, b) =>
      String(a.vendor).localeCompare(String(b.vendor))
      || String(a.model).localeCompare(String(b.model))
      || String(a.effectiveFrom || '').localeCompare(String(b.effectiveFrom || '')))
    sorted.forEach((pr: any) => {
      const v = vendors.find((x) => x.id === pr.vendor)
      const tr = document.createElement('tr')
      const cells: Array<[string, string]> = [
        [pr.vendor, v?.host ? `${pr.vendor}\n${v.host}` : String(pr.vendor)],
        [pr.model + (pr.matchType === 'prefix' ? ' *' : ''), pr.matchType === 'prefix' ? '前缀匹配' : '精确匹配'],
        [pr.label || '—', ''],
        [validityText(pr), ''],
        [String(pr.inputPer1M ?? ''), ''],
        [String(pr.outputPer1M ?? ''), ''],
        [String(pr.cacheReadPer1M ?? ''), ''],
        [String(pr.cacheWritePer1M ?? ''), ''],
        [String(pr.reasoningPer1M ?? ''), ''],
      ]
      cells.forEach(([textVal, title]) => {
        const td = document.createElement('td')
        td.textContent = textVal
        if (title) td.title = title
        tr.appendChild(td)
      })
      const td = document.createElement('td')
      td.style.whiteSpace = 'nowrap'
      const edit = uaBtn('改')
      edit.onclick = () => {
        editing = pr
        buildForm()
        box.section.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      const copy = uaBtn('复制为新档')
      copy.onclick = () => {
        // 峰谷/调价最常见的动作就是「照着现有这条再建一档」
        editing = { ...pr, id: undefined, label: pr.label ? pr.label + ' 副本' : '' }
        buildForm()
        box.section.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      const del = uaBtn('删')
      del.onclick = async () => {
        try {
          await uaApi('/pricing', { method: 'DELETE', body: JSON.stringify({ id: pr.id }) })
          void renderUaPricing(host)
        } catch (e: any) { showToast(e?.message || String(e), '⚠️') }
      }
      td.append(edit, copy, del)
      tr.appendChild(td)
      tb.appendChild(tr)
    })
    table.appendChild(tb)
    listBox.body.appendChild(table)

    const note = document.createElement('div')
    note.className = 'dsh-ua-hint'
    note.textContent = '同一模型有多条时：先挑在调用时刻生效的，再取最具体的一条（限时段 > 限日期 > 长期）。'
    listBox.body.appendChild(note)
  }

  buildForm()
  buildList()
}

async function renderUaProjects(host: HTMLElement): Promise<void> {
  host.textContent = ''
  const box = uaPanel('计量司自己的工作区 / 项目映射（与卷宗项目相互独立）')
  host.appendChild(box.section)
  const listBox = uaPanel('工作区 / 项目目录')
  host.appendChild(listBox.section)
  try {
    const [uaProjects, uaWorkspaces] = await Promise.all([uaApi('/projects'), uaApi('/workspaces')])
    const form = document.createElement('div')
    form.className = 'dsh-ua-form'
    const ws = document.createElement('select')
    ws.appendChild(new Option('选择工作区', ''))
    ;(uaWorkspaces || []).forEach((w: any) => ws.appendChild(new Option(`${w.title} · ${w.path}`, w.path)))
    const rootIn = document.createElement('input')
    rootIn.placeholder = '项目根路径'
    const nameIn = document.createElement('input')
    nameIn.placeholder = '项目名称'
    ws.onchange = () => { if (!rootIn.value) rootIn.value = ws.value }
    form.append(uaField('工作区', ws, true), uaField('项目根路径', rootIn, true), uaField('项目名称', nameIn, true))
    const save = uaBtn('保存映射')
    save.onclick = async () => {
      try {
        await uaApi('/projects', { method: 'POST', body: JSON.stringify({ workspacePath: ws.value, rootPath: rootIn.value, name: nameIn.value }) })
        showToast('项目映射已保存', '🗂️')
        void renderUaProjects(host)
      } catch (e: any) { showToast(e?.message || String(e), '⚠️') }
    }
    const actions = document.createElement('div')
    actions.className = 'dsh-ua-actions'
    actions.appendChild(save)
    box.body.append(form, actions)

    const table = document.createElement('table')
    table.className = 'dsh-ua-table'
    const head = document.createElement('tr')
    ;['名称', '工作区', '根路径', '来源', '操作'].forEach((x) => {
      const th = document.createElement('th')
      th.textContent = x
      head.appendChild(th)
    })
    table.appendChild(document.createElement('thead')).appendChild(head)
    const tb = document.createElement('tbody')
    ;(uaProjects || []).forEach((pr: any) => {
      const tr = document.createElement('tr')
      ;[pr.name, pr.workspacePath, pr.rootPath, pr.source].forEach((v) => {
        const td = document.createElement('td')
        td.textContent = String(v ?? '')
        tr.appendChild(td)
      })
      const td = document.createElement('td')
      if (pr.source === 'user') {
        const del = uaBtn('删')
        del.onclick = async () => {
          try {
            await uaApi('/projects', { method: 'DELETE', body: JSON.stringify({ id: pr.id }) })
            void renderUaProjects(host)
          } catch (e: any) { showToast(e?.message || String(e), '⚠️') }
        }
        td.appendChild(del)
      }
      tr.appendChild(td)
      tb.appendChild(tr)
    })
    table.appendChild(tb)
    listBox.body.appendChild(table)
  } catch (e: any) {
    box.body.textContent = '读取计量司数据失败：' + (e?.message || String(e))
  }
}

function buildOverlay(close: () => void): HTMLElement {
  const root = document.createElement('div')
  root.className = 'dsh-ph-overlay'

  let state: { projects: Project[]; unassigned: Unassigned[]; meta: { lastArchiveAt: string | null } } = {
    projects: [], unassigned: [], meta: { lastArchiveAt: null }
  }
  let workspaces: Workspace[] = []
  let activeTab = 'all'
  let searchKeyword = ''
  let detailId: string | null = null
  // 来源/设备是整个面板一套（uaSource / uaMachine），项目目录和用量面板共用，
  // 顶栏那组下拉是唯一入口——两处各摆一套会打架。
  let timelineFilter = 'all' // 全部 / git / session / manual

  // ─── 导航栏 ───
  const nav = document.createElement('div')
  nav.className = 'dsh-ph-nav'
  nav.innerHTML = `
    <div class="dsh-ph-brand">
      <div class="dsh-ph-crest">⚜️</div>
      <div class="dsh-ph-title-box">
        <div class="dsh-ph-title">皇家项目档案馆</div>
        <div class="dsh-ph-subtitle">ROYAL ARCHIVES · 多工作区进度归整与典藏画廊</div>
      </div>
    </div>
    <div style="display:flex; align-items:center; gap:12px;">
      <span class="dsh-ph-scope">
        <select class="dsh-ph-sel" id="sel-scope" title="看哪份数据"><option value="local">📍 本机</option></select>
      </span>
      <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-new"><span>＋</span> 签署立项</button>
      <button class="dsh-ph-btn" id="btn-archive"><span>↻</span> 同步最新进展</button>
      <button class="dsh-ph-btn dsh-ph-btn-icon dsh-ph-btn-close" id="btn-close" title="按 ESC 退出">✕</button>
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

  // 绑定顶部动作
  nav.querySelector('#btn-close')?.addEventListener('click', close)

  const btnArchive = nav.querySelector('#btn-archive') as HTMLButtonElement
  btnArchive?.addEventListener('click', async () => {
    btnArchive.disabled = true
    btnArchive.innerHTML = `<span>⏳</span> 归档同步中…`
    try {
      const res = await api('/archive', {})
      showToast(`同步完成：Git 提交 ${res.gitAdded ?? 0} 条（${res.repos ?? 0} 个仓库），会话 ${res.archived} 条，未归档 ${res.unassigned} 条`, '🎉')
      await refresh()
    } catch (e: any) {
      showToast('同步失败: ' + e.message, '⚠️')
    } finally {
      btnArchive.disabled = false
      btnArchive.innerHTML = `<span>↻</span> 同步最新进展`
    }
  })

  const selScope = nav.querySelector('#sel-scope') as HTMLSelectElement
  const btnNew = nav.querySelector('#btn-new') as HTMLButtonElement
  function syncSourceUi(): void {
    const hub = uaSource === 'hub'
    // 远端卷宗是别处推上来的，这里只读——立项/归档都只对本机有意义
    btnNew.disabled = hub
    btnArchive.disabled = hub
    root.classList.toggle('dsh-ph-readonly', hub)
  }
  /**
   * 「视野」是一个下拉，不是两个：本机、服务器全集、服务器全部设备、服务器某台、
   * 未归机，平铺成一列。值形如 'local' / 'hub:' / 'hub:<设备码>'。
   *
   * 「全部项目」和「全部设备」是两回事，别合并：
   *   全部设备 = 各台相加（这个恒等式必须成立，所以它不含没落机的项目）
   *   全部项目 = 全部设备 + 未归机（家底全集，不然那批项目在界面上没处看）
   */
  function fillMachineOptions(): void {
    // 用量事件一律带设备码，没有「未归机」这回事；那两档只在项目视图给。
    const withUnmachined = !activeTab.startsWith('ua-') || activeTab === 'ua-projects'
    const n = (v: number) => (v > 0 ? ` ${v}` : '')
    selScope.textContent = ''
    selScope.appendChild(new Option('📍 本机', 'local'))
    if (withUnmachined && uaUnmachined > 0) {
      selScope.appendChild(new Option(`🗃 服务器 · 全部项目${n(uaAllCount)}`, `hub:${ALL_PROJECTS}`))
    }
    selScope.appendChild(new Option(`🌐 服务器 · 全部设备${withUnmachined ? n(uaOnDeviceCount) : ''}`, 'hub:'))
    for (const m of uaMachineList) selScope.appendChild(new Option(`💻 服务器 · ${m.title || m.id}`, `hub:${m.id}`))
    if (withUnmachined && uaUnmachined > 0) {
      selScope.appendChild(new Option(`🌿 服务器 · 未归机 ${uaUnmachined}`, `hub:${UNMACHINED}`))
    }
    // 当前选中的档可能已经不存在了（机器吊销、未归机清零），退回上一层而不是留个空值
    const bucket = uaMachine === UNMACHINED || uaMachine === ALL_PROJECTS
    if (uaSource === 'hub' && bucket && !withUnmachined) uaMachine = ''
    if (uaSource === 'hub' && uaMachine && !bucket
      && !uaMachineList.some((m) => m.id === uaMachine)) uaMachine = ''
    selScope.value = uaSource === 'hub' ? `hub:${uaMachine}` : 'local'
  }
  /** 从服务端要一次设备表 + 未归机计数，填好顶栏下拉。只在服务器视角下有意义。 */
  async function loadScope(): Promise<void> {
    if (uaSource !== 'hub') return
    uaMachineList = await uaDevices()
    try {
      const r = await fetch(`${API}/hub/proxy?path=${encodeURIComponent('/api/state')}`)
      const payload = await r.json()
      uaUnmachined = Number(payload?.upstream?.unmachinedCount ?? 0)
      uaAllCount = Number(payload?.upstream?.allCount ?? 0)
      uaOnDeviceCount = Number(payload?.upstream?.onDeviceCount ?? 0)
    } catch { uaUnmachined = 0; uaAllCount = 0; uaOnDeviceCount = 0 }
    fillMachineOptions()
  }
  selScope.onchange = () => {
    const v = selScope.value
    const wasLocal = uaSource === 'local'
    uaSource = v.startsWith('hub') ? 'hub' : 'local'
    uaMachine = uaSource === 'hub' ? v.slice(4) : ''
    detailId = null
    syncSourceUi()
    // 头一回切到服务器要先把设备表拉回来，之后换档直接刷数据
    if (uaSource === 'hub' && wasLocal) void loadScope().then(() => refresh())
    else void refresh()
  }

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
        <button class="dsh-ph-menu-item ${activeTab === 'inbox' && !detailId ? 'active' : ''}" data-tab="inbox" style="margin-top: 10px; border-top: 1px solid rgba(225,207,170,0.12); padding-top: 12px;">
          <span>📥 未归档散轶篇章</span>
          <span class="dsh-ph-badge" style="background:#c5a468;color:#07102b;font-weight:700;">${state.unassigned.length}</span>
        </button>
      </div>

      <div class="dsh-ph-aside-divider"></div>
      <div class="dsh-ph-aside-title">
        <span>典藏计量司</span>
        <span>用量</span>
      </div>
      <div class="dsh-ph-menu">
        <button class="dsh-ph-menu-item ${activeTab === 'ua-overview' && !detailId ? 'active' : ''}" data-tab="ua-overview">
          <span>🔮 灵蕴总览·层级下钻</span>
        </button>
        <button class="dsh-ph-menu-item ${activeTab === 'ua-pricing' && !detailId ? 'active' : ''}" data-tab="ua-pricing">
          <span>🪙 司库金律·模型定价</span>
        </button>
        <button class="dsh-ph-menu-item ${activeTab === 'ua-projects' && !detailId ? 'active' : ''}" data-tab="ua-projects">
          <span>🏛️ 工坊司务·工作区消耗</span>
        </button>
        <button class="dsh-ph-menu-item ${activeTab === 'ua-hub' && !detailId ? 'active' : ''}" data-tab="ua-hub">
          <span>🜲 星槎驿站·多端中枢</span>
        </button>
      </div>
      <div class="dsh-ph-aside-actions">
        <button id="ua-rebuild" title="清空并重扫历史会话，重建计量司统计">↻ 重建</button>
        <button id="ua-csv" title="导出计量司明细 CSV">⭳ CSV</button>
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
          <span>关联工作区</span>
          <span class="dsh-ph-aside-stat-val">${workspaces.length} 个</span>
        </div>
      </div>
    `

    aside.querySelectorAll('.dsh-ph-menu-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-tab') || 'all'
        detailId = null
        render()
      })
    })

    const btnRebuild = aside.querySelector('#ua-rebuild') as HTMLButtonElement | null
    btnRebuild?.addEventListener('click', async () => {
      const label = btnRebuild.textContent
      btnRebuild.disabled = true
      btnRebuild.textContent = '⏳ 重建中'
      try {
        await uaApi('/rebuild', { method: 'POST' })
        showToast('计量司已开始重扫历史会话', '📊')
      } catch (e: any) {
        showToast('重建失败: ' + (e?.message || e), '⚠️')
      } finally {
        btnRebuild.disabled = false
        btnRebuild.textContent = label
      }
    })

    aside.querySelector('#ua-csv')?.addEventListener('click', () => {
      const a = document.createElement('a')
      a.href = UA_API + '/export.csv'
      a.download = 'dsh-usage-analytics.csv'
      a.click()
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
        <input type="text" class="dsh-ph-search-input" placeholder="检索馆藏卷宗、描述..." value="${searchKeyword}" />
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
      const boundWs = workspaces.filter((w) => (p.workspaces ?? []).includes(w.id))
      const onMachines = (p.machines ?? []).map((id) => uaMachineList.find((m) => m.id === id)?.title || id)
      const card = document.createElement('div')
      card.className = 'dsh-ph-card'
      card.onclick = () => {
        detailId = p.id
        render()
      }

      card.innerHTML = `
        <div>
          <div class="dsh-ph-card-top">
            <span class="dsh-ph-card-id">${p.id}</span>
            <span class="dsh-ph-seal-tag" style="background:${cfg.bg}; color:${cfg.color}; border:1px solid ${cfg.border};">
              ${cfg.seal} ${cfg.label}
            </span>
          </div>
          <div class="dsh-ph-card-title">${p.name}</div>
          <div class="dsh-ph-card-desc">${p.description || '<span style="opacity:0.4;font-style:italic;">暂无详细背景记录</span>'}</div>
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
            <div class="dsh-ph-ws-chips">
              ${uaSource === 'hub'
                ? (onMachines.length
                    ? onMachines.map((t) => `<span class="dsh-ph-ws-chip-sm" title="${esc(p.localPath || '')}">${p.origin === 'device' ? '🖥' : '🌿'} ${esc(t)}</span>`).join('')
                    : '<span style="color:#6f7c99;">服务端 Git 卷宗</span>')
                : (boundWs.length
                    ? boundWs.map((w) => `<span class="dsh-ph-ws-chip-sm" title="${w.path}">📁 ${w.title}</span>`).join('')
                    : '<span style="color:#6f7c99;">未关联工坊工作区</span>')}
            </div>
            <span>${timeAgo(p.updatedAt)}</span>
          </div>
        </div>
      `
      grid.appendChild(card)
    }

    wrap.appendChild(grid)
  }

  // ─── 渲染未归档箱 ───
  function renderInbox(): void {
    content.innerHTML = `
      <div class="dsh-ph-content-header">
        <div class="dsh-ph-view-title">散轶篇章整编箱 (${state.unassigned.length})</div>
      </div>
    `
    if (state.unassigned.length === 0) {
      const emp = document.createElement('div')
      emp.className = 'dsh-ph-empty'
      emp.innerHTML = `
        <div class="dsh-ph-empty-icon">👑</div>
        <div class="dsh-ph-empty-text">所有工坊产出皆已整编归档！</div>
        <div style="font-size:12px;color:#8a9fc4;margin-top:6px;">近期工作区会话均已对齐专属项目卷宗。</div>
      `
      content.appendChild(emp)
      return
    }

    const list = document.createElement('div')
    list.style.cssText = 'display:flex; flex-direction:column; gap:14px;'

    for (const u of [...state.unassigned].reverse()) {
      const item = document.createElement('div')
      item.style.cssText = `
        background: rgba(14, 28, 70, 0.65); border: 1px solid rgba(225, 207, 170, 0.25);
        border-radius: 10px; padding: 20px 24px; display: flex; align-items: center;
        justify-content: space-between; gap: 16px; backdrop-filter: blur(10px);
      `
      item.innerHTML = `
        <div>
          <div style="font-size:15px; font-weight:700; color:#fffdf8; font-family:Georgia,serif;">💬 ${esc(u.title)}</div>
          <div style="font-size:12px; color:#8a9fc4; margin-top:6px; display:flex; gap:14px;">
            <span>📂 来源工作区：${esc(u.workspace || '未知')}</span>
            <span>⏱️ ${timeAgo(u.at)}</span>
            <span style="color:#6f7c99;">${esc(u.sessionId)}</span>
          </div>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <select class="dsh-ph-control" style="min-width: 200px;">
            <option value="">＋ 归入专属项目卷宗…</option>
            ${state.projects.map((p) => `<option value="${esc(p.id)}">${esc(p.id)} · ${esc(p.name)}</option>`).join('')}
          </select>
          <button class="dsh-ph-btn" title="从整编箱移除，不归入任何卷宗">忽略</button>
        </div>
      `
      const sel = item.querySelector('select') as HTMLSelectElement
      sel.onchange = async () => {
        if (!sel.value) return
        sel.disabled = true
        try {
          // 走 assign：写进卷宗 + 从整编箱移除 + 顺带拉该项目的 Git 提交
          const r = await api('/unassigned/assign', { id: sel.value, sessionId: u.sessionId })
          showToast(r.gitAdded > 0 ? `已归入卷宗，并拉入 ${r.gitAdded} 条 Git 提交` : '已归入卷宗', '📥')
          await refresh()
        } catch (e: any) {
          sel.disabled = false
          showToast(e.message, '⚠️')
        }
      }
      const btnSkip = item.querySelector('button') as HTMLButtonElement
      btnSkip.onclick = async () => {
        try {
          await api('/unassigned/dismiss', { sessionId: u.sessionId })
          showToast('已从整编箱移除', '🗑️')
          await refresh()
        } catch (e: any) { showToast(e.message, '⚠️') }
      }
      list.appendChild(item)
    }

    content.appendChild(list)
  }

  /** 一条时间线印记。Git 提交是主记录，渲染得比会话/手工更实。 */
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
            <span class="dsh-ph-git-hash">${esc(c.short)}</span>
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

    const isSession = entry.kind === 'auto-archive'
    item.innerHTML = `
      <div class="dsh-ph-node-dot ${isSession ? 'auto' : ''}"></div>
      <div class="dsh-ph-entry-head">
        <span class="dsh-ph-entry-source">
          ${isSession ? '💬 会话归档' : '✍️ 手工记录'}
          ${entry.source ? `<span style="color:#8a9fc4;">· 📂 ${esc(entry.source)}</span>` : ''}
        </span>
        <span>${when}</span>
      </div>
      <div class="dsh-ph-entry-text">${esc(entry.text)}</div>
    `
    return item
  }

  /**
   * 仓库板块：显示探测/固定到的仓库、未提交改动数，并允许把项目钉到指定仓库。
   * 没有仓库时必须说清楚原因——「什么都不显示」正是之前最坑的地方。
   */
  async function renderRepoBox(box: HTMLElement, p: Project): Promise<void> {
    let repos: RepoStatus[] = []
    let pinned: string[] = []
    try {
      const r = await api(`/project/repos?id=${encodeURIComponent(p.id)}`)
      repos = r.repos ?? []
      pinned = r.pinned ?? []
    } catch (e: any) {
      box.innerHTML = `<div style="font-size:12px;color:#fca5a5;">仓库勘查失败：${esc(e.message)}</div>`
      return
    }

    box.textContent = ''
    if (repos.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'dsh-ph-repo-empty'
      empty.innerHTML = `
        <div style="font-size:13px;color:#eed299;font-weight:600;margin-bottom:6px;">未探测到 Git 仓库</div>
        <div style="font-size:12px;color:#8a9fc4;line-height:1.7;">
          此卷宗关联的工作区下没有 <code>.git</code> 目录，所以时间线里不会有任何提交记录。<br>
          要么把项目绑定到一个 Git 仓库所在的工作区，要么在下面直接指定仓库绝对路径。
        </div>
      `
      box.appendChild(empty)
    } else {
      const list = document.createElement('div')
      list.className = 'dsh-ph-repo-list'
      for (const r of repos) {
        const isPinned = pinned.includes(r.path)
        const card = document.createElement('div')
        card.className = 'dsh-ph-repo' + (isPinned ? ' pinned' : '')
        card.innerHTML = `
          <div style="min-width:0;flex:1;">
            <div class="dsh-ph-repo-name">
              📦 ${esc(r.name)}
              <span class="dsh-ph-repo-branch">⑂ ${esc(r.branch)}</span>
              ${r.dirty > 0 ? `<span class="dsh-ph-repo-dirty">● ${r.dirty} 个文件未提交</span>` : '<span class="dsh-ph-repo-clean">✓ 工作区干净</span>'}
              ${r.ahead > 0 ? `<span class="dsh-ph-repo-dirty">↑ ${r.ahead} 未推送</span>` : ''}
            </div>
            <div class="dsh-ph-repo-meta">
              ${r.lastCommitAt ? `最后提交 ${timeAgo(r.lastCommitAt)}：${esc(r.lastSubject)}` : '尚无提交'}
            </div>
            <div class="dsh-ph-repo-path">${esc(r.path)}</div>
          </div>
          <button class="dsh-ph-repo-pin">${isPinned ? '📌 已固定' : '固定此仓库'}</button>
        `
        const pin = card.querySelector('.dsh-ph-repo-pin') as HTMLButtonElement
        pin.onclick = async () => {
          const next = isPinned ? pinned.filter((x) => x !== r.path) : [...pinned, r.path]
          try {
            await api('/project/update', { id: p.id, repos: next })
            showToast(isPinned ? '已取消固定' : '已固定，同步只看这些仓库', '📌')
            await refresh()
          } catch (e: any) { showToast(e.message, '⚠️') }
        }
        list.appendChild(card)
      }
      box.appendChild(list)
      if (pinned.length > 0) {
        const hint = document.createElement('div')
        hint.style.cssText = 'font-size:11px;color:#8a9fc4;margin-top:8px;'
        hint.textContent = `已固定 ${pinned.length} 个仓库——同步只抓这几个，取消全部固定则回到自动探测。`
        box.appendChild(hint)
      }
    }

    // 手动指定仓库路径
    const adder = document.createElement('div')
    adder.className = 'dsh-ph-repo-adder'
    adder.innerHTML = `
      <input type="text" class="dsh-ph-control" placeholder="手动指定仓库绝对路径，如 /Users/you/code/my-repo" />
      <button class="dsh-ph-btn">加入</button>
    `
    const input = adder.querySelector('input') as HTMLInputElement
    const btn = adder.querySelector('button') as HTMLButtonElement
    const add = async () => {
      const v = input.value.trim()
      if (!v) return
      try {
        await api('/project/update', { id: p.id, repos: [...pinned, v] })
        showToast('仓库已加入', '📦')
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
              <span class="dsh-ph-card-id">${p.id}</span>
              <span style="font-size:12px; color:#8a9fc4;">· 始建于 ${p.createdAt.slice(0, 10)}</span>
            </div>
            <input type="text" id="detail-name" class="dsh-ph-dossier-title-edit" value="${p.name}" />
          </div>
          <div>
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
          <textarea id="detail-desc" class="dsh-ph-control dsh-ph-textarea" placeholder="填写项目目标、关键里程碑、待办备忘...">${p.description || ''}</textarea>
        </div>

        <div style="margin-bottom: 30px;">
          <label class="dsh-ph-field-lbl">
            关联工坊工作区 <span style="font-weight:normal;color:#8a9fc4;">(每日同步引擎将抓取这些工作区的最新进展)</span>
          </label>
          <div class="dsh-ph-ws-wrap" id="ws-picker"></div>
        </div>

        <!-- 代码仓库：项目进展的事实来源 -->
        <div style="margin-bottom: 30px;">
          <label class="dsh-ph-field-lbl" style="display:flex; align-items:center; justify-content:space-between;">
            <span>📦 关联代码仓库 <span style="font-weight:normal;color:#8a9fc4;">(进展以这些仓库的提交为准)</span></span>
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

    // 删除按钮
    wrap.querySelector('#btn-del')?.addEventListener('click', () => {
      confirmModal('销毁项目卷宗', `确定彻底移除项目「${p.name}」吗？所有历史印记也将一并封存销毁。`, async () => {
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

    // 工作区选择器
    const wsPicker = wrap.querySelector('#ws-picker') as HTMLElement
    if (workspaces.length === 0) {
      wsPicker.innerHTML = `<span style="font-size:12px;color:#8a9fc4;">暂无可绑定的活跃工作区</span>`
    } else {
      for (const w of workspaces) {
        const isSelected = (p.workspaces ?? []).includes(w.id)
        const chip = document.createElement('div')
        chip.className = `dsh-ph-ws-pill ${isSelected ? 'checked' : ''}`
        chip.innerHTML = `<span>${isSelected ? '✓' : '＋'}</span> <span>${w.title}</span>`
        chip.title = w.path
        chip.onclick = async () => {
          const next = isSelected ? p.workspaces.filter((id) => id !== w.id) : [...p.workspaces, w.id]
          await api('/project/update', { id: p.id, workspaces: next })
          showToast(isSelected ? `已解绑 ${w.title}` : `已关联 ${w.title}`)
          await refresh()
        }
        wsPicker.appendChild(chip)
      }
    }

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
        showToast(r.repos === 0 ? '未找到关联仓库，无提交可拉' : `拉入 ${r.added} 条新提交（扫描 ${r.repos} 个仓库）`, r.added ? '📦' : 'ℹ️')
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
      session: p.log.filter((e) => e.kind === 'auto-archive').length,
      manual: p.log.filter((e) => e.kind === 'manual').length,
    }
    const FILTERS: Array<[string, string, number]> = [
      ['all', '全部', counts.all],
      ['git', '📦 Git 提交', counts.git],
      ['session', '💬 会话', counts.session],
      ['manual', '✍️ 手工', counts.manual],
    ]
    for (const [key, label, n] of FILTERS) {
      const b = document.createElement('button')
      b.className = 'dsh-ph-tl-chip' + (timelineFilter === key ? ' on' : '')
      b.textContent = `${label} ${n}`
      b.onclick = () => { timelineFilter = key; render() }
      filterBar.appendChild(b)
    }

    const kindOf = (e: ProgressEntry): string =>
      e.kind === 'git-commit' ? 'git' : e.kind === 'auto-archive' ? 'session' : 'manual'
    const visible = p.log.filter((e) => timelineFilter === 'all' || kindOf(e) === timelineFilter)

    if (visible.length === 0) {
      stream.innerHTML = `
        <div style="padding: 28px 0; font-size:13px; color:#8a9fc4; text-align:center; font-family:Georgia,serif;">
          ${p.log.length === 0
            ? '尚无编年印记。绑定含 .git 的工作区后点「拉取新提交」，或手工记上一笔。'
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

  // ─── 典藏计量司视图（用量分析三页）───
  function renderUsage(): void {
    content.innerHTML = ''
    const titleMap: Record<string, string> = {
      'ua-overview': '🔮 典藏计量司 · 灵蕴总览与层级下钻',
      'ua-pricing': '🪙 典藏计量司 · 司库金律与模型定价',
      'ua-projects': '🏛️ 典藏计量司 · 工坊司务与工作区消耗',
    }
    const head = document.createElement('div')
    head.className = 'dsh-ph-content-header'
    head.innerHTML = `<div class="dsh-ph-view-title">${titleMap[activeTab] || '典藏计量司'}</div>`
    content.appendChild(head)

    const host = document.createElement('div')
    host.className = 'dsh-ph-ua'
    content.appendChild(host)

    if (activeTab === 'ua-pricing') void renderUaPricing(host)
    else if (activeTab === 'ua-projects') void renderUaProjects(host)
    else if (activeTab === 'ua-hub') void renderUaHub(host)
    else renderUaOverview(host)
  }

  // ─── 统一视图渲染 ───
  function render(): void {
    renderAside()
    if (detailId) {
      renderDetail()
    } else if (activeTab.startsWith('ua-')) {
      fillMachineOptions()
      renderUsage()
    } else if (activeTab === 'inbox') {
      renderInbox()
    } else {
      fillMachineOptions()
      renderGrid()
    }
  }

  // ─── 数据刷新 ───
  async function refresh(): Promise<void> {
    try {
      let st: any
      let ws: any
      if (uaSource === 'hub') {
        const qs = new URLSearchParams({ path: '/api/state' })
        if (uaMachine) qs.set('machine', uaMachine)
        const r = await fetch(`${API}/hub/proxy?${qs.toString()}`)
        const payload = await r.json()
        if (!payload?.ok) throw new Error(payload?.error || '读取中枢失败')
        st = payload.upstream ?? {}
        ws = { workspaces: [] } // 远端没有本机工作区的概念
        uaMachineList = (st.machines ?? []).map((m: any) => ({ id: m.id, title: m.title || m.id }))
        uaUnmachined = Number(st.unmachinedCount ?? 0)
        uaAllCount = Number(st.allCount ?? 0)
        uaOnDeviceCount = Number(st.onDeviceCount ?? 0)
        fillMachineOptions() // 吊销/下线的机器不会留幽灵项
      } else {
        ;[st, ws] = await Promise.all([api('/state'), api('/workspaces')])
      }
      state = {
        projects: st.projects ?? [],
        unassigned: st.unassigned ?? [],
        meta: st.meta ?? { lastArchiveAt: null },
      }
      workspaces = ws.workspaces ?? []
      render()
    } catch (e: any) {
      content.innerHTML = `
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">⚠️</div>
          <div class="dsh-ph-empty-text">加载项目卷宗失败: ${e?.message || e}</div>
        </div>
      `
    }
  }

  content.innerHTML = `
    <div class="dsh-ph-empty">
      <div class="dsh-ph-empty-icon">⚜️</div>
      <div class="dsh-ph-empty-text">正在展开皇家档案馆卷轴...</div>
    </div>
  `
  void refresh()

  return root
}
