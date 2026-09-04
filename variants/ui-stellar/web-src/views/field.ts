/**
 * 星野视图：项目 = 悬浮培养舱发光体阵列；可切换紧凑「星表」行式列表。
 * 球体大小映射最近活跃度，亮度映射 progress；hover 光环展开显示详情。
 */
import type { Project, ProjectStatus } from '../api'
import { h, fmtAgo, statusTag, STATUS_META, toast } from '../ui'
import { openProjectForm } from './forms'

export interface FieldCtx {
  getProjects: () => Project[]
  openDetail: (id: string) => void
  refresh: () => Promise<void>
}

type ViewMode = 'field' | 'list'

/** 活跃度：最近 90 天内的动态条数，加一条最近时间的微加权 */
function activity(p: Project): number {
  const cutoff = Date.now() - 90 * 86400_000
  const recent = p.log.filter((e) => new Date(e.at).getTime() > cutoff).length
  return recent + Math.min(2, p.log.length * 0.1)
}

function latestText(p: Project): string {
  if (p.log.length === 0) return '尚无光轨，等待第一次心跳'
  const last = [...p.log].sort((a, b) => b.at.localeCompare(a.at))[0]
  return last.text
}

// ═══ 球体阵列 ═══

function orbCell(p: Project, ctx: FieldCtx, index: number): HTMLElement {
  const act = activity(p)
  // 大小 36~84px：sqrt 压缩避免极端值；亮度 0.28~1 由 progress 决定
  const size = Math.round(36 + Math.min(48, Math.sqrt(act) * 13))
  const alpha = (0.28 + 0.72 * (p.progress / 100)).toFixed(2)
  const color = STATUS_META[p.status].color

  const orb = h('div', {
    class: 'orb',
    style: [
      `width:${size}px`, `height:${size}px`, `opacity:${alpha}`, `color:${color}`,
      `background:radial-gradient(circle at 34% 30%, #ffffff 0%, ${color} 26%, transparent 72%)`,
      `box-shadow:0 0 ${size * 0.5}px ${color}, 0 0 ${size * 1.1}px color-mix(in srgb, ${color} 45%, transparent)`,
      `animation-duration:${(6 + (index % 5) * 1.1).toFixed(1)}s`,
      `animation-delay:-${(index * 0.9).toFixed(1)}s`,
    ].join(';'),
  })
  const halo = h('div', {
    class: 'orb-halo',
    style: `width:${size + 34}px;height:${size + 34}px;color:${color}`,
  })

  const last = [...p.log].sort((a, b) => b.at.localeCompare(a.at))[0]
  const tip = h('div', { class: 'orb-tip' },
    h('div', { class: 'name' }, p.name),
    h('div', { style: 'display:flex;align-items:center;gap:8px' },
      statusTag(p.status),
      h('span', { class: 'glow-num', style: `font-size:13px;color:${color}` }, `${p.progress}%`),
    ),
    h('div', { class: 'pbar', style: `margin-top:8px;color:${color}` },
      h('i', { style: `width:${p.progress}%` })),
    h('div', { class: 'last' }, latestText(p)),
    last ? h('div', { class: 'last', style: 'margin-top:3px;color:var(--ink-faint)' }, fmtAgo(last.at)) : null,
  )

  const cell = h('div', { class: 'orb-cell', style: `animation-delay:${(index * 0.05).toFixed(2)}s` }, halo, orb, tip)
  cell.onclick = () => ctx.openDetail(p.id)
  return cell
}

// ═══ 星表行 ═══

function listRow(p: Project, ctx: FieldCtx, index: number): HTMLElement {
  const color = STATUS_META[p.status].color
  const last = [...p.log].sort((a, b) => b.at.localeCompare(a.at))[0]
  const row = h('div', { class: 'row-item', style: `animation-delay:${(index * 0.04).toFixed(2)}s` },
    h('span', { class: 'row-dot', style: `color:${color}` }),
    h('div', { class: 'row-name' }, p.name, h('span', { class: 'pid' }, p.id)),
    h('div', null, statusTag(p.status)),
    h('div', { class: 'hide-sm' },
      h('div', { class: 'pbar', style: `color:${color};margin-bottom:5px` }, h('i', { style: `width:${p.progress}%` })),
      h('div', { class: 'row-sub' }, `${p.log.length} 条光轨 · ${p.repos.length} 个数据源`),
    ),
    h('div', { class: 'row-sub hide-sm' }, last ? fmtAgo(last.at) : '—'),
    h('div', { class: 'row-chevron' }, '›'),
  )
  row.onclick = () => ctx.openDetail(p.id)
  return row
}

// ═══ 视图入口 ═══

let mode: ViewMode = (localStorage.getItem('stellar.view') as ViewMode) || 'field'

export function renderField(root: HTMLElement, ctx: FieldCtx): void {
  root.textContent = ''
  const projects = ctx.getProjects()

  const mkToggle = (m: ViewMode, label: string): HTMLElement => {
    const b = h('button', { class: `btn${mode === m ? ' on' : ''}` }, label)
    b.onclick = () => {
      if (mode === m) return
      mode = m
      localStorage.setItem('stellar.view', m)
      renderField(root, ctx)
    }
    return b
  }

  const head = h('div', { class: 'view-head' },
    h('h2', null, '培养舱阵列'),
    h('span', { class: 'en-deco' }, 'INCUBATION FIELD'),
    h('div', { class: 'view-toggle' }, mkToggle('field', '星野'), mkToggle('list', '星表')),
  )

  root.appendChild(head)

  if (projects.length === 0) {
    const hint = h('div', { class: 'empty-hint' },
      h('div', { class: 'big' }, '星野尚无光点'),
      h('div', { class: 'en-deco', style: 'margin-bottom:22px' }, 'THE SKY IS EMPTY'),
    )
    const btn = h('button', { class: 'btn primary' }, '点亮第一颗星体')
    btn.onclick = () => openProjectForm(null, () => void ctx.refresh())
    hint.appendChild(btn)
    root.appendChild(hint)
    return
  }

  // 排序：最近活跃在前（按最新动态时间，没动态的按创建时间）
  const sorted = [...projects].sort((a, b) => {
    const la = a.log.length ? Math.max(...a.log.map((e) => e.at).map((s) => new Date(s).getTime())) : new Date(a.createdAt).getTime()
    const lb = b.log.length ? Math.max(...b.log.map((e) => e.at).map((s) => new Date(s).getTime())) : new Date(b.createdAt).getTime()
    return lb - la
  })

  if (mode === 'field') {
    root.appendChild(h('div', { class: 'orb-field' }, ...sorted.map((p, i) => orbCell(p, ctx, i))))
  } else {
    root.appendChild(h('div', { class: 'row-list' }, ...sorted.map((p, i) => listRow(p, ctx, i))))
  }
}

/** 状态光谱图例（放在星野底部） */
export function legendLine(): HTMLElement {
  return h('div', { style: 'margin-top:34px;display:flex;gap:18px;flex-wrap:wrap;font-size:11px;color:var(--ink-faint)' },
    ...(Object.keys(STATUS_META) as ProjectStatus[]).map((s) =>
      h('span', null, h('span', { style: `color:${STATUS_META[s].color}` }, '●'), ` ${STATUS_META[s].label}`),
    ),
    h('span', { style: 'margin-left:auto' }, '球体大小 = 最近活跃 · 亮度 = 进度'),
  )
}

export { toast }
