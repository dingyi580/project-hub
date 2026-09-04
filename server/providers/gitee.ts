import type { RepoRef } from '../store'
import { repoFullName } from '../store'
import { fetchJson, friendlyError, splitMessage } from './http'
import type { GitProvider, OwnedRepo, RemoteCommitLite, RepoPull, RepoSummary } from './types'

const PAGE_CAP = 10 // 最多 10 页 × 100 条，防极端仓库把同步拖死

export function createGiteeProvider(token: string, apiBase: string): GitProvider {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`

  return {
    kind: 'gitee',
    label: 'Gitee',
    configured: Boolean(token),

    // 注意：visibility 与 type 互斥，只能传 visibility
    async listOwnedRepos(): Promise<OwnedRepo[]> {
      const out: OwnedRepo[] = []
      for (let page = 1; page <= PAGE_CAP; page++) {
        const batch = await fetchJson(
          `${apiBase}/user/repos?visibility=all&sort=updated&direction=desc&page=${page}&per_page=100`, headers)
        if (!Array.isArray(batch) || batch.length === 0) break
        for (const r of batch) {
          const owner = String(r?.namespace?.path || r?.owner?.login || '')
          const repo = String(r?.path || '')
          if (!owner || !repo) continue
          out.push({
            owner,
            repo,
            name: String(r?.name || repo),
            description: r?.description ? String(r.description).slice(0, 300) : undefined,
            updatedAt: r?.updated_at ? String(r.updated_at) : undefined,
            isFork: Boolean(r?.fork),
          })
        }
        if (batch.length < 100) break
      }
      return out
    },

    async listPulls(ref: RepoRef): Promise<RepoPull[]> {
      const list = await fetchJson(
        `${apiBase}/repos/${ref.owner}/${ref.repo}/pulls?state=open&sort=updated&direction=desc&per_page=20`, headers)
      if (!Array.isArray(list)) return []
      return list.map((p: any) => ({
        provider: 'gitee' as const,
        fullName: repoFullName(ref),
        number: Number(p?.number) || 0,
        title: String(p?.title ?? ''),
        author: String(p?.user?.login ?? ''),
        branch: String(p?.head?.ref ?? ''),
        createdAt: String(p?.created_at ?? ''),
        updatedAt: String(p?.updated_at ?? ''),
        draft: Boolean(p?.draft),
        url: String(p?.html_url ?? `https://gitee.com/${ref.owner}/${ref.repo}/pulls/${p?.number ?? ''}`),
      }))
    },

    async listCommits(ref: RepoRef, sinceIso: string): Promise<RemoteCommitLite[]> {
      const out: RemoteCommitLite[] = []
      for (let page = 1; page <= PAGE_CAP; page++) {
        const url = `${apiBase}/repos/${ref.owner}/${ref.repo}/commits` +
          `?since=${encodeURIComponent(sinceIso)}&page=${page}&per_page=100&direction=desc`
        const batch = await fetchJson(url, headers)
        if (!Array.isArray(batch) || batch.length === 0) break
        for (const c of batch) {
          const msg = String(c?.commit?.message ?? '')
          const { subject, body } = splitMessage(msg)
          const dateRaw = c?.commit?.author?.date || c?.commit?.committer?.date
          const t = Date.parse(String(dateRaw ?? ''))
          out.push({
            hash: String(c?.sha ?? ''),
            at: Number.isFinite(t) ? new Date(t).toISOString() : new Date().toISOString(),
            author: String(c?.commit?.author?.name ?? ''),
            subject,
            body,
            url: c?.html_url ? String(c.html_url) : undefined,
          })
        }
        if (batch.length < 100) break
      }
      return out.filter((c) => c.hash)
    },

    async getCommitDetail(ref: RepoRef, hash: string) {
      try {
        const d = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/commits/${hash}`, headers)
        const files: any[] = Array.isArray(d?.files) ? d.files : []
        let insertions = 0
        let deletions = 0
        const fileList: string[] = []
        for (const f of files) {
          insertions += Number(f?.additions) || 0
          deletions += Number(f?.deletions) || 0
          if (fileList.length < 12 && f?.filename) fileList.push(String(f.filename))
        }
        return { files: files.length, insertions, deletions, fileList }
      } catch {
        return null
      }
    },

    async getRepoSummary(ref: RepoRef): Promise<RepoSummary> {
      const base: RepoSummary = { provider: 'gitee', fullName: repoFullName(ref), ok: false }
      try {
        const r = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}`, headers)
        const summary: RepoSummary = {
          ...base,
          ok: true,
          defaultBranch: r?.default_branch || undefined,
          description: r?.description ? String(r.description).slice(0, 300) : undefined,
          isPrivate: Boolean(r?.private),
          htmlUrl: r?.html_url ? String(r.html_url).replace(/\.git$/, '') : `https://gitee.com/${ref.owner}/${ref.repo}`,
          pushedAt: r?.pushed_at || r?.updated_at || null,
        }
        try {
          const last = await fetchJson(
            `${apiBase}/repos/${ref.owner}/${ref.repo}/commits?page=1&per_page=1&direction=desc`, headers)
          if (Array.isArray(last) && last[0]) {
            const { subject } = splitMessage(String(last[0]?.commit?.message ?? ''))
            const t = Date.parse(String(last[0]?.commit?.author?.date ?? ''))
            summary.lastCommitAt = Number.isFinite(t) ? new Date(t).toISOString() : null
            summary.lastSubject = subject
          }
        } catch { /* 最后一条提交拿不到不影响展示 */ }
        return summary
      } catch (e) {
        return { ...base, error: friendlyError(e, 'Gitee') }
      }
    },
  }
}
