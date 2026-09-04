/**
 * UI 小工具：DOM 构建、时间格式、状态光谱、Toast、弹层。
 */
import type { ProjectStatus, RepoRef } from './api'

// ═══ DOM 构建 ═══

type Attrs = Record<string, string | number | boolean | undefined>

/** 极简 h()：h('div', {class:'x', onclick:fn}, ...children) */
export function h(
  tag: string,
  attrs: Attrs | null,
  ...children: (Node | string | null | undefined)[]
): HTMLElement {
  const el = document.createElement(tag)
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === false) continue
      if (k.startsWith('on') && typeof v === 'string') continue
      el.setAttribute(k, String(v))
    }
  }
  for (const c of children) {
    if (c === null || c === undefined) continue
    el.append(c)
  }
  return el
}

// ═══ 状态光谱 ═══

export const STATUS_META: Record<ProjectStatus, { label: string; en: string; color: string }> = {
  idea: { label: '构想', en: 'CONCEPT', color: 'var(--idea)' },
  active: { label: '培育中', en: 'ACTIVE', color: 'var(--active)' },
  paused: { label: '停泊', en: 'PAUSED', color: 'var(--paused)' },
  done: { label: '已成星', en: 'DONE', color: 'var(--done)' },
}

export function statusTag(status: ProjectStatus): HTMLElement {
  const m = STATUS_META[status]
  return h('span', { class: 'status-tag', style: `color:${m.color}` }, m.label)
}

// ═══ 时间 ═══

/** 相对时间 + 悬停看绝对时间 */
export function fmtAgo(iso: string | null | undefined): string {
  if (!iso) return '从未'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return '—'
  const diff = Date.now() - t
  if (diff < 0) return '刚刚'
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m} 分钟前`
  const hh = Math.floor(m / 60)
  if (hh < 24) return `${hh} 小时前`
  const d = Math.floor(hh / 24)
  if (d < 30) return `${d} 天前`
  const mo = Math.floor(d / 30)
  if (mo < 12) return `${mo} 个月前`
  return `${Math.floor(mo / 12)} 年前`
}

export function fmtFull(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function monthKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-')
  return `${y} 年 ${Number(m)} 月`
}

// ═══ 仓库标识 ═══

export function serializeRepo(r: RepoRef): string {
  return `${r.provider}:${r.owner}/${r.repo}`
}

// ═══ Toast ═══

export function toast(msg: string, isErr = false): void {
  let root = document.getElementById('toast-root')
  if (!root) {
    root = h('div', { id: 'toast-root' })
    document.body.appendChild(root)
  }
  const el = h('div', { class: `toast${isErr ? ' err' : ''}` }, msg)
  root.appendChild(el)
  setTimeout(() => {
    el.style.transition = 'opacity .4s'
    el.style.opacity = '0'
    setTimeout(() => el.remove(), 420)
  }, 3200)
}

// ═══ 弹层 ═══

export interface ModalHandle {
  el: HTMLElement
  close: () => void
}

/** 打开全息弹层；build 返回内容节点，可拿到 close 自行关闭 */
export function openModal(build: (close: () => void) => HTMLElement): ModalHandle {
  const mask = h('div', { class: 'modal-mask' })
  const close = (): void => mask.remove()
  mask.addEventListener('mousedown', (e) => {
    if (e.target === mask) close()
  })
  const modal = h('div', { class: 'modal' }, build(close))
  mask.appendChild(modal)
  document.body.appendChild(mask)
  return { el: mask, close }
}

/** 二次确认弹层（删除等危险操作） */
export function confirmModal(title: string, text: string, okLabel: string, onOk: () => void): void {
  openModal((close) => {
    const err = h('div', { class: 'modal-err' })
    const okBtn = h('button', { class: 'btn danger' }, okLabel) as HTMLButtonElement
    okBtn.onclick = () => {
      okBtn.disabled = true
      try {
        onOk()
      } finally {
        close()
      }
    }
    return h('div', null,
      h('h3', null, title),
      h('div', { class: 'm-sub en-deco' }, 'CONFIRM'),
      h('div', { style: 'font-size:13px;color:var(--ink-dim);line-height:1.8' }, text),
      err,
      h('div', { class: 'modal-actions' },
        ((): HTMLElement => { const b = h('button', { class: 'btn' }, '再想想'); b.onclick = () => close(); return b })(),
        okBtn,
      ),
    )
  })
}
