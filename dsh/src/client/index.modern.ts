/**
 * @dsh-external/dsh-project-hub — client 面板（sidebar.footer.action slot）。
 * 精美现代化全屏/抽屉 Overlay：
 *  - 统计概览仪表板（总数/进行中/想法/已完成）
 *  - 搜索 + 标签状态过滤 + 排序
 *  - 现代化卡片网格（微质感毛玻璃、渐变进度条、悬浮抬升）
 *  - 交互式新建/编辑弹窗（彻底抛弃原生 prompt/confirm）
 *  - 动态时间线（相对时间、自动归档/手动图标高亮）
 *  - 工作区标签化绑定
 *  - 全局 Toast 提示 & ESC 快捷键支持
 */
import * as React from 'react'
import type { SlotsService } from '@deepseek-ai/dsh-client-ui-slots'

type ClientContext = {
  slots: SlotsService
}

export const inject = ['slots']

const API = '/dsh-project-hub/api'

interface ProgressEntry {
  id: string
  at: string
  kind: 'manual' | 'auto-archive'
  source?: string
  sessionId?: string
  text: string
}

interface Project {
  id: string
  name: string
  description: string
  status: 'idea' | 'active' | 'paused' | 'done'
  progress: number
  workspaces: string[]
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

interface Workspace {
  id: string
  path: string
  title: string
}

const STATUS_CONFIG: Record<string, { label: string; icon: string; color: string; bg: string; border: string }> = {
  idea: { label: '想法', icon: '💡', color: '#c084fc', bg: 'rgba(192, 132, 252, 0.12)', border: 'rgba(192, 132, 252, 0.3)' },
  active: { label: '进行中', icon: '⚡', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.12)', border: 'rgba(56, 189, 248, 0.3)' },
  paused: { label: '暂停', icon: '⏸️', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.3)' },
  done: { label: '已完成', icon: '✅', color: '#4ade80', bg: 'rgba(74, 222, 128, 0.12)', border: 'rgba(74, 222, 128, 0.3)' },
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
  if (sec < 60) return '刚刚'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} 分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小时前`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day} 天前`
  return iso.slice(0, 10)
}

