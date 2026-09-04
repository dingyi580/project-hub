/**
 * 详情视图：全息信息板（进度/状态/操作）+ 仓库状态卡 + 星座图时间线。
 * 每条动态/提交是一颗星，垂直主轴连线成轨，按月分组。
 */
import {
  api, ApiError,
  type Project, type ProgressEntry, type RepoSummary,
} from '../api'
import { h, fmtAgo, fmtFull, monthKey, monthLabel, statusTag, STATUS_META, toast } from '../ui'
import { openProjectForm, openLogForm, confirmDeleteProject } from './forms'

export interface DetailCtx {
  getProject: (id: string) => Project | undefined
  back: () => void
  refresh: () => Promise<void>
}

// ═══ 仓库状态卡 ═══

function repoCard(r: RepoSummary): HTMLElement {
  const branch = r.defaultBranch ? `⎇ ${r.defaultBranch}` : ''
  const visibility = r.isPrivate === undefined ? '' : r.isPrivate ? '私有' : '公开'
  const lines: (HTMLElement | string | null)[] = []
  if (r.description) lines.push(h('div', { class: 'rline' }, r.description))
  if (!r.ok) {
    lines.push(h('div', { class: 'rerr' }, `✗ ${r.error || '仓库不可达'}`))
  } else {
    lines.push(h('div', { class: 'rline' }, [
      branch, visibility ? ` · ${visibility}` : '',
      r.lastCommitAt ? ` · 最后提交 ${fmtAgo(r.lastCommitAt)}` : (r.pushedAt ? ` · 推送 ${fmtAgo(r.pushedAt)}` : ''),
    ].join('')))
    if (r.lastSubject) lines.push(h('div', { class: 'rline', style: 'color:var(--ink)' }, `➤ ${r.lastSubject}`))
  }
  const nameEl = r.htmlUrl
    ? h('a', { href: r.htmlUrl, target: '_blank', rel: 'noreferrer' }, r.fullName)
    : r.fullName
  return h('div', { class: 'repo-card' },
    h('span', { class: 'provider-chip' }, r.provider.toUpperCase()),
    h('div', { class: 'rname' }, nameEl),
    ...lines,
  )
}

// ═══ 时间线节点 ═══

function commitNode(e: ProgressEntry, index: number): HTMLElement {
  const c = e.commit
  const star = h('span', { class: 'tl-star' })

  const stat = c
    ? h('span', { class: 'tl-stat' },
        h('span', { class: 'ins' }, `+${c.insertions}`), ' ',
        h('span', { class: 'del' }, `-${c.deletions}`), ' ',
        h('span', { style: 'color:var(--ink-dim)' }, `${c.files} 个文件`),
      )
    : null

  // 文件清单展开
  let fileToggle: HTMLElement | null = null
  let fileList: HTMLElement | null = null
  if (c?.fileList && c.fileList.length > 0) {
    fileList = h('div', { class: 'tl-filelist' }, c.fileList.join('\n'))
    fileList.style.whiteSpace = 'pre-wrap'
    fileToggle = h('span', { class: 'tl-files-toggle' }, `▸ 展开文件（${c.fileList.length}）`)
    fileToggle.onclick = () => {
      const open = fileList!.classList.toggle('open')
      fileToggle!.textContent = open ? `▾ 收起文件` : `▸ 展开文件（${c.fileList!.length}）`
    }
  }

  const link = c?.url
    ? h('a', { href: c.url, target: '_blank', rel: 'noreferrer', title: '查看提交' }, '↗')
    : null

  return h('div', { class: 'tl-node', style: `animation-delay:${Math.min(index * 0.04, 0.6).toFixed(2)}s` },
    star,
    h('div', { class: 'tl-card' },
      h('div', { class: 'tl-head' },
        c ? h('span', { class: 'tl-hash' }, c.short) : null,
        h('span', { class: 'tl-subject' }, e.text),
        link,
      ),
      h('div', { class: 'tl-meta' },
        c ? h('span', null, `${c.author}`) : null,
        c ? h('span', { class: 'tl-hash', style: 'color:var(--ink-faint);text-shadow:none' }, c.repoName) : null,
        h('span', { title: fmtFull(e.at) }, fmtAgo(e.at)),
        stat,
        fileToggle,
      ),
      c?.body ? h('div', { class: 'tl-body' }, c.body) : null,
      fileList,
    ),
  )
}

function manualNode(e: ProgressEntry, index: number): HTMLElement {
  return h('div', { class: 'tl-node manual', style: `animation-delay:${Math.min(index * 0.04, 0.6).toFixed(2)}s` },
    h('span', { class: 'tl-star' }),
    h('div', { class: 'tl-card' },
      h('div', { class: 'tl-head' },
        h('span', { class: 'tl-kind' }, '手记'),
        h('span', { class: 'tl-subject' }, e.text),
      ),
      h('div', { class: 'tl-meta' },
        h('span', { title: fmtFull(e.at) }, fmtAgo(e.at)),
      ),
    ),
  )
}

// ═══ 详情入口 ═══

