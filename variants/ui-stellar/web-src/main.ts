/**
 * 星野观测台 · 入口：先探会话——没登录渲染入舱门，登录过直接展开观测台。
 * 面板内任何 API 抛 401 都会退回这道门（重新校验会话）。
 */
import { api, ApiError, type Project, type ProvidersInfo, type StateData } from './api'
import { ensureStyles } from './styles'
import { startStarfield } from './starfield'
import { h, fmtAgo, fmtFull, toast } from './ui'
import { renderField, legendLine } from './views/field'
import { renderDetail } from './views/detail'
import { openProjectForm, openPasswordForm } from './views/forms'

// ═══ 全局状态 ═══

interface AppState {
  projects: Project[]
  lastSyncAt: string | null
  providers: ProvidersInfo | null
}

const app: AppState = { projects: [], lastSyncAt: null, providers: null }

type Route = { name: 'field' } | { name: 'detail'; id: string }
let route: Route = { name: 'field' }

// ═══ 数据加载（401 统一退回登录门）═══

async function loadState(): Promise<void> {
  try {
    const [s, p] = await Promise.all([api.state(), api.providers().catch(() => null)])
    applyState(s)
    app.providers = p ? p.providers : null
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      enterGate()
      return
    }
    toast(e instanceof ApiError ? e.message : '数据加载失败', true)
  }
}

function applyState(s: StateData): void {
  app.projects = s.projects
  app.lastSyncAt = s.meta.lastSyncAt
}

// ═══ 面板骨架 ═══

function mountShell(): HTMLElement {
  document.getElementById('boot')?.remove()
  document.querySelector('.gate')?.remove()
  document.querySelector('.topbar')?.remove()
  document.getElementById('view-root')?.remove()

  // 顶栏：品牌 / 元信息 / 操作
  const metaSync = h('span', null)
  const metaProviders = h('span', { class: 'provider-hint' })

  const syncAllBtn = h('button', { class: 'btn' }, '全量巡天') as HTMLButtonElement
  syncAllBtn.onclick = () => {
    const ring = h('span', { class: 'pulse-ring' })
    syncAllBtn.appendChild(ring)
    setTimeout(() => ring.remove(), 1200)
    syncAllBtn.disabled = true
    api.syncAll()
      .then(async (r) => {
        toast(`巡天完成：捕获 ${r.added} 条光轨${r.imported > 0 ? ` · 自动立项 ${r.imported} 个` : ''}`)
        await refresh()
      })
      .catch((e) => {
        // 409 = 已有同步进行中，按后端提示语原样展示
        toast(e instanceof ApiError ? e.message : '巡天失败', true)
      })
      .finally(() => { syncAllBtn.disabled = false })
  }

  const newBtn = h('button', { class: 'btn primary' }, '＋ 新星体')
  newBtn.onclick = () => openProjectForm(null, () => void refresh())

  const pwdBtn = h('button', { class: 'btn' }, '口令')
  pwdBtn.onclick = () => openPasswordForm()

  const outBtn = h('button', { class: 'btn' }, '离舱')
  outBtn.onclick = () => {
    void api.logout().catch(() => undefined).finally(() => enterGate())
  }

  const brand = h('div', { class: 'brand' },
    h('span', { class: 'cn' }, '星野观测台'),
    h('span', { class: 'en-deco' }, 'STELLAR OBSERVATORY'),
  )
  brand.onclick = () => { route = { name: 'field' }; void render() }

  const topbar = h('header', { class: 'topbar' },
    brand,
    h('div', { class: 'top-meta' }, metaSync, metaProviders),
    h('div', { class: 'spacer' }),
    newBtn, syncAllBtn, pwdBtn, outBtn,
  )

  const view = h('main', { class: 'view', id: 'view-root' })
  document.body.append(topbar, view)

  // 元信息刷新（顶栏）
  const paintMeta = (): void => {
    metaSync.textContent = app.lastSyncAt
      ? `上次巡天 ${fmtAgo(app.lastSyncAt)}`
      : '尚未巡天'
    metaSync.setAttribute('title', fmtFull(app.lastSyncAt))
    if (app.providers) {
      const g = app.providers.gitee
      const gh = app.providers.github
      metaProviders.textContent = ''
      metaProviders.append(
        h('span', { class: g.configured ? 'on' : 'off' }, `Gitee ${g.configured ? '已配令牌' : '未配令牌'}`),
        ' · ',
        h('span', { class: gh.configured ? 'on' : 'off' }, `GitHub ${gh.configured ? '已配令牌' : '未配令牌'}`),
      )
    } else {
      metaProviders.textContent = ''
    }
  }
  paintMeta()
  // paintMeta 需要跟随 refresh 更新——挂到 view 上随 render 重绘
  ;(view as HTMLElement & { paintMeta?: () => void }).paintMeta = paintMeta

  return view
}

