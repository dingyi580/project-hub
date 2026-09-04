import { join } from 'node:path'

/** 环境变量 → 运行配置。全部有默认值，零配置也能起（只是没有远端可同步）。 */
export interface Config {
  port: number
  dataDir: string
  webDir: string
  /** 多 UI 目录：每格一个子目录（index.html + main.js），挂在 /ui/<id>/。 */
  webVariantsDir: string
  authUser: string
  /** 仅在首次生成凭据时使用；不设则随机生成并打印到日志。 */
  authPassword: string | null
  sessionTtlHours: number
  cookieSecure: boolean
  /** 信任反代头（nginx 后面跑时置 true，登录限速才按真实来源 IP）。 */
  trustProxy: boolean
  syncIntervalMin: number
  gitLookbackDays: number
  /** 每个项目每轮同步最多抓多少条提交的文件统计（防 API 打爆）。 */
  syncDetailMax: number
  giteeToken: string
  giteeApi: string
  /** 同步时自动把 Gitee 账号下未绑定的非 fork 仓库立项导入。 */
  autoImportGitee: boolean
  /** 同上，GitHub 侧。 */
  autoImportGithub: boolean
  githubToken: string
  githubApi: string
  /** 用量上报机器令牌，格式「机器名:令牌」逗号分隔；空 = 上报通道关闭。 */
  usageIngestTokens: string
}

function int(v: string | undefined, dflt: number, min: number, max: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : dflt
}

export function loadConfig(env = process.env): Config {
  return {
    port: int(env.PORT, 8787, 1, 65535),
    dataDir: env.DATA_DIR || join(process.cwd(), 'data'),
    webDir: env.WEB_DIR || join(process.cwd(), 'web'),
    webVariantsDir: env.WEB_VARIANTS_DIR || join(process.cwd(), 'web-variants'),
    authUser: (env.AUTH_USER || 'admin').trim(),
    authPassword: env.AUTH_PASSWORD || null,
    sessionTtlHours: int(env.SESSION_TTL_HOURS, 168, 1, 24 * 365),
    cookieSecure: env.COOKIE_SECURE === 'true',
    trustProxy: env.TRUST_PROXY === 'true',
    syncIntervalMin: int(env.SYNC_INTERVAL_MIN, 15, 5, 24 * 60),
    gitLookbackDays: int(env.GIT_LOOKBACK_DAYS, 30, 1, 3650),
    syncDetailMax: int(env.SYNC_DETAIL_MAX, 60, 0, 500),
    giteeToken: (env.GITEE_TOKEN || '').trim(),
    giteeApi: (env.GITEE_API || 'https://gitee.com/api/v5').replace(/\/+$/, ''),
    autoImportGitee: env.AUTO_IMPORT_GITEE === 'true',
    autoImportGithub: env.AUTO_IMPORT_GITHUB === 'true',
    githubToken: (env.GITHUB_TOKEN || '').trim(),
    githubApi: (env.GITHUB_API || 'https://api.github.com').replace(/\/+$/, ''),
    usageIngestTokens: (env.USAGE_INGEST_TOKENS || '').trim(),
  }
}