function ensureStyles(): void {
  const ID = 'dsh-project-hub-styles'
  if (document.getElementById(ID)) return
  const s = document.createElement('style')
  s.id = ID
  s.textContent = `
    .dsh-ph-overlay {
      position: fixed; inset: 0; z-index: 99999;
      background: rgba(10, 14, 26, 0.88);
      backdrop-filter: blur(16px) saturate(140%);
      color: #e2e8f0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", sans-serif;
      display: flex; flex-direction: column; opacity: 0; transform: scale(0.99);
      transition: opacity 0.2s cubic-bezier(0.16, 1, 0.3, 1), transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      box-sizing: border-box;
    }
    .dsh-ph-overlay.open { opacity: 1; transform: scale(1); }
    .dsh-ph-overlay * { box-sizing: border-box; }

    /* 顶部导航 */
    .dsh-ph-nav {
      display: flex; align-items: center; justify-content: space-between;
      padding: 16px 28px; border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(15, 23, 42, 0.65); flex-shrink: 0;
    }
    .dsh-ph-brand { display: flex; align-items: center; gap: 12px; }
    .dsh-ph-logo-icon {
      width: 34px; height: 34px; border-radius: 10px;
      background: linear-gradient(135deg, #6366f1, #3b82f6);
      display: flex; align-items: center; justify-content: center;
      font-size: 18px; box-shadow: 0 4px 12px rgba(99, 102, 241, 0.35);
    }
    .dsh-ph-title { font-size: 18px; font-weight: 700; color: #f8fafc; letter-spacing: -0.01em; }
    .dsh-ph-subtitle { font-size: 12px; color: #94a3b8; margin-top: 1px; }

    .dsh-ph-nav-actions { display: flex; align-items: center; gap: 10px; }
    .dsh-ph-btn {
      padding: 7px 14px; border-radius: 8px; font-size: 13px; font-weight: 500;
      border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.06);
      color: #e2e8f0; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
      transition: all 0.15s ease;
    }
    .dsh-ph-btn:hover { background: rgba(255, 255, 255, 0.12); border-color: rgba(255, 255, 255, 0.22); color: #fff; transform: translateY(-1px); }
    .dsh-ph-btn:active { transform: translateY(0); }
    .dsh-ph-btn-primary {
      background: linear-gradient(135deg, #6366f1, #4f46e5); border: 1px solid #6366f1;
      color: #fff; box-shadow: 0 2px 10px rgba(99, 102, 241, 0.35);
    }
    .dsh-ph-btn-primary:hover {
      background: linear-gradient(135deg, #4f46e5, #4338ca); border-color: #818cf8;
      box-shadow: 0 4px 16px rgba(99, 102, 241, 0.5); color: #fff;
    }
    .dsh-ph-btn-close {
      width: 32px; height: 32px; padding: 0; justify-content: center;
      border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.04);
      color: #94a3b8; font-size: 16px;
    }
    .dsh-ph-btn-close:hover { background: rgba(239, 68, 68, 0.2); border-color: rgba(239, 68, 68, 0.4); color: #f87171; }

    /* 主内容区 */
    .dsh-ph-main { flex: 1; overflow-y: auto; padding: 24px 28px 40px; }
    .dsh-ph-container { max-width: 1280px; margin: 0 auto; width: 100%; }

    /* 统计条 */
    .dsh-ph-stats {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px;
      margin-bottom: 24px;
    }
    .dsh-ph-stat-card {
      background: rgba(30, 41, 59, 0.45); border: 1px solid rgba(255, 255, 255, 0.07);
      border-radius: 12px; padding: 14px 18px; display: flex; align-items: center; justify-content: space-between;
      backdrop-filter: blur(8px);
    }
    .dsh-ph-stat-label { font-size: 12px; color: #94a3b8; font-weight: 500; }
    .dsh-ph-stat-val { font-size: 24px; font-weight: 700; color: #f8fafc; margin-top: 2px; }
    .dsh-ph-stat-icon {
      width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; justify-content: center;
      font-size: 18px; background: rgba(255, 255, 255, 0.04);
    }

    /* 工具栏 & 过滤 */
    .dsh-ph-toolbar {
      display: flex; align-items: center; justify-content: space-between; gap: 16px;
      margin-bottom: 20px; flex-wrap: wrap;
    }
    .dsh-ph-tabs { display: flex; gap: 6px; background: rgba(15, 23, 42, 0.5); padding: 4px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.06); }
    .dsh-ph-tab {
      padding: 6px 14px; border-radius: 7px; font-size: 13px; font-weight: 500;
      color: #94a3b8; background: transparent; border: none; cursor: pointer;
      display: flex; align-items: center; gap: 6px; transition: all 0.15s ease;
    }
    .dsh-ph-tab:hover { color: #f1f5f9; background: rgba(255, 255, 255, 0.05); }
    .dsh-ph-tab.active { background: rgba(99, 102, 241, 0.2); color: #818cf8; font-weight: 600; }
    .dsh-ph-tab-badge {
      font-size: 11px; padding: 1px 6px; border-radius: 10px; background: rgba(255, 255, 255, 0.1); color: #cbd5e1;
    }
    .dsh-ph-tab.active .dsh-ph-tab-badge { background: #6366f1; color: #fff; }

    .dsh-ph-search-wrap { position: relative; min-width: 240px; }
    .dsh-ph-search-input {
      width: 100%; padding: 7px 12px 7px 34px; border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(15, 23, 42, 0.6);
      color: #f8fafc; font-size: 13px; outline: none; transition: border-color 0.15s;
    }
    .dsh-ph-search-input:focus { border-color: #6366f1; background: rgba(15, 23, 42, 0.9); }
    .dsh-ph-search-icon { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #64748b; font-size: 14px; pointer-events: none; }

    /* 项目卡片网格 */
    .dsh-ph-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 18px;
    }
    .dsh-ph-card {
      background: rgba(30, 41, 59, 0.4); border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 14px; padding: 20px; cursor: pointer; transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      display: flex; flex-direction: column; justify-content: space-between; position: relative;
      backdrop-filter: blur(10px);
    }
    .dsh-ph-card:hover {
      transform: translateY(-3px); border-color: rgba(99, 102, 241, 0.4);
      background: rgba(30, 41, 59, 0.7); box-shadow: 0 12px 28px -8px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(99, 102, 241, 0.15);
    }
    .dsh-ph-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
    .dsh-ph-card-id { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
    .dsh-ph-card-title { font-size: 16px; font-weight: 600; color: #f8fafc; line-height: 1.35; margin-top: 2px; }
    .dsh-ph-card-desc {
      font-size: 13px; color: #94a3b8; line-height: 1.5; margin-bottom: 16px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      min-height: 38px;
    }
    .dsh-ph-pill {
      font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px;
      display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;
    }

    /* 进度条 */
    .dsh-ph-progress-wrap { margin-top: auto; }
    .dsh-ph-progress-head { display: flex; justify-content: space-between; font-size: 12px; color: #94a3b8; margin-bottom: 6px; }
    .dsh-ph-progress-track {
      height: 6px; border-radius: 3px; background: rgba(255, 255, 255, 0.08); overflow: hidden; position: relative;
    }
    .dsh-ph-progress-fill {
      height: 100%; border-radius: 3px; background: linear-gradient(90deg, #6366f1, #38bdf8);
      transition: width 0.3s ease;
    }
    .dsh-ph-card-footer {
      display: flex; align-items: center; justify-content: space-between;
      margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(255, 255, 255, 0.06);
      font-size: 11px; color: #64748b;
    }
    .dsh-ph-ws-tags { display: flex; gap: 4px; flex-wrap: wrap; }
    .dsh-ph-ws-tag {
      padding: 1px 6px; border-radius: 4px; background: rgba(255, 255, 255, 0.06);
      color: #94a3b8; font-size: 10px; max-width: 100px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }

    /* 详情视图 */
    .dsh-ph-detail { max-width: 860px; margin: 0 auto; }
    .dsh-ph-back-btn { margin-bottom: 16px; }
    .dsh-ph-detail-panel {
      background: rgba(30, 41, 59, 0.5); border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 16px; padding: 28px; backdrop-filter: blur(12px);
    }
    .dsh-ph-detail-header {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 20px;
      padding-bottom: 20px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); margin-bottom: 22px;
    }
    .dsh-ph-detail-title-input {
      font-size: 22px; font-weight: 700; color: #f8fafc; background: transparent;
      border: 1px solid transparent; border-radius: 6px; padding: 4px 6px; margin: -4px -6px; width: 100%;
      outline: none; transition: all 0.15s;
    }
    .dsh-ph-detail-title-input:focus { background: rgba(15, 23, 42, 0.7); border-color: #6366f1; }
    .dsh-ph-detail-meta { font-size: 12px; color: #64748b; margin-top: 6px; }

    .dsh-ph-field-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 20px;
    }
    .dsh-ph-field-label { font-size: 12px; font-weight: 600; color: #94a3b8; margin-bottom: 6px; display: block; }
    .dsh-ph-select, .dsh-ph-input, .dsh-ph-textarea {
      width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(15, 23, 42, 0.6); color: #f8fafc; font-size: 13px; outline: none; transition: border-color 0.15s;
    }
    .dsh-ph-select:focus, .dsh-ph-input:focus, .dsh-ph-textarea:focus { border-color: #6366f1; background: rgba(15, 23, 42, 0.9); }
    .dsh-ph-textarea { min-height: 80px; resize: vertical; line-height: 1.5; }

    /* 进度调节条 */
    .dsh-ph-slider-wrap { display: flex; align-items: center; gap: 12px; }
    .dsh-ph-slider {
      flex: 1; -webkit-appearance: none; appearance: none; height: 6px; border-radius: 3px;
      background: rgba(255, 255, 255, 0.12); outline: none; cursor: pointer;
    }
    .dsh-ph-slider::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none; width: 18px; height: 18px; border-radius: 50%;
      background: #6366f1; cursor: pointer; box-shadow: 0 0 10px rgba(99, 102, 241, 0.6);
      border: 2px solid #fff; transition: transform 0.1s;
    }
    .dsh-ph-slider::-webkit-slider-thumb:hover { transform: scale(1.15); }
    .dsh-ph-slider-val { font-size: 14px; font-weight: 700; color: #818cf8; width: 44px; text-align: right; }

    /* 预置进度快捷按钮 */
    .dsh-ph-pct-presets { display: flex; gap: 4px; margin-top: 6px; }
    .dsh-ph-pct-btn {
      padding: 2px 7px; font-size: 11px; border-radius: 4px; border: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(255, 255, 255, 0.04); color: #94a3b8; cursor: pointer;
    }
    .dsh-ph-pct-btn:hover { background: rgba(99, 102, 241, 0.2); color: #818cf8; border-color: #6366f1; }

    /* 工作区多选药丸 */
    .dsh-ph-ws-picker { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
    .dsh-ph-ws-chip {
      padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.1);
      background: rgba(15, 23, 42, 0.5); color: #94a3b8; font-size: 12px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 6px; transition: all 0.15s;
    }
    .dsh-ph-ws-chip:hover { border-color: rgba(255, 255, 255, 0.2); color: #e2e8f0; }
    .dsh-ph-ws-chip.selected {
      background: rgba(99, 102, 241, 0.15); border-color: #6366f1; color: #c7d2fe; font-weight: 500;
    }

    /* 时间线 */
    .dsh-ph-timeline-section { margin-top: 30px; }
    .dsh-ph-timeline-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
    .dsh-ph-section-title { font-size: 14px; font-weight: 600; color: #f8fafc; }
    
    /* 记动态输入框 */
    .dsh-ph-log-composer {
      display: flex; gap: 8px; margin-bottom: 20px;
    }
    .dsh-ph-log-input {
      flex: 1; padding: 10px 14px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(15, 23, 42, 0.7); color: #f8fafc; font-size: 13px; outline: none;
    }
    .dsh-ph-log-input:focus { border-color: #6366f1; }

    .dsh-ph-timeline {
      position: relative; padding-left: 20px; display: flex; flex-direction: column; gap: 14px;
    }
    .dsh-ph-timeline::before {
      content: ''; position: absolute; left: 6px; top: 6px; bottom: 6px; width: 2px;
      background: rgba(255, 255, 255, 0.08);
    }
    .dsh-ph-tl-item {
      position: relative; background: rgba(15, 23, 42, 0.4); border: 1px solid rgba(255, 255, 255, 0.06);
      border-radius: 10px; padding: 12px 16px; transition: background 0.15s;
    }
    .dsh-ph-tl-item:hover { background: rgba(15, 23, 42, 0.75); border-color: rgba(255, 255, 255, 0.12); }
    .dsh-ph-tl-dot {
      position: absolute; left: -18px; top: 14px; width: 10px; height: 10px; border-radius: 50%;
      background: #6366f1; border: 2px solid #0f172a; box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.3);
    }
    .dsh-ph-tl-dot.auto { background: #38bdf8; box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.3); }
    .dsh-ph-tl-head { display: flex; justify-content: space-between; font-size: 11px; color: #64748b; margin-bottom: 4px; }
    .dsh-ph-tl-source { color: #818cf8; font-weight: 500; display: inline-flex; align-items: center; gap: 4px; }
    .dsh-ph-tl-body { font-size: 13px; color: #e2e8f0; line-height: 1.5; word-break: break-word; }

    /* 未分配会话箱 */
    .dsh-ph-inbox-list { display: flex; flex-direction: column; gap: 10px; }
    .dsh-ph-inbox-item {
      background: rgba(30, 41, 59, 0.45); border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 12px; padding: 16px 20px; display: flex; align-items: center; justify-content: space-between; gap: 16px;
      backdrop-filter: blur(8px);
    }
    .dsh-ph-inbox-title { font-size: 14px; font-weight: 600; color: #f8fafc; }
    .dsh-ph-inbox-meta { font-size: 12px; color: #64748b; margin-top: 4px; display: flex; gap: 12px; }

    /* 弹窗 Modal */
    .dsh-ph-modal-backdrop {
      position: fixed; inset: 0; z-index: 100000; background: rgba(0, 0, 0, 0.65);
      backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center;
      padding: 20px; opacity: 0; animation: dshPhFadeIn 0.15s forwards;
    }
    .dsh-ph-modal {
      width: 100%; max-width: 480px; background: #1e293b; border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 16px; padding: 24px; box-shadow: 0 20px 40px rgba(0,0,0,0.6);
      transform: scale(0.96); animation: dshPhPopIn 0.15s forwards;
    }
    @keyframes dshPhFadeIn { to { opacity: 1; } }
    @keyframes dshPhPopIn { to { transform: scale(1); } }
    .dsh-ph-modal-title { font-size: 17px; font-weight: 700; color: #f8fafc; margin-bottom: 16px; }
    .dsh-ph-modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }

    /* Toast 浮层提示 */
    .dsh-ph-toast {
      position: fixed; bottom: 32px; left: 50%; transform: translateX(-50%) translateY(20px);
      padding: 10px 20px; border-radius: 10px; background: rgba(15, 23, 42, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.15); color: #f8fafc; font-size: 13px; font-weight: 500;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5); z-index: 100001; opacity: 0; pointer-events: none;
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1); backdrop-filter: blur(10px);
      display: flex; align-items: center; gap: 8px;
    }
    .dsh-ph-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

    /* 空状态 */
    .dsh-ph-empty {
      text-align: center; padding: 80px 20px; color: #64748b;
    }
    .dsh-ph-empty-icon { font-size: 48px; margin-bottom: 12px; opacity: 0.7; }
    .dsh-ph-empty-text { font-size: 15px; color: #94a3b8; font-weight: 500; }
  `
  document.head.appendChild(s)
}

