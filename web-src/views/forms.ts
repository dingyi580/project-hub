/**
 * 全息表单弹层：新建/编辑项目（仓库输入实时校验）、修改密码、记一笔手记。
 */
import { api, ApiError, type Project, type ProjectStatus } from '../api'
import { h, openModal, confirmModal, serializeRepo, toast } from '../ui'

// ═══ 仓库输入行（失焦或停顿后实时校验）═══

interface RepoRow {
  wrap: HTMLElement
  value: () => string
}

function repoRow(initial: string, onRemove?: () => void): RepoRow {
  const input = h('input', {
    class: 'text-input',
    placeholder: '仓库 URL 或 gitee:owner/repo',
    value: initial,
  }) as HTMLInputElement
  const check = h('span', { class: 'repo-check' }, '')
  const msg = h('div', { class: 'repo-msg' }, '')
  const remove = h('button', { class: 'repo-remove', title: '移除' }, '×') as HTMLButtonElement
  const row = h('div', { class: 'repo-row' }, input, check, remove)
  const wrap = h('div', null, row, msg)

  let timer: ReturnType<typeof setTimeout> | null = null
  let seq = 0

  const validate = async (): Promise<void> => {
    const ref = input.value.trim()
    const my = ++seq
    if (!ref) {
      check.className = 'repo-check'
      check.textContent = ''
      msg.className = 'repo-msg'
      msg.textContent = ''
      return
    }
    check.className = 'repo-check wait'
    check.textContent = '◌'
    msg.className = 'repo-msg'
    msg.textContent = '正在校验…'
    try {
      const { summary } = await api.validateRepo(ref)
      if (my !== seq) return // 输入又变了，丢弃过期结果
      if (summary.ok) {
        check.className = 'repo-check ok'
        check.textContent = '✓'
        msg.className = 'repo-msg ok'
        msg.textContent = summary.fullName + (summary.defaultBranch ? ` · ${summary.defaultBranch}` : '')
      } else {
        check.className = 'repo-check bad'
        check.textContent = '✗'
        msg.className = 'repo-msg bad'
        msg.textContent = summary.error || '仓库不可达'
      }
    } catch (e) {
      if (my !== seq) return
      check.className = 'repo-check bad'
      check.textContent = '✗'
      msg.className = 'repo-msg bad'
      msg.textContent = e instanceof ApiError ? e.message : '校验失败'
    }
  }

  input.addEventListener('blur', () => void validate())
  input.addEventListener('input', () => {
    check.className = 'repo-check wait'
    check.textContent = '◌'
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void validate(), 700)
  })
  remove.onclick = () => { wrap.remove(); onRemove?.() }
  if (initial) void validate()

  return { wrap, value: () => input.value.trim() }
}

// ═══ 新建 / 编辑项目 ═══

/** project 为空 = 新建；否则为编辑。onDone 成功后回调（通常用于刷新视图）。 */
export function openProjectForm(project: Project | null, onDone: () => void): void {
  openModal((close) => {
    const isEdit = project !== null
    const nameInput = h('input', { class: 'text-input', value: project?.name ?? '', placeholder: '给这颗星体起个名字' }) as HTMLInputElement
    const descInput = h('textarea', { class: 'text-area', placeholder: '一句话描述它的轨道（可留空）' }, project?.description ?? '') as HTMLTextAreaElement

    // 状态选择
    const statusLabels: Record<ProjectStatus, string> = {
      idea: '构想 · CONCEPT', active: '培育中 · ACTIVE', paused: '停泊 · PAUSED', done: '已成星 · DONE',
    }
    const statusSel = h('select', { class: 'select-input' },
      ...(['idea', 'active', 'paused', 'done'] as ProjectStatus[]).map((s) =>
        h('option', { value: s, selected: (project?.status ?? 'idea') === s }, statusLabels[s]),
      ),
    ) as HTMLSelectElement

    // 进度滑杆
    const rangeVal = h('span', { class: 'range-val glow-num' }, String(project?.progress ?? 0))
    const range = h('input', { type: 'range', min: '0', max: '100', value: String(project?.progress ?? 0) }) as HTMLInputElement
    range.oninput = () => { rangeVal.textContent = range.value }

    // 仓库行
    const repoList = h('div', null)
    const rows = new Set<RepoRow>()
    const addRow = (initial = ''): void => {
      let r: RepoRow
      r = repoRow(initial, () => rows.delete(r))
      rows.add(r)
      repoList.appendChild(r.wrap)
    }
    for (const ref of project?.repos ?? []) addRow(serializeRepo(ref))
    const addLink = h('span', { class: 'add-repo-link' }, '＋ 绑定一颗数据源')
    addLink.onclick = () => addRow()

    const err = h('div', { class: 'modal-err' })
    const okBtn = h('button', { class: 'btn primary' }, isEdit ? '保存变更' : '点燃星体') as HTMLButtonElement

    const submit = async (): Promise<void> => {
      const name = nameInput.value.trim()
      if (!name) {
        err.textContent = '项目名称不能为空'
        return
      }
      const repos = [...rows].map((r) => r.value()).filter(Boolean)
      okBtn.disabled = true
      okBtn.textContent = '跃迁中…'
      err.textContent = ''
      try {
        if (isEdit) {
          await api.updateProject(project.id, {
            name,
            description: descInput.value,
            status: statusSel.value,
            progress: Number(range.value),
            repos,
          })
          toast('星体参数已更新')
        } else {
          await api.createProject({
            name,
            description: descInput.value,
            status: statusSel.value as ProjectStatus,
            progress: Number(range.value),
            repos,
          })
          toast('新的光点已点亮')
        }
        close()
        onDone()
      } catch (e) {
        err.textContent = e instanceof ApiError ? e.message : '保存失败'
        okBtn.disabled = false
        okBtn.textContent = isEdit ? '保存变更' : '点燃星体'
      }
    }
    okBtn.onclick = () => void submit()
    nameInput.onkeydown = (e) => { if (e.key === 'Enter') void submit() }

    const cancel = h('button', { class: 'btn' }, '取消')
    cancel.onclick = () => close()

    return h('div', null,
      h('h3', null, isEdit ? '校准星体参数' : '点亮新的星体'),
      h('div', { class: 'm-sub en-deco' }, isEdit ? 'RECALIBRATE' : 'IGNITION SEQUENCE'),
      h('label', { class: 'field-label' }, '名称'),
      nameInput,
      h('label', { class: 'field-label' }, '描述'),
      descInput,
      h('label', { class: 'field-label' }, '状态'),
      statusSel,
      h('label', { class: 'field-label' }, '亮度 · 进度'),
      h('div', { class: 'range-row' }, range, rangeVal),
      h('label', { class: 'field-label' }, '绑定仓库（提交将成为它的光轨）'),
      repoList,
      addLink,
      err,
      h('div', { class: 'modal-actions' }, cancel, okBtn),
    )
  })
}

