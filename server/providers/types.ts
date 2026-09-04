import type { ProviderKind, RepoRef } from '../store'

/** 列表接口拿到的提交骨架（无文件统计）。 */
export interface RemoteCommitLite {
  hash: string
  at: string
  author: string
  subject: string
  body?: string
  url?: string
}

/** 仓库面板上展示的远端状态。 */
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

/** 账号下可自动导入的仓库（供自动立项用）。 */
export interface OwnedRepo {
  owner: string
  repo: string
  name: string // 展示名
  description?: string
  updatedAt?: string
  isFork: boolean
}

/** 一条开放中的拉取请求。 */
export interface RepoPull {
  provider: ProviderKind
  fullName: string
  number: number
  title: string
  author: string
  branch: string // head 分支
  createdAt: string
  updatedAt: string
  draft: boolean
  url: string
}

export interface GitProvider {
  readonly kind: ProviderKind
  readonly label: string
  /** 是否配置了访问令牌（没令牌也能读公开仓库，但限速严）。 */
  readonly configured: boolean
  /** 列出令牌持有者名下的仓库（分页拉全）；不支持自动导入的源不实现。 */
  listOwnedRepos?(): Promise<OwnedRepo[]>
  /** 开放中的拉取请求（新→旧）；不支持 PR 的源不实现。 */
  listPulls?(ref: RepoRef): Promise<RepoPull[]>
  /** 拉默认分支自 sinceIso 起的提交（新→旧）。 */
  listCommits(ref: RepoRef, sinceIso: string): Promise<RemoteCommitLite[]>
  /** 提交的文件统计；拿不到返回 null（列表照常入库，只是没有 +x/-y）。 */
  getCommitDetail(ref: RepoRef, hash: string): Promise<{ files: number; insertions: number; deletions: number; fileList: string[] } | null>
  /** 仓库概况 + 最后一条提交，失败时 ok:false 带 error。 */
  getRepoSummary(ref: RepoRef): Promise<RepoSummary>
}