function showToast(msg: string, icon = '✨'): void {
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
        padding: '6px 12px', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px',
        background: 'rgba(255,255,255,0.05)', color: 'inherit', cursor: 'pointer',
        fontSize: '12px', fontWeight: 500, width: '100%', transition: 'all 0.15s ease',
      } as React.CSSProperties,
      title: '打开项目管理面板',
      onClick: () => setOpen(true),
    }, '📁 项目管理')
  }

  ctx.effect(() => ctx.slots.inject('sidebar.footer.action', () =>
    ctx.slots.register({
      name: 'sidebar.footer.action',
      id: '@dsh-external/dsh-project-hub-panel',
      label: () => '项目管理',
    }, ProjectHubButton),
  ), '@dsh-external/dsh-project-hub: panel')
}

function buildOverlay(close: () => void): HTMLElement {
  const root = document.createElement('div')
  root.className = 'dsh-ph-overlay'

  let state: { projects: Project[]; unassigned: Unassigned[]; meta: { lastArchiveAt: string | null } } = {
    projects: [], unassigned: [], meta: { lastArchiveAt: null }
  }
  let workspaces: Workspace[] = []
  let filter = 'all'
  let searchKeyword = ''
  let detailId: string | null = null

  // ─── 导航栏 ───
  const nav = document.createElement('div')
  nav.className = 'dsh-ph-nav'
  nav.innerHTML = `
    <div class="dsh-ph-brand">
      <div class="dsh-ph-logo-icon">📊</div>
      <div>
        <div class="dsh-ph-title">项目管理中心</div>
        <div class="dsh-ph-subtitle">全局多工作区进度归档与追踪</div>
      </div>
    </div>
    <div class="dsh-ph-nav-actions">
      <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-new"><span>＋</span> 新建项目</button>
      <button class="dsh-ph-btn" id="btn-archive"><span>↻</span> 同步最新进展</button>
      <button class="dsh-ph-btn dsh-ph-btn-close" id="btn-close" title="按 ESC 亦可退出">✕</button>
    </div>
  `
  root.appendChild(nav)

  const main = document.createElement('div')
  main.className = 'dsh-ph-main'
  const container = document.createElement('div')
  container.className = 'dsh-ph-container'
  main.appendChild(container)
  root.appendChild(main)

  // 绑定顶部按钮
  nav.querySelector('#btn-close')?.addEventListener('click', close)

  const btnArchive = nav.querySelector('#btn-archive') as HTMLButtonElement
  btnArchive?.addEventListener('click', async () => {
    btnArchive.disabled = true
    btnArchive.innerHTML = `<span>⏳</span> 同步中…`
    try {
      const res = await api('/archive', {})
      showToast(`进展同步完成：新增 ${res.archived} 条，未分配 ${res.unassigned} 条`, '🎉')
      await refresh()
    } catch (e: any) {
      showToast('进展同步失败: ' + e.message, '⚠️')
    } finally {
      btnArchive.disabled = false
      btnArchive.innerHTML = `<span>↻</span> 同步最新进展`
    }
  })

  nav.querySelector('#btn-new')?.addEventListener('click', () => {
    openCreateModal()
  })

  // ─── 新建项目 Modal ───
  function openCreateModal(): void {
    const backdrop = document.createElement('div')
    backdrop.className = 'dsh-ph-modal-backdrop'
    backdrop.innerHTML = `
      <div class="dsh-ph-modal">
        <div class="dsh-ph-modal-title">✨ 新建项目</div>
        <div style="margin-bottom: 14px;">
          <label class="dsh-ph-field-label">项目名称 *</label>
          <input type="text" id="new-name" class="dsh-ph-input" placeholder="例如：新版个人博客 / 视频生成工作流..." autofocus />
        </div>
        <div style="margin-bottom: 14px;">
          <label class="dsh-ph-field-label">初始状态</label>
          <select id="new-status" class="dsh-ph-select">
            <option value="idea">💡 想法</option>
            <option value="active" selected>⚡ 进行中</option>
            <option value="paused">⏸️ 暂停</option>
            <option value="done">✅ 已完成</option>
          </select>
        </div>
        <div style="margin-bottom: 14px;">
          <label class="dsh-ph-field-label">项目背景与描述</label>
          <textarea id="new-desc" class="dsh-ph-textarea" placeholder="写写这个项目的目标、关键里程碑..."></textarea>
        </div>
        <div class="dsh-ph-modal-actions">
          <button class="dsh-ph-btn" id="modal-cancel">取消</button>
          <button class="dsh-ph-btn dsh-ph-btn-primary" id="modal-submit">创建项目</button>
        </div>
      </div>
    `
    document.body.appendChild(backdrop)

    const nameInput = backdrop.querySelector('#new-name') as HTMLInputElement
    const statusSelect = backdrop.querySelector('#new-status') as HTMLSelectElement
    const descInput = backdrop.querySelector('#new-desc') as HTMLTextAreaElement

    const closeModal = () => backdrop.remove()
    backdrop.querySelector('#modal-cancel')?.addEventListener('click', closeModal)
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal() })

    backdrop.querySelector('#modal-submit')?.addEventListener('click', async () => {
      const name = nameInput.value.trim()
      if (!name) { nameInput.focus(); return }
      try {
        const res = await api('/project', {
          name,
          status: statusSelect.value,
          description: descInput.value.trim(),
        })
        closeModal()
        showToast(`项目「${res.project.name}」已创建`, '🚀')
        detailId = res.project.id
        await refresh()
      } catch (e: any) {
        showToast(e.message, '⚠️')
      }
    })
  }

  // ─── 确认弹窗 ───
  function confirmModal(title: string, msg: string, onConfirm: () => void): void {
    const backdrop = document.createElement('div')
    backdrop.className = 'dsh-ph-modal-backdrop'
    backdrop.innerHTML = `
      <div class="dsh-ph-modal" style="max-width: 380px;">
        <div class="dsh-ph-modal-title" style="color: #f87171;">⚠️ ${title}</div>
        <div style="font-size: 13px; color: #cbd5e1; line-height: 1.5;">${msg}</div>
        <div class="dsh-ph-modal-actions">
          <button class="dsh-ph-btn" id="conf-cancel">取消</button>
          <button class="dsh-ph-btn" id="conf-ok" style="background: #ef4444; border-color: #ef4444; color: #fff;">确认删除</button>
        </div>
      </div>
    `
    document.body.appendChild(backdrop)
    backdrop.querySelector('#conf-cancel')?.addEventListener('click', () => backdrop.remove())
    backdrop.querySelector('#conf-ok')?.addEventListener('click', () => {
      backdrop.remove()
      onConfirm()
    })
  }

  // ─── 渲染统计卡片 ───
  function renderStats(): HTMLElement {
    const counts = { total: state.projects.length, active: 0, idea: 0, done: 0, paused: 0 }
    for (const p of state.projects) {
      if (counts[p.status] !== undefined) counts[p.status]++
    }
    const wrap = document.createElement('div')
    wrap.className = 'dsh-ph-stats'
    wrap.innerHTML = `
      <div class="dsh-ph-stat-card">
        <div><div class="dsh-ph-stat-label">总项目数</div><div class="dsh-ph-stat-val">${counts.total}</div></div>
        <div class="dsh-ph-stat-icon">📁</div>
      </div>
      <div class="dsh-ph-stat-card">
        <div><div class="dsh-ph-stat-label">进行中</div><div class="dsh-ph-stat-val" style="color:#38bdf8;">${counts.active}</div></div>
        <div class="dsh-ph-stat-icon" style="color:#38bdf8;">⚡</div>
      </div>
      <div class="dsh-ph-stat-card">
        <div><div class="dsh-ph-stat-label">灵感 & 想法</div><div class="dsh-ph-stat-val" style="color:#c084fc;">${counts.idea}</div></div>
        <div class="dsh-ph-stat-icon" style="color:#c084fc;">💡</div>
      </div>
      <div class="dsh-ph-stat-card">
        <div><div class="dsh-ph-stat-label">已圆满完成</div><div class="dsh-ph-stat-val" style="color:#4ade80;">${counts.done}</div></div>
        <div class="dsh-ph-stat-icon" style="color:#4ade80;">🎉</div>
      </div>
    `
    return wrap
  }

  // ─── 渲染工具栏 ───
  function renderToolbar(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'dsh-ph-toolbar'

    const tabs = document.createElement('div')
    tabs.className = 'dsh-ph-tabs'
    const tabDefs: Array<[string, string, number]> = [
      ['all', '全部', state.projects.length],
      ['active', '⚡ 进行中', state.projects.filter((p) => p.status === 'active').length],
      ['idea', '💡 想法', state.projects.filter((p) => p.status === 'idea').length],
      ['paused', '⏸️ 暂停', state.projects.filter((p) => p.status === 'paused').length],
      ['done', '✅ 已完成', state.projects.filter((p) => p.status === 'done').length],
      ['inbox', '📥 未分配会话', state.unassigned.length],
    ]

    for (const [key, label, count] of tabDefs) {
      const btn = document.createElement('button')
      btn.className = `dsh-ph-tab ${filter === key ? 'active' : ''}`
      btn.innerHTML = `<span>${label}</span> <span class="dsh-ph-tab-badge">${count}</span>`
      btn.onclick = () => {
        filter = key
        detailId = null
        render()
      }
      tabs.appendChild(btn)
    }

    const search = document.createElement('div')
    search.className = 'dsh-ph-search-wrap'
    search.innerHTML = `
      <span class="dsh-ph-search-icon">🔍</span>
      <input type="text" class="dsh-ph-search-input" placeholder="搜索项目名称、描述..." value="${searchKeyword}" />
    `
    const searchInput = search.querySelector('input') as HTMLInputElement
    searchInput.oninput = () => {
      searchKeyword = searchInput.value.trim().toLowerCase()
      renderGridOnly()
    }

    wrap.append(tabs, search)
    return wrap
  }

  // ─── 渲染项目网格 ───
  function renderGridOnly(): void {
    const gridContainer = container.querySelector('#grid-container')
    if (!gridContainer) return
    gridContainer.innerHTML = ''

    let list = state.projects.filter((p) => filter === 'all' || p.status === filter)
    if (searchKeyword) {
      list = list.filter((p) => p.name.toLowerCase().includes(searchKeyword) || p.description.toLowerCase().includes(searchKeyword))
    }

    if (list.length === 0) {
      gridContainer.innerHTML = `
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">📭</div>
          <div class="dsh-ph-empty-text">${searchKeyword ? '没有匹配的项目' : '当前列表暂无项目'}</div>
          <div style="margin-top: 12px;">
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-empty-new">＋ 立即创建一个</button>
          </div>
        </div>
      `
      gridContainer.querySelector('#btn-empty-new')?.addEventListener('click', openCreateModal)
      return
    }

    const grid = document.createElement('div')
    grid.className = 'dsh-ph-grid'

    for (const p of list) {
      const cfg = STATUS_CONFIG[p.status] || STATUS_CONFIG.idea
      const boundWs = workspaces.filter((w) => p.workspaces.includes(w.id))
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
            <span class="dsh-ph-pill" style="background:${cfg.bg}; color:${cfg.color}; border:1px solid ${cfg.border};">
              ${cfg.icon} ${cfg.label}
            </span>
          </div>
          <div class="dsh-ph-card-title">${p.name}</div>
          <div class="dsh-ph-card-desc">${p.description || '<span style="opacity:0.5;font-style:italic;">暂无详细描述</span>'}</div>
        </div>

        <div class="dsh-ph-progress-wrap">
          <div class="dsh-ph-progress-head">
            <span>当前进度</span>
            <span style="font-weight:600; color:#f8fafc;">${p.progress}%</span>
          </div>
          <div class="dsh-ph-progress-track">
            <div class="dsh-ph-progress-fill" style="width: ${p.progress}%;"></div>
          </div>
          <div class="dsh-ph-card-footer">
            <div class="dsh-ph-ws-tags">
              ${boundWs.length ? boundWs.map((w) => `<span class="dsh-ph-ws-tag" title="${w.path}">📁 ${w.title}</span>`).join('') : '<span style="color:#64748b;">未绑定工作区</span>'}
            </div>
            <span>${timeAgo(p.updatedAt)}</span>
          </div>
        </div>
      `
      grid.appendChild(card)
    }

    gridContainer.appendChild(grid)
  }

  // ─── 渲染未分配箱 ───
  function renderInbox(): void {
    container.innerHTML = ''
    container.appendChild(renderStats())
    container.appendChild(renderToolbar())

    if (state.unassigned.length === 0) {
      const emp = document.createElement('div')
      emp.className = 'dsh-ph-empty'
      emp.innerHTML = `
        <div class="dsh-ph-empty-icon">🎉</div>
        <div class="dsh-ph-empty-text">未分配箱已全部归档！</div>
        <div style="font-size:12px;color:#64748b;margin-top:6px;">所有近期工作区会话均已对齐绑定项目。</div>
      `
      container.appendChild(emp)
      return
    }

    const list = document.createElement('div')
    list.className = 'dsh-ph-inbox-list'

    for (const u of [...state.unassigned].reverse()) {
      const item = document.createElement('div')
      item.className = 'dsh-ph-inbox-item'
      item.innerHTML = `
        <div>
          <div class="dsh-ph-inbox-title">💬 ${u.title}</div>
          <div class="dsh-ph-inbox-meta">
            <span>📂 工作区：${u.workspace || '未知'}</span>
            <span>⏱️ ${timeAgo(u.at)}</span>
            <span style="color:#475569;">${u.sessionId}</span>
          </div>
        </div>
        <div>
          <select class="dsh-ph-select" style="min-width: 180px;">
            <option value="">＋ 归入指定项目…</option>
            ${state.projects.map((p) => `<option value="${p.id}">${p.id} · ${p.name}</option>`).join('')}
          </select>
        </div>
      `
      const sel = item.querySelector('select') as HTMLSelectElement
      sel.onchange = async () => {
        if (!sel.value) return
        try {
          await api('/project/log', { id: sel.value, text: `[归档会话] ${u.title}` })
          showToast(`已归入项目`, '📥')
          await refresh()
        } catch (e: any) {
          showToast(e.message, '⚠️')
        }
      }
      list.appendChild(item)
    }

    container.appendChild(list)
  }

  // ─── 渲染详情页 ───
  function renderDetail(): void {
    const p = state.projects.find((x) => x.id === detailId)
    if (!p) {
      detailId = null
      render()
      return
    }

    container.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'dsh-ph-detail'

    wrap.innerHTML = `
      <div class="dsh-ph-back-btn">
        <button class="dsh-ph-btn" id="btn-back"><span>←</span> 返回项目看板</button>
      </div>

      <div class="dsh-ph-detail-panel">
        <div class="dsh-ph-detail-header">
          <div style="flex: 1;">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
              <span class="dsh-ph-card-id">${p.id}</span>
              <span style="font-size:12px; color:#64748b;">· 创建于 ${p.createdAt.slice(0, 10)}</span>
            </div>
            <input type="text" id="detail-name" class="dsh-ph-detail-title-input" value="${p.name}" />
          </div>
          <div>
            <button class="dsh-ph-btn" id="btn-del" style="color: #f87171; border-color: rgba(239, 68, 68, 0.3);">
              <span>🗑️</span> 删除项目
            </button>
          </div>
        </div>

        <div class="dsh-ph-field-grid">
          <div>
            <label class="dsh-ph-field-label">项目状态</label>
            <select id="detail-status" class="dsh-ph-select">
              ${Object.entries(STATUS_CONFIG).map(([k, v]) => `
                <option value="${k}" ${k === p.status ? 'selected' : ''}>${v.icon} ${v.label}</option>
              `).join('')}
            </select>
          </div>

          <div>
            <label class="dsh-ph-field-label">推进进度</label>
            <div class="dsh-ph-slider-wrap">
              <input type="range" id="detail-progress" class="dsh-ph-slider" min="0" max="100" value="${p.progress}" />
              <span class="dsh-ph-slider-val" id="progress-val">${p.progress}%</span>
            </div>
            <div class="dsh-ph-pct-presets">
              <button class="dsh-ph-pct-btn" data-pct="0">0%</button>
              <button class="dsh-ph-pct-btn" data-pct="25">25%</button>
              <button class="dsh-ph-pct-btn" data-pct="50">50%</button>
              <button class="dsh-ph-pct-btn" data-pct="75">75%</button>
              <button class="dsh-ph-pct-btn" data-pct="100">100%</button>
            </div>
          </div>
        </div>

        <div style="margin-bottom: 20px;">
          <label class="dsh-ph-field-label">项目描述 / 里程碑规划</label>
          <textarea id="detail-desc" class="dsh-ph-textarea" placeholder="填写项目目标、关键功能、待办事项...">${p.description || ''}</textarea>
        </div>

        <div style="margin-bottom: 26px;">
          <label class="dsh-ph-field-label">
            关联工作区 <span style="font-weight:normal;color:#64748b;">(自动归档引擎会抓取这些工作区的每日会话)</span>
          </label>
          <div class="dsh-ph-ws-picker" id="ws-picker"></div>
        </div>

        <!-- 动态时间线 -->
        <div class="dsh-ph-timeline-section">
          <div class="dsh-ph-timeline-header">
            <div class="dsh-ph-section-title">🕒 进展动态时间线 (${p.log.length})</div>
          </div>

          <div class="dsh-ph-log-composer">
            <input type="text" id="new-log-text" class="dsh-ph-log-input" placeholder="输入一条新的进展记录，按 Enter 保存..." />
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-add-log">记录进展</button>
          </div>

          <div class="dsh-ph-timeline" id="timeline-list"></div>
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
      confirmModal('删除项目', `确定彻底删除项目「${p.name}」吗？所有进展动态也将一并移除。`, async () => {
        try {
          await api('/project/delete', { id: p.id })
          showToast('项目已删除', '🗑️')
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
      showToast('项目名称已更新')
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

    // 进度预设按钮
    wrap.querySelectorAll('.dsh-ph-pct-btn').forEach((btn) => {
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
      showToast('项目描述已保存')
      await refresh()
    })

    // 工作区选择器
    const wsPicker = wrap.querySelector('#ws-picker') as HTMLElement
    if (workspaces.length === 0) {
      wsPicker.innerHTML = `<span style="font-size:12px;color:#64748b;">暂无可绑定的活跃工作区</span>`
    } else {
      for (const w of workspaces) {
        const isSelected = p.workspaces.includes(w.id)
        const chip = document.createElement('div')
        chip.className = `dsh-ph-ws-chip ${isSelected ? 'selected' : ''}`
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

    // 添加进展动态
    const logInput = wrap.querySelector('#new-log-text') as HTMLInputElement
    const btnAddLog = wrap.querySelector('#btn-add-log') as HTMLButtonElement
    const handleAddLog = async () => {
      const text = logInput.value.trim()
      if (!text) return
      try {
        await api('/project/log', { id: p.id, text })
        logInput.value = ''
        showToast('进展记录已添加', '✍️')
        await refresh()
      } catch (e: any) {
        showToast(e.message, '⚠️')
      }
    }
    btnAddLog?.addEventListener('click', handleAddLog)
    logInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleAddLog() })

    // 渲染时间线列表
    const timeline = wrap.querySelector('#timeline-list') as HTMLElement
    if (p.log.length === 0) {
      timeline.innerHTML = `
        <div style="padding: 24px 0; font-size:13px; color:#64748b; text-align:center;">
          暂无进展动态。可手动记录一条，或等待每日工作区自动归档。
        </div>
      `
    } else {
      for (const entry of [...p.log].reverse()) {
        const isAuto = entry.kind === 'auto-archive'
        const item = document.createElement('div')
        item.className = 'dsh-ph-tl-item'
        item.innerHTML = `
          <div class="dsh-ph-tl-dot ${isAuto ? 'auto' : ''}"></div>
          <div class="dsh-ph-tl-head">
            <span class="dsh-ph-tl-source">
              ${isAuto ? '🤖 自动归档' : '✍️ 手动记录'}
              ${entry.source ? `<span style="color:#64748b;">· 📂 ${entry.source}</span>` : ''}
            </span>
            <span>${timeAgo(entry.at)} · ${entry.at.slice(0, 16).replace('T', ' ')}</span>
          </div>
          <div class="dsh-ph-tl-body">${entry.text}</div>
        `
        timeline.appendChild(item)
      }
    }

    container.appendChild(wrap)
  }

  // ─── 统一视图渲染 ───
  function render(): void {
    if (detailId) {
      renderDetail()
    } else if (filter === 'inbox') {
      renderInbox()
    } else {
      container.innerHTML = ''
      container.appendChild(renderStats())
      container.appendChild(renderToolbar())
      const gridContainer = document.createElement('div')
      gridContainer.id = 'grid-container'
      container.appendChild(gridContainer)
      renderGridOnly()
    }
  }

  // ─── 数据刷新 ───
  async function refresh(): Promise<void> {
    try {
      const [st, ws] = await Promise.all([api('/state'), api('/workspaces')])
      state = {
        projects: st.projects ?? [],
        unassigned: st.unassigned ?? [],
        meta: st.meta ?? { lastArchiveAt: null },
      }
      workspaces = ws.workspaces ?? []
      render()
    } catch (e: any) {
      container.innerHTML = `
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">⚠️</div>
          <div class="dsh-ph-empty-text">加载项目数据失败: ${e?.message || e}</div>
        </div>
      `
    }
  }

  container.innerHTML = `
    <div class="dsh-ph-empty">
      <div class="dsh-ph-empty-icon">⏳</div>
      <div class="dsh-ph-empty-text">正在加载项目看板...</div>
    </div>
  `
  void refresh()

  return root
}
