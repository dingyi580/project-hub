/**
 * 后端 API 封装：全部 JSON 交互，cookie 会话。
 * 401 统一抛 ApiError(401)，由入口层捕获后退回登录门。
 */

// ═══ 数据模型（与 server/store.ts、server/providers/types.ts 对齐）═══

export type ProjectStatus = 'idea' | 'active' | 'paused' | 'done'
export type ProviderKind = 'gitee' | 'github'

export interface RepoRef {
  provider: ProviderKind
  owner: string
  repo: string
}

export interface CommitInfo {
  hash: string
  short: string
  provider: ProviderKind
  owner: string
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
  url?: string
}

export interface ProgressEntry {
  id: string
  at: string
  kind: 'manual' | 'git-commit'
  text: string
  commit?: CommitInfo
}

export interface Project {
  id: string
  name: string
  description: string
  status: ProjectStatus
  progress: number
  repos: RepoRef[]
  lastGitSyncAt?: string | null
  createdAt: string
  updatedAt: string
  log: ProgressEntry[]
}

export interface RepoSummary {
  provider: ProviderKind
  fullName: string
  ok: boolean
  defaultBranch?: string
  description?: string
  isPrivate?: boolean
  htmlUrl?: string
  pushedAt?: string | null
  lastCommitAt?: string | null
  lastSubject?: string
  error?: string
}

export interface ProvidersInfo {
  gitee: { label: string; configured: boolean }
  github: { label: string; configured: boolean }
}

export interface StateData {
  projects: Project[]
  meta: { lastSyncAt: string | null }
}

export interface SyncOutcome {
  repo?: string
  ok: boolean
  added?: number
  error?: string
}

// ═══ 请求基础 ═══

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function req<T>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, '网络异常，请稍后重试')
  }
  const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } & T
  if (!res.ok || !data?.ok) {
    throw new ApiError(res.status, String(data?.error || `请求失败（${res.status}）`))
  }
  return data
}

// ═══ 会话 ═══

export const api = {
  me: () => req<{ username: string }>('/api/auth/me'),
  login: (username: string, password: string) =>
    req<{ username: string }>('/api/auth/login', { username, password }),
  logout: () => req('/api/auth/logout', {}),
  changePassword: (oldPassword: string, newPassword: string) =>
    req('/api/auth/password', { oldPassword, newPassword }),

  state: () => req<StateData>('/api/state'),
  providers: () => req<{ providers: ProvidersInfo }>('/api/providers'),

  createProject: (input: { name: string; description?: string; status?: ProjectStatus; progress?: number; repos?: string[] }) =>
    req<{ project: Project }>('/api/project', input),
  updateProject: (id: string, patch: Record<string, unknown>) =>
    req<{ project: Project }>('/api/project/update', { id, ...patch }),
  deleteProject: (id: string) => req('/api/project/delete', { id }),
  addLog: (id: string, text: string) => req<{ entry: ProgressEntry }>('/api/project/log', { id, text }),

  projectRepos: (id: string) =>
    req<{ repos: RepoSummary[]; lastGitSyncAt: string | null }>(`/api/project/repos?id=${encodeURIComponent(id)}`),
  syncProject: (id: string, full = false) =>
    req<{ added: number; repos: number; outcomes: SyncOutcome[] }>('/api/project/sync', { id, full }),
  syncAll: (full = false) =>
    req<{ added: number; imported: number; projects: number }>('/api/sync', { full }),
  validateRepo: (ref: string) =>
    req<{ summary: RepoSummary }>(`/api/validate-repo?ref=${encodeURIComponent(ref)}`),
}
