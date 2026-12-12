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
  /**
   * 记录从哪来：'git' = 服务端从远端拉的；'device' = 某台机器推上来的本地项目。
   * 只是出身描述——内容合并一律按 commit hash 去重，不靠归属判谁说了算。
   */
  origin: 'git' | 'device'
  /** origin==='device' 时的归属设备码；git 项目为空。 */
  machine: string
  /** 这个项目在哪些设备上出现过。同一个远端仓库多机克隆时会有多台。 */
  machines: string[]
  /**
   * 无远端项目的身份：与 machine 一起唯一确定一个项目。用客户端自己的项目 id
   * 而不是路径——同一个工作区下可以有好几个项目，按路径会把它们并成一个。
   */
  localId?: string
  /** 项目在该机上的落脚路径，仅供展示。客户端可传哈希，服务端不解析。 */
  localPath?: string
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

/** 仓库页面下的常见子路径：粘贴浏览器地址时一律截到仓库根。 */
const REPO_SUBPATH = /\/(?:tree|blob|commit|commits|pull|pulls|issues|releases|actions|wiki|settings|branches|tags)(\/|$)/i

/**
 * 解析用户输入：完整 URL（可带 .git、子路径、query、hash）或
 * gitee:owner/repo / github:owner/repo 缩写。
 * 浏览器地址栏里复制出来的常见形态——/tree/<分支>、?tab=…、#readme——都指回仓库根。
 */
export function parseRepoRef(input: string): RepoRef | null {
  const v = (input || '').trim()
  if (!v) return null
  const url = v.match(/^https?:\/\/(?:www\.)?(gitee|github)\.com\/(.+)$/i)
  if (url) {
    // 手工剥掉 query/hash 再按子路径截断：不依赖完整 URL 解析，输入本来就是不严格的用户粘贴
    let path = url[2].split(/[?#]/, 1)[0]
    const sub = path.match(REPO_SUBPATH)
    if (sub) path = path.slice(0, sub.index)
    const pair = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/
    // 截断后不再是 owner/repo 时回退原样匹配：仓库恰好叫 wiki/pulls 之类也能进
    const m = path.match(pair) ?? url[2].split(/[?#]/, 1)[0].replace(/\/+$/, '').match(pair)
    if (m) return { provider: url[1].toLowerCase() as ProviderKind, owner: m[1], repo: m[2] }
    return null
  }
  const m = v.match(/^(gitee|github)[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/i)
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

/**
 * 读项目库。文件不存在 → 空库；文件存在但解析失败 → 抛错拒绝启动。
 * 不能退回空库：下一次任何写入都会用空库把原文件整个覆盖掉。
 */
function loadStore(file: string): Store {
  if (!existsSync(file)) return emptyStore()
  let raw: any
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    throw new Error(corruptFileMessage(file, e))
  }
  return { ...emptyStore(), ...raw, meta: { lastSyncAt: null, ...raw?.meta } }
}

export function corruptFileMessage(file: string, cause: unknown): string {
  const why = cause instanceof Error ? cause.message : String(cause)
  return `数据文件无法解析: ${file}（${why}）。为避免覆盖已有数据，服务拒绝启动。` +
    `请修复该文件或从备份恢复；确认要从空白开始，就先把它移走再启动。`
}

export class ProjectStore {
  private file: string
  private data: Store

  constructor(file: string) {
    this.file = file
    this.data = loadStore(file)
    this.migrate()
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

  /** 老记录补齐设备字段：并库之前的项目一律算作远端来源。 */
  private migrate(): void {
    let dirty = false
    for (const p of this.data.projects) {
      if (p.origin === undefined) { p.origin = 'git'; dirty = true }
      if (p.machine === undefined) { p.machine = ''; dirty = true }
      if (!Array.isArray(p.machines)) { p.machines = []; dirty = true }
    }
    if (dirty) this.save()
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
      origin: input.origin === 'device' ? 'device' : 'git',
      machine: String(input.machine ?? '').trim(),
      machines: String(input.machine ?? '').trim() ? [String(input.machine).trim()] : [],
      localId: input.localId ? String(input.localId) : undefined,
      localPath: input.localPath ? String(input.localPath) : undefined,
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
  /**
   * 接收某台设备推上来的项目。身份两条路：
   *  - 有远端 → 按 RepoRef 匹配，同一个仓库多机克隆自动并成一个项目
   *  - 无远端 → 按 (设备码, localPath) 匹配，天生设备私有，不与别的机器合并
   * 日志按 commit hash / 条目 id 去重，所以服务端 git 同步和设备推送谁先谁后都不会重复。
   */
  upsertFromDevice(machine: string, items: any[]): { created: number; updated: number; logAdded: number } {
    const out = { created: 0, updated: 0, logAdded: 0 }
    if (!machine || !Array.isArray(items)) return out
    for (const item of items) {
      const name = String(item?.name ?? '').trim()
      if (!name) continue
      const parsed = parseRepoList(item.repos ?? [])
      const repos = parsed.error ? [] : parsed.refs
      const localPath = item.localPath ? String(item.localPath) : ''
      const localId = String(item?.localId ?? '').trim()
      const keys = repos.map(serializeRepo)

      let p = keys.length
        ? this.data.projects.find((x) => x.repos.some((r) => keys.includes(serializeRepo(r))))
        : this.data.projects.find((x) => x.origin === 'device' && x.machine === machine && x.localId === localId)

      if (!p) {
        if (!keys.length && !localId) continue // 无远端又无 localId = 没有身份，拒收
        p = this.create({
          name,
          description: item.description ?? '',
          status: item.status,
          progress: item.progress,
          repos: keys,
          origin: keys.length ? 'git' : 'device',
          machine: keys.length ? '' : machine,
          localId: keys.length ? undefined : localId,
          localPath: localPath || undefined,
        })
        out.created += 1
      } else {
        out.updated += 1
      }

      if (!p.machines.includes(machine)) p.machines.push(machine)
      // 描述只补空，不覆盖面板上手工写的
      if (!p.description && item.description) p.description = String(item.description)
      // 本机自己的项目，状态/进度以设备为准；共享的 git 项目不让单台机器改
      if (p.origin === 'device' && p.machine === machine) {
        if (STATUSES.includes(item.status as ProjectStatus)) p.status = item.status as ProjectStatus
        if (item.progress !== undefined) p.progress = Math.max(0, Math.min(100, Number(item.progress) || 0))
      }

      const hashes = this.knownHashes(p.id)
      const ids = new Set(p.log.map((l) => l.id))
      for (const raw of Array.isArray(item.log) ? item.log : []) {
        const commit = raw?.commit
        if (commit?.hash) {
          if (hashes.has(String(commit.hash))) continue
          hashes.add(String(commit.hash))
        } else if (raw?.id && ids.has(String(raw.id))) {
          continue
        }
        const entry: ProgressEntry = {
          id: String(raw?.id ?? `D-${machine}-${p.log.length}-${Date.now()}`),
          at: String(raw?.at ?? new Date().toISOString()),
          kind: raw?.kind === 'git-commit' ? 'git-commit' : 'manual',
          text: String(raw?.text ?? ''),
        }
        if (commit?.hash) entry.commit = commit
        ids.add(entry.id)
        p.log.push(entry)
        out.logAdded += 1
      }
      p.log.sort((a, b) => String(b.at).localeCompare(String(a.at)))
      p.updatedAt = new Date().toISOString()
    }
    this.save()
    return out
  }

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
