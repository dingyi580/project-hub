import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// ═══ 数据模型 ═══

export type ProjectStatus = 'idea' | 'active' | 'paused' | 'done'
export type ProviderKind = 'gitee' | 'github'

/** 一个远端仓库的标识。闭源项目只绑 Gitee；开源项目 Gitee+GitHub 双绑（镜像提交按 hash 去重合并）。 */
export interface RepoRef {
  provider: ProviderKind
  owner: string
  repo: string
}

/** 一条远端提交的快照——项目进展的主记录形态。 */
export interface CommitInfo {
  hash: string // 完整 sha
  short: string
  provider: ProviderKind // 这条是从哪个源拉到的（镜像仓库同 hash 只记一次）
  owner: string
  repo: string
  repoName: string // owner/repo
  branch?: string
  author: string
  at: string // 作者时间 ISO
  subject: string
  body?: string
  files: number
  insertions: number
  deletions: number
  fileList?: string[] // 最多 12 条，供详情展开
  url?: string // 源站提交页
}

export interface ProgressEntry {
  id: string
  at: string // ISO；git 条目用提交时间，时间线才按事情发生的顺序排
  kind: 'manual' | 'git-commit'
  text: string
  commit?: CommitInfo // kind === 'git-commit' 时有
}

export interface Project {
  id: string // PH-<序号>
  name: string
  description: string
  status: ProjectStatus
  progress: number // 0-100
  repos: RepoRef[]
  /** 上次同步的截止时间；下次从这里（往前留 24h 重叠）继续拉。 */
  lastGitSyncAt?: string | null
  createdAt: string
  updatedAt: string
  log: ProgressEntry[]
}

export interface Store {
  seq: number
  projects: Project[]
  meta: {
    lastSyncAt: string | null
    /** 用户主动解绑过的仓库（serializeRepo 格式）——自动立项不再碰它们。 */
    importSkip?: string[]
  }
}

export const STATUSES: ProjectStatus[] = ['idea', 'active', 'paused', 'done']

// ═══ 仓库标识解析 ═══

export function repoFullName(r: RepoRef): string {
  return `${r.owner}/${r.repo}`
}

export function serializeRepo(r: RepoRef): string {
  return `${r.provider}:${r.owner}/${r.repo}`
}

/** 解析用户输入：完整 URL（可带 .git）或 gitee:owner/repo / github:owner/repo 缩写。 */
export function parseRepoRef(input: string): RepoRef | null {
  const v = (input || '').trim()
  if (!v) return null
  let m = v.match(/^https?:\/\/(?:www\.)?gitee\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i)
  if (m) return { provider: 'gitee', owner: m[1], repo: m[2] }
  m = v.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i)
  if (m) return { provider: 'github', owner: m[1], repo: m[2] }
  m = v.match(/^(gitee|github)[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/i)
  if (m) return { provider: m[1].toLowerCase() as ProviderKind, owner: m[2], repo: m[3] }
  return null
}

/** 把「仓库输入数组」规范成 RepoRef[]；遇到解析失败的原样报错。 */
export function parseRepoList(inputs: unknown): { refs: RepoRef[]; error?: string } {
  if (!Array.isArray(inputs)) return { refs: [], error: 'repos 必须是数组' }
  const refs: RepoRef[] = []
  for (const raw of inputs) {
    const ref = parseRepoRef(String(raw))
    if (!ref) return { refs: [], error: `无法识别的仓库标识: ${String(raw)}` }
    if (!refs.some((r) => r.provider === ref.provider && r.owner === ref.owner && r.repo === ref.repo)) refs.push(ref)
  }
  return { refs }
}

// ═══ 存储（原子写：tmp + rename）═══

function emptyStore(): Store {
  return { seq: 0, projects: [], meta: { lastSyncAt: null } }
}

function loadStore(file: string): Store {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    return { ...emptyStore(), ...raw, meta: { lastSyncAt: null, ...raw?.meta } }
  } catch {
    return emptyStore()
  }
}

export class ProjectStore {
  private file: string
  private data: Store

  constructor(file: string) {
    this.file = file
    this.data = loadStore(file)
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = this.file + '.tmp'
    writeFileSync(tmp, JSON.stringify(this.data, null, 2))
    renameSync(tmp, this.file)
  }

  all(): Project[] {
    return this.data.projects
  }

