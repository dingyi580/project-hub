/** 两个 Git 托管源共用的形状与 HTTP 帮手（超时 + 重试 + 分页惯例）。 */

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message || `HTTP ${status}`)
    this.status = status
  }
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/**
 * 拉一个 JSON 接口。网络错误 / 5xx / 429 重试（线性退避），其余 4xx 直接抛 HttpError。
 * 服务器在国内访问 GitHub 偶发抖动，重试是保命手段。
 */
export async function fetchJson(url: string, headers: Record<string, string>, timeoutMs = 15_000, retries = 2): Promise<any> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const res = await fetch(url, { headers, signal: ctrl.signal, redirect: 'follow' })
      if (res.status === 429 || res.status >= 500) {
        lastErr = new HttpError(res.status, `HTTP ${res.status}`)
        if (attempt < retries) {
          await sleep(700 * (attempt + 1) + Math.random() * 400)
          continue
        }
        throw lastErr
      }
      if (!res.ok) {
        let detail = ''
        try {
          const j: any = await res.json()
          detail = String(j?.message || j?.error?.message || j?.error || '')
        } catch { /* 非 JSON 错误体 */ }
        throw new HttpError(res.status, detail.slice(0, 300))
      }
      return await res.json()
    } catch (e) {
      if (e instanceof HttpError) throw e
      lastErr = e
      if (attempt < retries) {
        await sleep(700 * (attempt + 1) + Math.random() * 400)
        continue
      }
      const msg = e instanceof Error ? e.message : String(e)
      throw new Error(ctrl.signal.aborted ? `请求超时（${timeoutMs}ms）` : msg)
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
}

/** commit message → subject（首行）+ body（其余，截断）。 */
export function splitMessage(msg: string): { subject: string; body?: string } {
  const clean = String(msg || '').replace(/\r/g, '')
  const nl = clean.indexOf('\n')
  if (nl < 0) return { subject: clean.trim().slice(0, 200) }
  const body = clean.slice(nl + 1).trim()
  return { subject: clean.slice(0, nl).trim().slice(0, 200), body: body ? body.slice(0, 600) : undefined }
}

/** 把 provider 错误翻译成面板上能读懂的话。 */
export function friendlyError(e: unknown, providerLabel: string): string {
  if (e instanceof HttpError) {
    if (e.status === 404) return `仓库不存在，或 ${providerLabel} 令牌无权访问（私有仓库需配置令牌）`
    if (e.status === 401 || e.status === 403) return `${providerLabel} 拒绝访问（令牌无效或无权限）`
    return `${providerLabel} 接口错误: HTTP ${e.status} ${e.message}`.trim()
  }
  const msg = e instanceof Error ? e.message : String(e)
  return `${providerLabel} 请求失败: ${msg}`
}