export async function renderDetail(root: HTMLElement, id: string, ctx: DetailCtx): Promise<void> {
  const p = ctx.getProject(id)
  root.textContent = ''
  if (!p) {
    root.appendChild(h('div', { class: 'empty-hint' },
      h('div', { class: 'big' }, '这颗星体已不在星图上'),
      h('div', { class: 'en-deco' }, 'SIGNAL LOST'),
    ))
    return
  }
  const color = STATUS_META[p.status].color

  const back = h('span', { class: 'back-link' }, '← 返回星野')
  back.onclick = () => ctx.back()

  // ── 全息信息板 ──
  const syncBtn = h('button', { class: 'btn primary' }, '同步光轨') as HTMLButtonElement
  syncBtn.onclick = () => {
    // 脉冲扫描动画
    const ring = h('span', { class: 'pulse-ring' })
    syncBtn.appendChild(ring)
    setTimeout(() => ring.remove(), 1200)
    syncBtn.disabled = true
    void api.syncProject(p.id)
      .then(async (r) => {
        toast(r.added > 0 ? `捕获 ${r.added} 条新光轨` : '没有新的光轨，星轨保持安静')
        await ctx.refresh()
        await renderDetail(root, id, ctx)
      })
      .catch((e) => {
        toast(e instanceof ApiError ? e.message : '同步失败', true)
        syncBtn.disabled = false
      })
  }

  const logBtn = h('button', { class: 'btn' }, '记一笔')
  logBtn.onclick = () => openLogForm(p, async () => { await ctx.refresh(); await renderDetail(root, id, ctx) })

  const editBtn = h('button', { class: 'btn' }, '编辑星体')
  editBtn.onclick = () => openProjectForm(p, async () => { await ctx.refresh(); await renderDetail(root, id, ctx) })

  const delBtn = h('button', { class: 'btn danger' }, '熄灭')
  delBtn.onclick = () => confirmDeleteProject(p, async () => { await ctx.refresh(); ctx.back() })

  const holo = h('div', { class: 'holo' },
    h('div', { class: 'holo-top' },
      h('div', { class: 'holo-main' },
        statusTag(p.status),
        h('div', { class: 'holo-name' }, p.name),
        p.description
          ? h('div', { class: 'holo-desc' }, p.description)
          : h('div', { class: 'holo-desc', style: 'color:var(--ink-faint)' }, '（暂无描述）'),
      ),
      h('div', { class: 'holo-progress' },
        h('div', { class: 'num glow-num' }, String(p.progress), h('small', null, '%')),
        h('div', { class: 'pbar' }, h('i', { style: `width:${p.progress}%` })),
        h('div', { class: 'en-deco' }, 'LUMINOSITY'),
      ),
    ),
    h('div', { class: 'holo-meta' },
      h('span', null, '编号 ', h('b', null, p.id)),
      h('span', null, '诞生 ', h('b', null, fmtFull(p.createdAt))),
      h('span', null, '数据源 ', h('b', null, `${p.repos.length} 个`)),
      h('span', null, '上次捕获 ', h('b', null, p.lastGitSyncAt ? fmtAgo(p.lastGitSyncAt) : '从未')),
    ),
    h('div', { class: 'holo-actions' }, syncBtn, logBtn, editBtn, delBtn),
  )

  // ── 仓库状态卡（异步填充）──
  const repoSection = h('div', null)
  if (p.repos.length > 0) {
    const cardsWrap = h('div', { class: 'repo-cards' },
      h('div', { class: 'rline', style: 'color:var(--ink-faint);padding:14px' }, '正在连线数据源…'),
    )
    repoSection.append(
      h('div', { class: 'view-head', style: 'margin-top:30px' },
        h('h2', { style: 'font-size:15px' }, '数据源状态'),
        h('span', { class: 'en-deco' }, 'UPLINKS'),
      ),
      cardsWrap,
    )
    void api.projectRepos(p.id)
      .then(({ repos }) => {
        cardsWrap.textContent = ''
        if (repos.length === 0) {
          cardsWrap.appendChild(h('div', { class: 'rline', style: 'color:var(--ink-faint);padding:14px' }, '数据源无回应'))
        }
        for (const r of repos) cardsWrap.appendChild(repoCard(r))
      })
      .catch(() => {
        cardsWrap.textContent = ''
        cardsWrap.appendChild(h('div', { class: 'rerr', style: 'padding:14px' }, '数据源状态获取失败'))
      })
  }

  // ── 星座时间线（按月分组，新→旧）──
  const entries = [...p.log].sort((a, b) => b.at.localeCompare(a.at))
  const timeline = h('div', { class: 'timeline' })
  let idx = 0
  let lastMonth = ''
  for (const e of entries) {
    const mk = monthKey(e.at)
    if (mk !== lastMonth) {
      lastMonth = mk
      timeline.appendChild(h('div', { class: 'month-head' }, monthLabel(mk)))
    }
    timeline.appendChild(e.kind === 'git-commit' ? commitNode(e, idx) : manualNode(e, idx))
    idx++
  }

  const tlHead = h('div', { class: 'view-head', style: 'margin-top:34px' },
    h('h2', { style: 'font-size:15px' }, '光轨时间线'),
    h('span', { class: 'en-deco' }, 'CONSTELLATION'),
    h('span', { class: 'glow-num', style: `font-size:12px;color:${color};margin-left:auto` }, `${entries.length} 条`),
  )

  root.append(back, holo, repoSection, tlHead)
  if (entries.length === 0) {
    root.appendChild(h('div', { class: 'empty-hint', style: 'margin-top:40px' },
      h('div', { class: 'big' }, '尚无光轨'),
      h('div', { class: 'en-deco' }, 'AWAITING FIRST LIGHT'),
    ))
  } else {
    root.appendChild(timeline)
  }
}