  meta(): Store['meta'] {
    return this.data.meta
  }

  touchMeta(patch: Partial<Store['meta']>): void {
    this.data.meta = { ...this.data.meta, ...patch }
    this.save()
  }

  find(id: string): Project {
    const p = this.data.projects.find((x) => x.id === id)
    if (!p) throw new Error('项目不存在: ' + id)
    return p
  }

  create(input: Record<string, any>): Project {
    const name = String(input.name ?? '').trim()
    if (!name) throw new Error('项目名称不能为空')
    let repos: RepoRef[] = []
    if (input.repos !== undefined) {
      const parsed = parseRepoList(input.repos)
      if (parsed.error) throw new Error(parsed.error)
      repos = parsed.refs
    }
    this.data.seq += 1
    const now = new Date().toISOString()
    const p: Project = {
      id: 'PH-' + this.data.seq,
      name,
      description: String(input.description ?? '').trim(),
      status: STATUSES.includes(input.status as ProjectStatus) ? (input.status as ProjectStatus) : 'idea',
      progress: Math.max(0, Math.min(100, Number(input.progress ?? 0) || 0)),
      repos,
      lastGitSyncAt: null,
      createdAt: now,
      updatedAt: now,
      log: [],
    }
    this.data.projects.push(p)
    this.save()
    return p
  }

  update(id: string, patch: Record<string, unknown>): Project {
    const p = this.find(id)
    if (patch.name !== undefined) {
      const v = String(patch.name).trim()
      if (v) p.name = v
    }
    if (patch.description !== undefined) p.description = String(patch.description)
    if (patch.status !== undefined && STATUSES.includes(patch.status as ProjectStatus)) p.status = patch.status as ProjectStatus
    if (patch.progress !== undefined) p.progress = Math.max(0, Math.min(100, Number(patch.progress) || 0))
    if (patch.repos !== undefined) {
      const parsed = parseRepoList(patch.repos)
      if (parsed.error) throw new Error(parsed.error)
      // 被解绑的仓库记进 importSkip：自动立项尊重用户的删除意愿，不复活
      const oldKeys = p.repos.map(serializeRepo)
      const newKeys = parsed.refs.map(serializeRepo)
      const removed = oldKeys.filter((k) => !newKeys.includes(k))
      if (removed.length > 0) {
        this.data.meta.importSkip = [...new Set([...(this.data.meta.importSkip ?? []), ...removed])]
      }
      p.repos = parsed.refs
      // 仓库列表变了，增量水位线继续用（重叠窗口 + hash 去重兜底）
    }
    if (patch.lastGitSyncAt !== undefined) p.lastGitSyncAt = patch.lastGitSyncAt as string | null
    p.updatedAt = new Date().toISOString()
    this.save()
    return p
  }

  delete(id: string): void {
    const p = this.find(id)
    const removedKeys = p.repos.map(serializeRepo)
    const n = this.data.projects.length
    this.data.projects = this.data.projects.filter((x) => x.id !== id)
    if (this.data.projects.length === n) throw new Error('项目不存在: ' + id)
    // 销毁卷宗 = 不想再管这些仓库；自动立项不得把它捞回来
    if (removedKeys.length > 0) {
      this.data.meta.importSkip = [...new Set([...(this.data.meta.importSkip ?? []), ...removedKeys])]
    }
    this.save()
  }

  addLog(id: string, text: string, kind: ProgressEntry['kind'] = 'manual', commit?: CommitInfo): ProgressEntry {
    const p = this.find(id)
    const entry: ProgressEntry = {
      id: 'E' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      at: commit?.at ?? new Date().toISOString(),
      kind,
      text: String(text ?? '').trim(),
      commit,
    }
    if (!entry.text) throw new Error('动态内容不能为空')
    p.log.push(entry)
    p.updatedAt = new Date().toISOString()
    this.save()
    return entry
  }

  /** 该项目已记录的提交 hash 集合——增量同步的去重依据。 */
  knownHashes(id: string): Set<string> {
    return new Set(this.find(id).log.map((e) => e.commit?.hash).filter(Boolean) as string[])
  }
}

export function openStore(dataDir: string): ProjectStore {
  mkdirSync(dataDir, { recursive: true })
  return new ProjectStore(join(dataDir, 'projects.json'))
}

export function storeExists(file: string): boolean {
  return existsSync(file)
}
