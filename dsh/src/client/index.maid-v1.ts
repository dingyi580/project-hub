/**
 * @dsh-external/dsh-project-hub — client 面板（sidebar.footer.action slot）。
 * 🌊 金鱼娘·深海女仆工坊 (Deep-Sea Maid Atelier) 全双态主题版：
 *  - ☀️ 白昼宫殿·羊脂白瓷与华丽金边 (Day Palace / Porcelain & Gold)
 *  - 🌙 夜阑深海·午夜绀青与沉金浮光 (Midnight Deep Sea / Navy & Antique Gold)
 *  - 自动无缝感知宿主 data-ds-dark-theme 属性切换，并支持右上角一键手动切换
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

const STATUS_CONFIG: Record<string, { label: string; icon: string; lightColor: string; lightBg: string; lightBorder: string; darkColor: string; darkBg: string; darkBorder: string }> = {
  idea: {
    label: '灵感·构想', icon: '✨',
    lightColor: '#475b91', lightBg: 'rgba(71, 91, 145, 0.1)', lightBorder: 'rgba(71, 91, 145, 0.3)',
    darkColor: '#b5c1dd', darkBg: 'rgba(181, 193, 221, 0.12)', darkBorder: 'rgba(181, 193, 221, 0.35)'
  },
  active: {
    label: '进行·推进', icon: '⚜️',
    lightColor: '#936a18', lightBg: 'rgba(197, 164, 104, 0.18)', lightBorder: 'rgba(197, 164, 104, 0.55)',
    darkColor: '#eed299', darkBg: 'rgba(238, 210, 153, 0.15)', darkBorder: 'rgba(211, 180, 119, 0.6)'
  },
  paused: {
    label: '搁置·静止', icon: '⏳',
    lightColor: '#a86214', lightBg: 'rgba(226, 150, 70, 0.15)', lightBorder: 'rgba(226, 150, 70, 0.4)',
    darkColor: '#e2a85e', darkBg: 'rgba(226, 168, 94, 0.14)', darkBorder: 'rgba(226, 168, 94, 0.45)'
  },
  done: {
    label: '圆满·达成', icon: '👑',
    lightColor: '#1b8060', lightBg: 'rgba(38, 166, 126, 0.15)', lightBorder: 'rgba(38, 166, 126, 0.45)',
    darkColor: '#7ee7c9', darkBg: 'rgba(126, 231, 201, 0.14)', darkBorder: 'rgba(126, 231, 201, 0.45)'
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
  const ID = 'dsh-project-hub-maid-dual-styles'
  if (document.getElementById(ID)) return
  const s = document.createElement('style')
  s.id = ID
  s.textContent = `
    /* ─── 变量定义：白昼宫殿 (默认浅色) ─── */
    .dsh-ph-overlay {
      --ph-bg: radial-gradient(circle at 50% 8%, rgba(200, 218, 246, 0.7) 0%, transparent 65%),
               linear-gradient(180deg, #f0f5fc 0%, #dce7f6 100%);
      --ph-text-main: #172347;
      --ph-text-sub: #526789;
      --ph-text-muted: #72829e;
      --ph-gold: #b3883b;
      --ph-gold-soft: #c5a468;
      --ph-gold-border: rgba(197, 164, 104, 0.45);
      --ph-gold-border-strong: rgba(179, 136, 59, 0.75);
      --ph-gold-glow: rgba(197, 164, 104, 0.3);

      --ph-nav-bg: rgba(255, 253, 248, 0.88);
      --ph-nav-shadow: 0 4px 20px rgba(50, 70, 120, 0.1);
      --ph-card-bg: rgba(255, 253, 248, 0.82);
      --ph-card-hover-bg: rgba(255, 255, 255, 0.98);
      --ph-card-shadow: 0 6px 20px rgba(35, 55, 100, 0.08), inset 0 0 0 1px rgba(255, 255, 255, 0.8);
      --ph-card-hover-shadow: 0 14px 34px rgba(35, 55, 100, 0.16), 0 0 16px rgba(197, 164, 104, 0.28);

      --ph-panel-bg: rgba(255, 253, 248, 0.92);
      --ph-input-bg: rgba(243, 247, 254, 0.9);
      --ph-track-bg: rgba(215, 226, 245, 0.85);
      --ph-btn-bg: rgba(255, 253, 248, 0.9);
      --ph-btn-hover-bg: #f5eedf;
      --ph-tab-bg: rgba(228, 236, 248, 0.75);
      --ph-tab-active-bg: rgba(197, 164, 104, 0.22);
      --ph-modal-bg: linear-gradient(180deg, #ffffff 0%, #f4f7fc 100%);
      --ph-toast-bg: rgba(255, 253, 248, 0.96);

      position: fixed; inset: 0; z-index: 99999;
      background: var(--ph-bg); color: var(--ph-text-main);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Segoe UI", Roboto, sans-serif;
      display: flex; flex-direction: column; opacity: 0; transform: scale(0.99);
      transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1), transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
      box-sizing: border-box;
    }

    /* ─── 变量定义：夜阑深海 (深色主题) ─── */
    body[data-ds-dark-theme] .dsh-ph-overlay,
    .dsh-ph-overlay.dark-mode {
      --ph-bg: radial-gradient(circle at 50% 12%, rgba(56, 82, 142, 0.28) 0%, transparent 60%),
               linear-gradient(180deg, #091333 0%, #050d26 100%);
      --ph-text-main: #f8f3e8;
      --ph-text-sub: #b5c1dd;
      --ph-text-muted: #8a9fc4;
      --ph-gold: #eed299;
      --ph-gold-soft: #e2cfaa;
      --ph-gold-border: rgba(225, 207, 170, 0.25);
      --ph-gold-border-strong: rgba(238, 210, 153, 0.7);
      --ph-gold-glow: rgba(225, 191, 124, 0.25);

      --ph-nav-bg: rgba(10, 22, 54, 0.85);
      --ph-nav-shadow: 0 4px 20px rgba(4, 11, 35, 0.45);
      --ph-card-bg: rgba(16, 32, 77, 0.55);
      --ph-card-hover-bg: rgba(22, 42, 98, 0.75);
      --ph-card-shadow: 0 6px 20px rgba(0, 0, 0, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.04);
      --ph-card-hover-shadow: 0 14px 34px rgba(4, 11, 35, 0.6), 0 0 16px rgba(225, 191, 124, 0.25);

      --ph-panel-bg: rgba(14, 28, 70, 0.7);
      --ph-input-bg: rgba(9, 19, 51, 0.75);
      --ph-track-bg: rgba(5, 14, 42, 0.8);
      --ph-btn-bg: rgba(28, 44, 84, 0.65);
      --ph-btn-hover-bg: rgba(45, 68, 125, 0.85);
      --ph-tab-bg: rgba(10, 20, 50, 0.7);
      --ph-tab-active-bg: rgba(197, 164, 104, 0.2);
      --ph-modal-bg: linear-gradient(180deg, #10204d 0%, #091333 100%);
      --ph-toast-bg: rgba(10, 22, 54, 0.95);
    }

    .dsh-ph-overlay.open { opacity: 1; transform: scale(1); }
    .dsh-ph-overlay * { box-sizing: border-box; }

    /* 顶部金丝装饰边 */
    .dsh-ph-overlay::before {
      content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; z-index: 100;
      background: linear-gradient(90deg, #be914b 0%, #eed299 25%, #fff5d7 50%, #eed299 75%, #be914b 100%);
      box-shadow: 0 0 12px var(--ph-gold-glow);
    }

    /* 顶部导航栏 */
    .dsh-ph-nav {
      display: flex; align-items: center; justify-content: space-between;
      padding: 15px 32px; background: var(--ph-nav-bg);
      border-bottom: 1px solid var(--ph-gold-border);
      box-shadow: var(--ph-nav-shadow);
      backdrop-filter: blur(12px); flex-shrink: 0; position: relative;
    }
    .dsh-ph-brand { display: flex; align-items: center; gap: 14px; }
    .dsh-ph-logo-icon {
      width: 38px; height: 38px; border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, #fff8e7, #d3b477 60%, #9e7532);
      color: #172347; font-size: 20px; font-weight: 700;
      display: flex; align-items: center; justify-content: center;
      border: 1px solid #fff5d7;
      box-shadow: 0 0 14px var(--ph-gold-glow), inset 0 1px 2px #fff;
    }
    .dsh-ph-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', 'Source Han Serif SC', serif;
      font-size: 19px; font-weight: 700; color: var(--ph-text-main); letter-spacing: 0.04em;
    }
    .dsh-ph-subtitle { font-size: 11px; color: var(--ph-text-sub); margin-top: 1px; letter-spacing: 0.02em; }

    .dsh-ph-nav-actions { display: flex; align-items: center; gap: 10px; }
    
    /* 按钮通用体系 */
    .dsh-ph-btn {
      padding: 7px 15px; border-radius: 6px; font-size: 13px; font-weight: 500;
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      border: 1px solid var(--ph-gold-border);
      background: var(--ph-btn-bg); color: var(--ph-text-main);
      cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.2);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .dsh-ph-btn:hover {
      background: var(--ph-btn-hover-bg);
      border-color: var(--ph-gold-border-strong);
      transform: translateY(-1px);
      box-shadow: 0 4px 14px var(--ph-gold-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
    }
    .dsh-ph-btn:active { transform: translateY(0); }

    /* 鎏金主按钮 */
    .dsh-ph-btn-primary {
      background: linear-gradient(135deg, #eed299 0%, #c5a468 50%, #ad8542 100%);
      border: 1px solid #fff5d7; color: #08112e !important; font-weight: 700;
      box-shadow: 0 3px 12px rgba(197, 164, 104, 0.4), inset 0 1px 1px rgba(255, 255, 255, 0.8);
    }
    .dsh-ph-btn-primary:hover {
      background: linear-gradient(135deg, #fff2d1 0%, #d8b87e 50%, #be914b 100%);
      box-shadow: 0 4px 18px rgba(238, 210, 153, 0.65), inset 0 1px 2px #fff;
    }

    .dsh-ph-btn-icon {
      width: 32px; height: 32px; padding: 0; justify-content: center;
      border-radius: 50%; font-size: 14px;
    }
    .dsh-ph-btn-close:hover {
      background: rgba(220, 60, 60, 0.15); border-color: #f87171; color: #dc2626;
    }

    /* 主内容区 */
    .dsh-ph-main { flex: 1; overflow-y: auto; padding: 26px 36px 48px; }
    .dsh-ph-container { max-width: 1280px; margin: 0 auto; width: 100%; }

    /* 统计概览卡片 */
    .dsh-ph-stats {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px;
      margin-bottom: 26px;
    }
    .dsh-ph-stat-card {
      background: var(--ph-card-bg); border: 1px solid var(--ph-gold-border);
      border-radius: 10px; padding: 16px 20px;
      display: flex; align-items: center; justify-content: space-between;
      box-shadow: var(--ph-card-shadow); backdrop-filter: blur(8px);
      position: relative; overflow: hidden;
    }
    .dsh-ph-stat-card::after {
      content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 2px;
      background: linear-gradient(90deg, transparent, var(--ph-gold-border), transparent);
    }
    .dsh-ph-stat-label { font-size: 12px; color: var(--ph-text-sub); font-weight: 600; font-family: Georgia, serif; }
    .dsh-ph-stat-val {
      font-size: 26px; font-weight: 700; color: var(--ph-text-main); margin-top: 3px;
      font-family: Georgia, 'Times New Roman', serif;
    }
    .dsh-ph-stat-icon {
      width: 42px; height: 42px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      font-size: 20px; background: rgba(197, 164, 104, 0.12); border: 1px solid var(--ph-gold-border);
    }

    /* 工具栏 & 过滤 Tab */
    .dsh-ph-toolbar {
      display: flex; align-items: center; justify-content: space-between; gap: 16px;
      margin-bottom: 22px; flex-wrap: wrap;
    }
    .dsh-ph-tabs {
      display: flex; gap: 4px; background: var(--ph-tab-bg); padding: 4px; border-radius: 8px;
      border: 1px solid var(--ph-gold-border);
    }
    .dsh-ph-tab {
      padding: 6px 14px; border-radius: 6px; font-size: 12px; font-weight: 500;
      color: var(--ph-text-sub); background: transparent; border: 1px solid transparent; cursor: pointer;
      display: flex; align-items: center; gap: 6px; transition: all 0.15s ease;
      font-family: Georgia, serif;
    }
    .dsh-ph-tab:hover { color: var(--ph-text-main); background: rgba(197, 164, 104, 0.12); }
    .dsh-ph-tab.active {
      background: var(--ph-tab-active-bg); border-color: var(--ph-gold-border-strong);
      color: var(--ph-gold); font-weight: 700;
      box-shadow: 0 0 10px var(--ph-gold-glow);
    }
    .dsh-ph-tab-badge {
      font-size: 10px; padding: 1px 6px; border-radius: 8px;
      background: rgba(197, 164, 104, 0.16); color: var(--ph-text-sub);
    }
    .dsh-ph-tab.active .dsh-ph-tab-badge {
      background: var(--ph-gold); color: #fff; font-weight: 700;
    }

    /* 搜索框 */
    .dsh-ph-search-wrap { position: relative; min-width: 260px; }
    .dsh-ph-search-input {
      width: 100%; padding: 8px 14px 8px 34px; border-radius: 6px;
      border: 1px solid var(--ph-gold-border); background: var(--ph-input-bg);
      color: var(--ph-text-main); font-size: 13px; outline: none; transition: all 0.15s;
    }
    .dsh-ph-search-input:focus {
      border-color: var(--ph-gold); background: var(--ph-btn-bg);
      box-shadow: 0 0 12px var(--ph-gold-glow);
    }
    .dsh-ph-search-icon {
      position: absolute; left: 11px; top: 50%; transform: translateY(-50%);
      color: var(--ph-gold); font-size: 13px; opacity: 0.8; pointer-events: none;
    }

    /* 画框卡片网格 */
    .dsh-ph-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 20px;
    }
    .dsh-ph-card {
      background: var(--ph-card-bg); border: 1px solid var(--ph-gold-border);
      border-radius: 12px; padding: 22px; cursor: pointer;
      display: flex; flex-direction: column; justify-content: space-between; position: relative;
      backdrop-filter: blur(10px); box-shadow: var(--ph-card-shadow);
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .dsh-ph-card:hover {
      transform: translateY(-4px); background: var(--ph-card-hover-bg);
      border-color: var(--ph-gold-border-strong);
      box-shadow: var(--ph-card-hover-shadow);
    }
    .dsh-ph-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
    .dsh-ph-card-id {
      font-family: Georgia, serif; font-size: 11px; font-weight: 700;
      color: var(--ph-gold); letter-spacing: 0.08em; text-transform: uppercase;
    }
    .dsh-ph-card-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      font-size: 17px; font-weight: 700; color: var(--ph-text-main); line-height: 1.35; margin-top: 3px;
    }
    .dsh-ph-card-desc {
      font-size: 13px; color: var(--ph-text-sub); line-height: 1.55; margin-bottom: 18px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      min-height: 40px;
    }
    .dsh-ph-pill {
      font-size: 11px; font-weight: 600; padding: 3px 9px; border-radius: 4px;
      display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;
      font-family: Georgia, serif;
    }

    /* 进度条 */
    .dsh-ph-progress-wrap { margin-top: auto; }
    .dsh-ph-progress-head {
      display: flex; justify-content: space-between; font-size: 11px; color: var(--ph-text-sub);
      margin-bottom: 6px; font-family: Georgia, serif;
    }
    .dsh-ph-progress-track {
      height: 6px; border-radius: 3px; background: var(--ph-track-bg);
      border: 1px solid var(--ph-gold-border); overflow: hidden; position: relative;
    }
    .dsh-ph-progress-fill {
      height: 100%; border-radius: 2px;
      background: linear-gradient(90deg, #9e7532 0%, #c5a468 40%, #eed299 80%, #fff2d1 100%);
      box-shadow: 0 0 8px var(--ph-gold-glow);
      transition: width 0.35s ease;
    }
    .dsh-ph-card-footer {
      display: flex; align-items: center; justify-content: space-between;
      margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--ph-gold-border);
      font-size: 11px; color: var(--ph-text-muted);
    }
    .dsh-ph-ws-tags { display: flex; gap: 4px; flex-wrap: wrap; }
    .dsh-ph-ws-tag {
      padding: 2px 7px; border-radius: 4px;
      background: rgba(197, 164, 104, 0.12); border: 1px solid var(--ph-gold-border);
      color: var(--ph-gold); font-size: 10px; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }

    /* 详情面板 */
    .dsh-ph-detail { max-width: 880px; margin: 0 auto; }
    .dsh-ph-back-btn { margin-bottom: 16px; }
    .dsh-ph-detail-panel {
      background: var(--ph-panel-bg); border: 1px solid var(--ph-gold-border);
      border-radius: 14px; padding: 32px; backdrop-filter: blur(14px);
      box-shadow: var(--ph-card-hover-shadow); position: relative;
    }
    .dsh-ph-detail-header {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 20px;
      padding-bottom: 20px; border-bottom: 1px solid var(--ph-gold-border); margin-bottom: 24px;
    }
    .dsh-ph-detail-title-input {
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      font-size: 23px; font-weight: 700; color: var(--ph-text-main); background: transparent;
      border: 1px solid transparent; border-radius: 6px; padding: 4px 8px; margin: -4px -8px; width: 100%;
      outline: none; transition: all 0.15s;
    }
    .dsh-ph-detail-title-input:focus {
      background: var(--ph-input-bg); border-color: var(--ph-gold);
      box-shadow: 0 0 10px var(--ph-gold-glow);
    }
    .dsh-ph-detail-meta { font-size: 12px; color: var(--ph-text-muted); margin-top: 6px; }

    .dsh-ph-field-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 22px;
    }
    .dsh-ph-field-label {
      font-size: 12px; font-weight: 600; color: var(--ph-gold); margin-bottom: 6px; display: block;
      font-family: Georgia, serif;
    }
    .dsh-ph-select, .dsh-ph-input, .dsh-ph-textarea {
      width: 100%; padding: 9px 14px; border-radius: 6px;
      border: 1px solid var(--ph-gold-border); background: var(--ph-input-bg);
      color: var(--ph-text-main); font-size: 13px; outline: none; transition: border-color 0.15s;
    }
    .dsh-ph-select:focus, .dsh-ph-input:focus, .dsh-ph-textarea:focus {
      border-color: var(--ph-gold); background: var(--ph-btn-bg);
      box-shadow: 0 0 10px var(--ph-gold-glow);
    }
    .dsh-ph-textarea { min-height: 86px; resize: vertical; line-height: 1.6; }

    /* 滑块控件 */
    .dsh-ph-slider-wrap { display: flex; align-items: center; gap: 14px; }
    .dsh-ph-slider {
      flex: 1; -webkit-appearance: none; appearance: none; height: 6px; border-radius: 3px;
      background: var(--ph-track-bg); border: 1px solid var(--ph-gold-border);
      outline: none; cursor: pointer;
    }
    .dsh-ph-slider::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none; width: 18px; height: 18px; border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, #fff8e7, #c5a468);
      cursor: pointer; box-shadow: 0 0 10px var(--ph-gold-glow);
      border: 2px solid #fff; transition: transform 0.1s;
    }
    .dsh-ph-slider::-webkit-slider-thumb:hover { transform: scale(1.18); }
    .dsh-ph-slider-val {
      font-size: 15px; font-weight: 700; color: var(--ph-gold); width: 48px; text-align: right;
      font-family: Georgia, serif;
    }

    .dsh-ph-pct-presets { display: flex; gap: 5px; margin-top: 8px; }
    .dsh-ph-pct-btn {
      padding: 3px 8px; font-size: 11px; border-radius: 4px;
      border: 1px solid var(--ph-gold-border); background: var(--ph-btn-bg);
      color: var(--ph-text-sub); cursor: pointer; font-family: Georgia, serif;
    }
    .dsh-ph-pct-btn:hover {
      background: rgba(197, 164, 104, 0.22); color: var(--ph-gold); border-color: var(--ph-gold);
    }

    /* 工作区选择器 */
    .dsh-ph-ws-picker { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
    .dsh-ph-ws-chip {
      padding: 6px 12px; border-radius: 6px; border: 1px solid var(--ph-gold-border);
      background: var(--ph-btn-bg); color: var(--ph-text-sub); font-size: 12px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 6px; transition: all 0.15s;
    }
    .dsh-ph-ws-chip:hover { border-color: var(--ph-gold); color: var(--ph-text-main); }
    .dsh-ph-ws-chip.selected {
      background: rgba(197, 164, 104, 0.22); border-color: var(--ph-gold); color: var(--ph-gold); font-weight: 700;
      box-shadow: 0 0 10px var(--ph-gold-glow);
    }

    /* 时间线 */
    .dsh-ph-timeline-section { margin-top: 32px; }
    .dsh-ph-timeline-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
    .dsh-ph-section-title {
      font-family: Georgia, 'Times New Roman', serif; font-size: 15px; font-weight: 700; color: var(--ph-gold);
    }

    .dsh-ph-log-composer { display: flex; gap: 10px; margin-bottom: 22px; }
    .dsh-ph-log-input {
      flex: 1; padding: 10px 14px; border-radius: 6px; border: 1px solid var(--ph-gold-border);
      background: var(--ph-input-bg); color: var(--ph-text-main); font-size: 13px; outline: none;
    }
    .dsh-ph-log-input:focus { border-color: var(--ph-gold); box-shadow: 0 0 10px var(--ph-gold-glow); }

    .dsh-ph-timeline {
      position: relative; padding-left: 22px; display: flex; flex-direction: column; gap: 14px;
    }
    .dsh-ph-timeline::before {
      content: ''; position: absolute; left: 7px; top: 6px; bottom: 6px; width: 2px;
      background: linear-gradient(180deg, var(--ph-gold), transparent);
    }
    .dsh-ph-tl-item {
      position: relative; background: var(--ph-card-bg); border: 1px solid var(--ph-gold-border);
      border-radius: 8px; padding: 14px 18px; transition: all 0.15s;
    }
    .dsh-ph-tl-item:hover { background: var(--ph-card-hover-bg); border-color: var(--ph-gold-border-strong); }
    .dsh-ph-tl-dot {
      position: absolute; left: -20px; top: 16px; width: 10px; height: 10px; border-radius: 50%;
      background: var(--ph-gold); border: 2px solid var(--ph-nav-bg); box-shadow: 0 0 0 2px var(--ph-gold-border);
    }
    .dsh-ph-tl-dot.auto { background: #26a67e; box-shadow: 0 0 0 2px rgba(38, 166, 126, 0.4); }
    .dsh-ph-tl-head {
      display: flex; justify-content: space-between; font-size: 11px; color: var(--ph-text-muted); margin-bottom: 5px;
    }
    .dsh-ph-tl-source {
      color: var(--ph-gold); font-weight: 600; display: inline-flex; align-items: center; gap: 4px;
      font-family: Georgia, serif;
    }
    .dsh-ph-tl-body { font-size: 13px; color: var(--ph-text-main); line-height: 1.6; word-break: break-word; }

    /* 未分配会话箱 */
    .dsh-ph-inbox-list { display: flex; flex-direction: column; gap: 12px; }
    .dsh-ph-inbox-item {
      background: var(--ph-card-bg); border: 1px solid var(--ph-gold-border);
      border-radius: 10px; padding: 18px 22px; display: flex; align-items: center; justify-content: space-between; gap: 16px;
      backdrop-filter: blur(8px);
    }
    .dsh-ph-inbox-title { font-size: 14px; font-weight: 600; color: var(--ph-text-main); }
    .dsh-ph-inbox-meta { font-size: 12px; color: var(--ph-text-muted); margin-top: 4px; display: flex; gap: 12px; }

    /* Modal 弹窗 */
    .dsh-ph-modal-backdrop {
      position: fixed; inset: 0; z-index: 100000; background: rgba(10, 20, 45, 0.65);
      backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center;
      padding: 20px; opacity: 0; animation: dshPhFadeIn 0.18s forwards;
    }
    .dsh-ph-modal {
      width: 100%; max-width: 480px; background: var(--ph-modal-bg);
      border: 1px solid var(--ph-gold-border-strong); border-radius: 12px; padding: 26px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35), 0 0 20px var(--ph-gold-glow);
      transform: scale(0.96); animation: dshPhPopIn 0.18s forwards;
    }
    @keyframes dshPhFadeIn { to { opacity: 1; } }
    @keyframes dshPhPopIn { to { transform: scale(1); } }
    .dsh-ph-modal-title {
      font-family: Georgia, 'Times New Roman', serif; font-size: 18px; font-weight: 700;
      color: var(--ph-gold); margin-bottom: 18px; letter-spacing: 0.03em;
    }
    .dsh-ph-modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 22px; }

    /* Toast */
    .dsh-ph-toast {
      position: fixed; bottom: 36px; left: 50%; transform: translateX(-50%) translateY(20px);
      padding: 10px 22px; border-radius: 8px;
      background: var(--ph-toast-bg); border: 1px solid var(--ph-gold-border-strong);
      color: var(--ph-gold); font-size: 13px; font-weight: 600; font-family: Georgia, serif;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25), 0 0 14px var(--ph-gold-glow);
      z-index: 100001; opacity: 0; pointer-events: none;
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1); backdrop-filter: blur(12px);
      display: flex; align-items: center; gap: 8px;
    }
    .dsh-ph-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

    /* 空状态 */
    .dsh-ph-empty { text-align: center; padding: 80px 20px; color: var(--ph-text-muted); }
    .dsh-ph-empty-icon { font-size: 48px; margin-bottom: 12px; opacity: 0.8; }
    .dsh-ph-empty-text { font-size: 15px; color: var(--ph-gold); font-weight: 600; font-family: Georgia, serif; }
  `
  document.head.appendChild(s)
}

function isDarkTheme(): boolean {
  return document.body.hasAttribute('data-ds-dark-theme') || document.body.classList.contains('dark')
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
        background: 'rgba(28, 44, 84, 0.85)', color: '#f8f3e8', cursor: 'pointer',
        fontSize: '12px', fontWeight: 600, width: '100%',
        fontFamily: "Georgia, 'Times New Roman', 'Songti SC', serif",
        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
        transition: 'all 0.2s ease',
      } as React.CSSProperties,
      title: '打开项目管理中心',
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

function buildOverlay(close: () => void): HTMLElement {
  const root = document.createElement('div')
  root.className = 'dsh-ph-overlay'
  let manualDarkMode = isDarkTheme()
  if (manualDarkMode) root.classList.add('dark-mode')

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
      <div class="dsh-ph-logo-icon">⚜️</div>
      <div>
        <div class="dsh-ph-title">项目管理典藏</div>
        <div class="dsh-ph-subtitle">深海工坊·多工作区进度追踪与归档</div>
      </div>
    </div>
    <div class="dsh-ph-nav-actions">
      <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-new"><span>＋</span> 新建项目</button>
      <button class="dsh-ph-btn" id="btn-archive"><span>↻</span> 同步最新进展</button>
      <button class="dsh-ph-btn dsh-ph-btn-icon" id="btn-theme-toggle" title="切换白昼 / 夜阑视觉">
        ${manualDarkMode ? '🌙' : '☀️'}
      </button>
      <button class="dsh-ph-btn dsh-ph-btn-icon dsh-ph-btn-close" id="btn-close" title="按 ESC 退出">✕</button>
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

  const btnThemeToggle = nav.querySelector('#btn-theme-toggle') as HTMLButtonElement
  btnThemeToggle?.addEventListener('click', () => {
    manualDarkMode = !manualDarkMode
    if (manualDarkMode) {
      root.classList.add('dark-mode')
      btnThemeToggle.textContent = '🌙'
      showToast('已切换至：夜阑深海主题', '🌙')
    } else {
      root.classList.remove('dark-mode')
      btnThemeToggle.textContent = '☀️'
      showToast('已切换至：白昼宫殿主题', '☀️')
    }
    render()
  })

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
        <div class="dsh-ph-modal-title">✨ 新建项目典藏</div>
        <div style="margin-bottom: 14px;">
          <label class="dsh-ph-field-label">项目名称 *</label>
          <input type="text" id="new-name" class="dsh-ph-input" placeholder="例如：新版个人博客 / 视频生成工作流..." autofocus />
        </div>
        <div style="margin-bottom: 14px;">
          <label class="dsh-ph-field-label">初始状态</label>
          <select id="new-status" class="dsh-ph-select">
            <option value="idea">✨ 灵感·构想</option>
            <option value="active" selected>⚜️ 进行·推进</option>
            <option value="paused">⏳ 搁置·静止</option>
            <option value="done">👑 圆满·达成</option>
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
        showToast(`项目「${res.project.name}」已立项`, '⚜️')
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
        <div class="dsh-ph-modal-title" style="color: #dc2626;">⚠️ ${title}</div>
        <div style="font-size: 13px; color: var(--ph-text-sub); line-height: 1.6;">${msg}</div>
        <div class="dsh-ph-modal-actions">
          <button class="dsh-ph-btn" id="conf-cancel">取消</button>
          <button class="dsh-ph-btn" id="conf-ok" style="background: #dc2626; border-color: #dc2626; color: #fff;">确认删除</button>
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
        <div><div class="dsh-ph-stat-label">总项目典藏</div><div class="dsh-ph-stat-val">${counts.total}</div></div>
        <div class="dsh-ph-stat-icon">📜</div>
      </div>
      <div class="dsh-ph-stat-card">
        <div><div class="dsh-ph-stat-label">推进中</div><div class="dsh-ph-stat-val" style="color:var(--ph-gold);">${counts.active}</div></div>
        <div class="dsh-ph-stat-icon" style="color:var(--ph-gold);">⚜️</div>
      </div>
      <div class="dsh-ph-stat-card">
        <div><div class="dsh-ph-stat-label">构想与灵感</div><div class="dsh-ph-stat-val" style="color:#526aa8;">${counts.idea}</div></div>
        <div class="dsh-ph-stat-icon" style="color:#526aa8;">✨</div>
      </div>
      <div class="dsh-ph-stat-card">
        <div><div class="dsh-ph-stat-label">已圆满完成</div><div class="dsh-ph-stat-val" style="color:#1b8060;">${counts.done}</div></div>
        <div class="dsh-ph-stat-icon" style="color:#1b8060;">👑</div>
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
      ['active', '⚜️ 推进中', state.projects.filter((p) => p.status === 'active').length],
      ['idea', '✨ 构想', state.projects.filter((p) => p.status === 'idea').length],
      ['paused', '⏳ 搁置', state.projects.filter((p) => p.status === 'paused').length],
      ['done', '👑 完成', state.projects.filter((p) => p.status === 'done').length],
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
      <input type="text" class="dsh-ph-search-input" placeholder="搜索项目典藏、描述..." value="${searchKeyword}" />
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
          <div class="dsh-ph-empty-icon">📜</div>
          <div class="dsh-ph-empty-text">${searchKeyword ? '未觅得匹配的项目典藏' : '当前卷轴尚无项目'}</div>
          <div style="margin-top: 14px;">
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-empty-new">＋ 开启第一份项目</button>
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

      const isDark = manualDarkMode
      const pillColor = isDark ? cfg.darkColor : cfg.lightColor
      const pillBg = isDark ? cfg.darkBg : cfg.lightBg
      const pillBorder = isDark ? cfg.darkBorder : cfg.lightBorder

      card.innerHTML = `
        <div>
          <div class="dsh-ph-card-top">
            <span class="dsh-ph-card-id">${p.id}</span>
            <span class="dsh-ph-pill" style="background:${pillBg}; color:${pillColor}; border:1px solid ${pillBorder};">
              ${cfg.icon} ${cfg.label}
            </span>
          </div>
          <div class="dsh-ph-card-title">${p.name}</div>
          <div class="dsh-ph-card-desc">${p.description || '<span style="opacity:0.45;font-style:italic;">暂无详细背景记录</span>'}</div>
        </div>

        <div class="dsh-ph-progress-wrap">
          <div class="dsh-ph-progress-head">
            <span>推进达成度</span>
            <span style="font-weight:700; color:var(--ph-gold);">${p.progress}%</span>
          </div>
          <div class="dsh-ph-progress-track">
            <div class="dsh-ph-progress-fill" style="width: ${p.progress}%;"></div>
          </div>
          <div class="dsh-ph-card-footer">
            <div class="dsh-ph-ws-tags">
              ${boundWs.length ? boundWs.map((w) => `<span class="dsh-ph-ws-tag" title="${w.path}">📁 ${w.title}</span>`).join('') : '<span style="color:var(--ph-text-muted);">未关联工坊工作区</span>'}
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
        <div class="dsh-ph-empty-icon">👑</div>
        <div class="dsh-ph-empty-text">所有工坊产出皆已归档整齐！</div>
        <div style="font-size:12px;color:var(--ph-text-muted);margin-top:6px;">近期工作区会话均已对齐专属项目。</div>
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
            <span>📂 来源工作区：${u.workspace || '未知'}</span>
            <span>⏱️ ${timeAgo(u.at)}</span>
            <span style="color:var(--ph-text-muted);">${u.sessionId}</span>
          </div>
        </div>
        <div>
          <select class="dsh-ph-select" style="min-width: 190px;">
            <option value="">＋ 归入专属项目…</option>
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
        <button class="dsh-ph-btn" id="btn-back"><span>←</span> 返回项目卷轴</button>
      </div>

      <div class="dsh-ph-detail-panel">
        <div class="dsh-ph-detail-header">
          <div style="flex: 1;">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
              <span class="dsh-ph-card-id">${p.id}</span>
              <span style="font-size:12px; color:var(--ph-text-muted);">· 始建于 ${p.createdAt.slice(0, 10)}</span>
            </div>
            <input type="text" id="detail-name" class="dsh-ph-detail-title-input" value="${p.name}" />
          </div>
          <div>
            <button class="dsh-ph-btn" id="btn-del" style="color: #dc2626; border-color: rgba(220, 38, 38, 0.45); background: rgba(220, 38, 38, 0.08);">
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
            <label class="dsh-ph-field-label">推进达成度</label>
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

        <div style="margin-bottom: 22px;">
          <label class="dsh-ph-field-label">项目背景 / 里程碑卷宗</label>
          <textarea id="detail-desc" class="dsh-ph-textarea" placeholder="填写项目目标、关键功能、待办事项...">${p.description || ''}</textarea>
        </div>

        <div style="margin-bottom: 28px;">
          <label class="dsh-ph-field-label">
            关联工坊工作区 <span style="font-weight:normal;color:var(--ph-text-muted);">(每日同步引擎将抓取这些工作区的最新进展)</span>
          </label>
          <div class="dsh-ph-ws-picker" id="ws-picker"></div>
        </div>

        <!-- 动态时间线 -->
        <div class="dsh-ph-timeline-section">
          <div class="dsh-ph-timeline-header">
            <div class="dsh-ph-section-title">🕒 进展动态印记 (${p.log.length})</div>
          </div>

          <div class="dsh-ph-log-composer">
            <input type="text" id="new-log-text" class="dsh-ph-log-input" placeholder="记录一条新的进展印记，按 Enter 保存..." />
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-add-log">记录印记</button>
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
      confirmModal('删除项目', `确定彻底移除项目「${p.name}」吗？所有动态印记也将一并归档封存。`, async () => {
        try {
          await api('/project/delete', { id: p.id })
          showToast('项目已移除', '🗑️')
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
      wsPicker.innerHTML = `<span style="font-size:12px;color:var(--ph-text-muted);">暂无可绑定的活跃工作区</span>`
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
        showToast('进展印记已记录', '⚜️')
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
        <div style="padding: 26px 0; font-size:13px; color:var(--ph-text-muted); text-align:center; font-family:Georgia,serif;">
          尚无动态印记。可手动记上一笔，或等待每日工坊自动同步。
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
              ${isAuto ? '🤖 工坊同步' : '✍️ 手工记录'}
              ${entry.source ? `<span style="color:var(--ph-text-muted);">· 📂 ${entry.source}</span>` : ''}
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
          <div class="dsh-ph-empty-text">加载项目卷宗失败: ${e?.message || e}</div>
        </div>
      `
    }
  }

  container.innerHTML = `
    <div class="dsh-ph-empty">
      <div class="dsh-ph-empty-icon">⚜️</div>
      <div class="dsh-ph-empty-text">正在展开项目卷轴...</div>
    </div>
  `
  void refresh()

  return root
}
