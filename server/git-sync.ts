import type { Config } from './config'
import type { GitProvider } from './providers/types'
import { friendlyError } from './providers/http'
import type { CommitInfo, Project, RepoRef } from './store'
import { repoFullName } from './store'

/**
 * 同步引擎：把绑定仓库的新提交收集成 CommitInfo[]（不改 store，写入由调用方做）。
 *  - 水位线：项目 lastGitSyncAt，往前留 24h 重叠窗口，配合 hash 去重防漏拉
 *  - 镜像去重：Gitee 和 GitHub 是同一仓库的镜像时，同 hash 只记一次，谁先拉到归谁
 *  - 文件统计有预算（syncDetailMax）：只有最新的 N 条会去拿 detail，更老的只有标题
 */

const OVERLAP_MS = 24 * 3600 * 1000

export interface SyncRepoOutcome {
  provider: string
  fullName: string
  scanned: number
  added: number
  ok: boolean
  error?: string
}

export interface CollectResult {
  commits: CommitInfo[]
  outcomes: SyncRepoOutcome[]
}

function commitText(c: CommitInfo): string {
  const stat = c.files > 0 ? ` （${c.files} 文件 +${c.insertions}/-${c.deletions}）` : ''
  return `${c.repoName} · ${c.short} ${c.subject}${stat}`
}

export { commitText }

export function createSyncer(cfg: Config, providers: Partial<Record<string, GitProvider>>) {
  let running = false

  function sinceFor(p: Project, full: boolean): string {
    const lookbackMs = cfg.gitLookbackDays * 86400000
    if (full || !p.lastGitSyncAt) return new Date(Date.now() - lookbackMs).toISOString()
    const waterline = Date.parse(p.lastGitSyncAt)
    if (!Number.isFinite(waterline)) return new Date(Date.now() - lookbackMs).toISOString()
    return new Date(Math.max(waterline - OVERLAP_MS, Date.now() - lookbackMs)).toISOString()
  }

  async function collect(p: Project, known: Set<string>, opts: { full?: boolean } = {}): Promise<CollectResult> {
    const since = sinceFor(p, Boolean(opts.full))
    const outcomes: SyncRepoOutcome[] = []
    const gathered: CommitInfo[] = []
    const seen = new Set<string>(known)

    // 第一轮：只拿列表（轻），顺便统计每仓库新提交数
    const staged: Array<{ ref: RepoRef; provider: GitProvider; lites: Awaited<ReturnType<GitProvider['listCommits']>> }> = []
    for (const ref of p.repos) {
      const provider = providers[ref.provider]
      if (!provider) {
        outcomes.push({ provider: ref.provider, fullName: repoFullName(ref), scanned: 0, added: 0, ok: false, error: '该来源未启用（缺少令牌或配置）' })
        continue
      }
      let lites
      try {
        lites = await provider.listCommits(ref, since)
      } catch (e) {
        outcomes.push({ provider: provider.label, fullName: repoFullName(ref), scanned: 0, added: 0, ok: false, error: friendlyError(e, provider.label) })
        continue
      }
      let added = 0
      for (const lite of lites) {
        if (seen.has(lite.hash)) continue
        seen.add(lite.hash)
        added += 1
        gathered.push({
          hash: lite.hash,
          short: lite.hash.slice(0, 8),
          provider: ref.provider,
          owner: ref.owner,
          repo: ref.repo,
          repoName: repoFullName(ref),
          author: lite.author,
          at: lite.at,
          subject: lite.subject,
          body: lite.body,
          files: 0,
          insertions: 0,
          deletions: 0,
          url: lite.url,
        })
      }
      outcomes.push({ provider: provider.label, fullName: repoFullName(ref), scanned: lites.length, added, ok: true })
      if (added > 0) staged.push({ ref, provider, lites })
    }

    // 第二轮：给最新的 N 条补文件统计（预算制，防 API 打爆）
    let budget = cfg.syncDetailMax
    gathered.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) // 新的先吃预算
    for (const c of gathered) {
      if (budget <= 0) break
      const provider = providers[c.provider]
      if (!provider) continue
      const ref: RepoRef = { provider: c.provider, owner: c.owner, repo: c.repo }
      const detail = await provider.getCommitDetail(ref, c.hash)
      if (detail) {
        c.files = detail.files
        c.insertions = detail.insertions
        c.deletions = detail.deletions
        c.fileList = detail.fileList.length ? detail.fileList : undefined
      }
      budget -= 1
    }

    // 老的先入时间线
    gathered.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    return { commits: gathered, outcomes }
  }

  return { collect, isRunning: () => running, setRunning: (v: boolean) => { running = v } }
}