// ═══ 渲染路由 ═══

async function refresh(): Promise<void> {
  await loadState()
  if (!document.getElementById('view-root')) return // 已被退回登录门
  const view = document.getElementById('view-root') as HTMLElement & { paintMeta?: () => void }
  view.paintMeta?.()
  await render()
}

async function render(): Promise<void> {
  const view = document.getElementById('view-root')
  if (!view) return
  if (route.name === 'field') {
    renderField(view, {
      getProjects: () => app.projects,
      openDetail: (id) => { route = { name: 'detail', id }; void render() },
      refresh,
    })
    view.appendChild(legendLine())
  } else {
    await renderDetail(view, route.id, {
      getProject: (id) => app.projects.find((p) => p.id === id),
      back: () => { route = { name: 'field' }; void render() },
      refresh,
    })
  }
}

// ═══ 登录门 ═══

function enterGate(): void {
  ensureStyles()
  document.getElementById('boot')?.remove()
  document.querySelector('.topbar')?.remove()
  document.getElementById('view-root')?.remove()
  document.querySelector('.gate')?.remove()

  const userInput = h('input', { class: 'glow-input', type: 'text', placeholder: '观测员代号', autocomplete: 'username' }) as HTMLInputElement
  const passInput = h('input', { class: 'glow-input', type: 'password', placeholder: '入舱口令', autocomplete: 'current-password' }) as HTMLInputElement
  const errLine = h('div', { class: 'gate-err' })
  const goBtn = h('button', { class: 'btn primary', style: 'width:100%;padding:12px' }, '进 入 观 测 台') as HTMLButtonElement

  const submit = async (): Promise<void> => {
    const username = userInput.value.trim()
    const password = passInput.value
    if (!username || !password) {
      errLine.textContent = '请填写代号与口令'
      return
    }
    goBtn.disabled = true
    goBtn.textContent = '校准坐标中…'
    errLine.textContent = ''
    try {
      await api.login(username, password)
      await enterObservatory()
      return
    } catch (e) {
      // 429 限速锁定 / 401 口令错误：直接展示后端 error 文案
      errLine.textContent = e instanceof ApiError ? e.message : '网络异常，请重试'
    }
    goBtn.disabled = false
    goBtn.textContent = '进 入 观 测 台'
  }
  goBtn.onclick = () => void submit()
  passInput.onkeydown = (e) => { if (e.key === 'Enter') void submit() }
  userInput.onkeydown = (e) => { if (e.key === 'Enter') passInput.focus() }

  const gate = h('div', { class: 'gate' },
    h('div', { class: 'gate-card' },
      h('div', { class: 'gate-logo' }, planetSvg()),
      h('h1', null, '星野观测台'),
      h('div', { class: 'en-deco', style: 'margin-bottom:30px' }, 'STELLAR OBSERVATORY'),
      userInput,
      passInput,
      errLine,
      goBtn,
      h('div', { style: 'margin-top:20px;font-size:11px;color:var(--ink-faint);letter-spacing:0.08em' },
        '连续失败过多将被暂时挡在舱门外'),
    ),
  )
  document.body.appendChild(gate)
  userInput.focus()
}

/** 简约星球 + 光环（内联 SVG，登录卡与启动页共用） */
export function planetSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.innerHTML = `
    <circle cx="50" cy="50" r="17" fill="#4de8c2" opacity="0.9"/>
    <circle cx="44" cy="44" r="6" fill="#eafff8" opacity="0.8"/>
    <ellipse cx="50" cy="50" rx="36" ry="11" fill="none" stroke="#8a7dff" stroke-width="2"
      stroke-opacity="0.8" transform="rotate(-18 50 50)"/>
  `
  return svg
}

// ═══ 进入观测台 ═══

async function enterObservatory(): Promise<void> {
  const view = mountShell()
  view.appendChild(h('div', { class: 'empty-hint' },
    h('div', { class: 'big' }, '正在校准星图…'),
    h('div', { class: 'en-deco' }, 'ALIGNING STAR MAP'),
  ))
  await loadState()
  if (!document.getElementById('view-root')) return // 401：已退回登录门
  route = { name: 'field' }
  ;(document.getElementById('view-root') as HTMLElement & { paintMeta?: () => void }).paintMeta?.()
  await render()
}

// ═══ 启动 ═══

async function main(): Promise<void> {
  ensureStyles()
  // 背景：极光星云层 + 星点 canvas
  const nebula = h('div', { id: 'nebula' })
  const stars = h('canvas', { id: 'stars' }) as HTMLCanvasElement
  document.body.prepend(nebula, stars)
  startStarfield(stars)

  try {
    const me = await api.me()
    if (me.username) {
      await enterObservatory()
      return
    }
  } catch {
    // 未登录或网络异常都落到登录门
  }
  enterGate()
}

void main()