// ═══ 删除项目（二次确认）═══

export function confirmDeleteProject(project: Project, onDone: () => void): void {
  confirmModal(
    '熄灭这颗星体',
    `「${project.name}」与其全部 ${project.log.length} 条光轨将被永久移除，此操作不可撤销。`,
    '确认熄灭',
    () => {
      void api.deleteProject(project.id)
        .then(() => { toast('星体已熄灭'); onDone() })
        .catch((e) => toast(e instanceof ApiError ? e.message : '删除失败', true))
    },
  )
}

// ═══ 记一笔手记 ═══

export function openLogForm(project: Project, onDone: () => void): void {
  openModal((close) => {
    const text = h('textarea', { class: 'text-area', placeholder: '记录一次手工观测：里程碑、决策、心情……' }) as HTMLTextAreaElement
    const err = h('div', { class: 'modal-err' })
    const okBtn = h('button', { class: 'btn primary' }, '刻入光轨') as HTMLButtonElement
    const submit = async (): Promise<void> => {
      const v = text.value.trim()
      if (!v) {
        err.textContent = '内容不能为空'
        return
      }
      okBtn.disabled = true
      try {
        await api.addLog(project.id, v)
        toast('手记已刻入')
        close()
        onDone()
      } catch (e) {
        err.textContent = e instanceof ApiError ? e.message : '记录失败'
        okBtn.disabled = false
      }
    }
    okBtn.onclick = () => void submit()
    const cancel = h('button', { class: 'btn' }, '取消')
    cancel.onclick = () => close()
    setTimeout(() => text.focus(), 60)
    return h('div', null,
      h('h3', null, '记一笔手记'),
      h('div', { class: 'm-sub en-deco' }, 'MANUAL OBSERVATION'),
      text,
      err,
      h('div', { class: 'modal-actions' }, cancel, okBtn),
    )
  })
}

// ═══ 修改密码 ═══

export function openPasswordForm(): void {
  openModal((close) => {
    const oldP = h('input', { class: 'text-input', type: 'password', placeholder: '当前口令', autocomplete: 'current-password' }) as HTMLInputElement
    const newP = h('input', { class: 'text-input', type: 'password', placeholder: '新口令（至少 6 位）', autocomplete: 'new-password' }) as HTMLInputElement
    const newP2 = h('input', { class: 'text-input', type: 'password', placeholder: '再确认一次新口令', autocomplete: 'new-password' }) as HTMLInputElement
    const err = h('div', { class: 'modal-err' })
    const okBtn = h('button', { class: 'btn primary' }, '更换口令') as HTMLButtonElement
    const submit = async (): Promise<void> => {
      if (!oldP.value || newP.value.length < 6) {
        err.textContent = '请填写当前口令，新口令至少 6 位'
        return
      }
      if (newP.value !== newP2.value) {
        err.textContent = '两次新口令不一致'
        return
      }
      okBtn.disabled = true
      try {
        await api.changePassword(oldP.value, newP.value)
        toast('口令已更换')
        close()
      } catch (e) {
        err.textContent = e instanceof ApiError ? e.message : '更换失败'
        okBtn.disabled = false
      }
    }
    okBtn.onclick = () => void submit()
    newP2.onkeydown = (e) => { if (e.key === 'Enter') void submit() }
    const cancel = h('button', { class: 'btn' }, '取消')
    cancel.onclick = () => close()
    return h('div', null,
      h('h3', null, '更换入舱口令'),
      h('div', { class: 'm-sub en-deco' }, 'ACCESS CODE'),
      h('label', { class: 'field-label' }, '当前口令'), oldP,
      h('label', { class: 'field-label' }, '新口令'), newP, newP2,
      err,
      h('div', { class: 'modal-actions' }, cancel, okBtn),
    )
  })
}
