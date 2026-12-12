import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { corruptFileMessage } from './store'

/**
 * 多账户鉴权：
 *  - auth.json v2：{ version, users: [{username, salt, hash, role, updatedAt}] }
 *  - admin 全权；viewer（临时账户）只读——写入拦截在路由层
 *  - 凭据 scrypt 加盐哈希，明文密码绝不落盘；旧版单账户文件自动迁移为 admin
 *  - 会话 token → {user, expiry}，持久化到 sessions.json，重启不掉线；
 *    旧版 token→expiry 的会话全部归属当时的唯一账户（admin）
 */

export type Role = 'admin' | 'viewer'

export interface UserCred {
  username: string
  salt: string // hex
  hash: string // hex, scrypt(password, salt, 64)
  role: Role
  updatedAt: string
}

const SCRYPT_KEYLEN = 64
const LOCK_FAILS = 8
const LOCK_MS = 10 * 60 * 1000
const USERNAME_RE = /^[a-zA-Z0-9_-]{2,32}$/

function hashPassword(password: string, saltHex: string): string {
  return scryptSync(password, Buffer.from(saltHex, 'hex'), SCRYPT_KEYLEN).toString('hex')
}

function randomHex(n: number): string {
  return randomBytes(n).toString('hex')
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch {
    return null
  }
}

function writeJsonAtomic(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(value, null, 2))
  renameSync(tmp, file)
}

interface Session {
  user: string
  exp: number
  /** 设备会话：绑定的设备码。面板会话无此字段。 */
  device?: string
  /** 该会话自己的有效期（毫秒）。缺省用全局 ttl——面板会话就是这种。 */
  ttl?: number
}

export class Auth {
  readonly username: string // 主账户（admin），仅作日志与兼容
  private credFile: string
  private users = new Map<string, UserCred>()
  private sessionsFile: string
  private sessions = new Map<string, Session>()
  private ttlMs: number
  private attempts = new Map<string, { fails: number; lockUntil: number }>()

  constructor(dataDir: string, username: string, initialPassword: string | null, ttlMs: number) {
    this.credFile = join(dataDir, 'auth.json')
    this.sessionsFile = join(dataDir, 'sessions.json')
    this.ttlMs = ttlMs
    mkdirSync(dataDir, { recursive: true })

    if (existsSync(this.credFile)) {
      let raw: any
      try {
        raw = JSON.parse(readFileSync(this.credFile, 'utf8'))
      } catch (e) {
        // 退回「无账户」会生成新的随机 admin 并覆盖原文件，所有账户一起丢失
        throw new Error(corruptFileMessage(this.credFile, e))
      }
      if (raw?.version === 2 && Array.isArray(raw.users)) {
        for (const u of raw.users) {
          if (u?.username && u.salt && u.hash) {
            this.users.set(String(u.username), {
              username: String(u.username),
              salt: String(u.salt),
              hash: String(u.hash),
              role: u.role === 'viewer' ? 'viewer' : 'admin',
              updatedAt: String(u.updatedAt ?? new Date().toISOString()),
            })
          }
        }
      } else if (raw?.username && raw.salt && raw.hash) {
        // v1 单账户 → 迁移为 admin
        this.users.set(String(raw.username), {
          username: String(raw.username),
          salt: String(raw.salt),
          hash: String(raw.hash),
          role: 'admin',
          updatedAt: new Date().toISOString(),
        })
        this.persist()
      } else {
        throw new Error(corruptFileMessage(this.credFile, new Error('既不是 v2 也不是 v1 凭据格式')))
      }
    }

    if (this.users.size === 0) {
      const password = initialPassword && initialPassword.length >= 6
        ? initialPassword
        : randomHex(8)
      this.upsertUser(username, password, 'admin')
      if (!initialPassword) {
        console.warn(`[auth] 已生成初始账号。用户名: ${username}  初始密码: ${password}`)
        console.warn('[auth] 请登录后在面板中修改密码。此密码不会再次显示。')
      }
    }
    const admin = [...this.users.values()].find((u) => u.role === 'admin')
    this.username = admin?.username ?? username
    this.loadSessions()
  }

  private persist(): void {
    writeJsonAtomic(this.credFile, { version: 2, users: [...this.users.values()] })
  }

  private loadSessions(): void {
    const raw = readJson<Record<string, unknown>>(this.sessionsFile)
    if (!raw) return
    const now = Date.now()
    for (const [token, v] of Object.entries(raw)) {
      // v2: {user, exp}；v1: 纯数字过期时间——当时只有 admin 一个账户
      if (v && typeof v === 'object' && typeof (v as any).user === 'string') {
        const s = v as { user: string; exp: number; device?: string; ttl?: number }
        if (typeof s.exp === 'number' && s.exp > now && this.users.has(s.user)) {
          const kept: Session = { user: s.user, exp: s.exp }
          if (typeof s.device === 'string' && s.device) kept.device = s.device
          if (typeof s.ttl === 'number' && s.ttl > 0) kept.ttl = s.ttl
          this.sessions.set(token, kept)
        }
      } else if (typeof v === 'number' && v > now && this.username) {
        this.sessions.set(token, { user: this.username, exp: v })
      }
    }
  }

  private persistSessions(): void {
    writeJsonAtomic(this.sessionsFile, Object.fromEntries(this.sessions))
  }

  verify(username: string, password: string): UserCred | null {
    const u = this.users.get(username.trim())
    if (!u) return null
    const expect = Buffer.from(u.hash, 'hex')
    const got = Buffer.from(hashPassword(password, u.salt), 'hex')
    const ok = expect.length === got.length && timingSafeEqual(expect, got)
    return ok ? u : null
  }

  /**
   * 改密。成功后吊销该用户的其它面板会话（保留发起改密的这一枚），
   * 防止密码泄露后旧 cookie 继续有效。设备会话不动：它们由用量中枢按设备吊销。
   */
  changePassword(username: string, oldPassword: string, newPassword: string, keepToken?: string): void {
    const u = this.users.get(username)
    if (!u) throw new Error('账户不存在')
    if (!this.verify(username, oldPassword)) throw new Error('原密码不正确')
    if (typeof newPassword !== 'string' || newPassword.length < 6) throw new Error('新密码至少 6 位')
    u.salt = randomHex(16)
    u.hash = hashPassword(newPassword, u.salt)
    u.updatedAt = new Date().toISOString()
    this.persist()
    let removed = 0
    for (const [t, s] of this.sessions) {
      if (s.user === username && !s.device && t !== keepToken) { this.sessions.delete(t); removed += 1 }
    }
    if (removed) this.persistSessions()
  }

  /** 新建/更新账户（仅 admin 调用）。 */
  upsertUser(username: string, password: string, role: Role): UserCred {
    const name = String(username ?? '').trim()
    if (!USERNAME_RE.test(name)) throw new Error('用户名只能是 2-32 位字母/数字/下划线/短横线')
    if (typeof password !== 'string' || password.length < 6) throw new Error('密码至少 6 位')
    const existing = this.users.get(name)
    const u: UserCred = {
      username: name,
      salt: randomHex(16),
      hash: '',
      role: role === 'viewer' ? 'viewer' : 'admin',
      updatedAt: new Date().toISOString(),
    }
    u.hash = hashPassword(password, u.salt)
    this.users.set(name, u)
    this.persist()
    if (existing && existing.role !== u.role) {
      // 角色变动后旧会话的权限立即失效：踢掉该用户全部会话
      for (const [t, s] of this.sessions) if (s.user === name) this.sessions.delete(t)
      this.persistSessions()
    }
    return u
  }

  deleteUser(username: string): void {
    const u = this.users.get(username)
    if (!u) throw new Error('账户不存在')
    if (u.role === 'admin' && [...this.users.values()].filter((x) => x.role === 'admin').length <= 1) {
      throw new Error('不能删除最后一个管理员')
    }
    this.users.delete(username)
    for (const [t, s] of this.sessions) if (s.user === username) this.sessions.delete(t)
    this.persist()
    this.persistSessions()
  }

  listUsers(): Array<{ username: string; role: Role; updatedAt: string }> {
    return [...this.users.values()].map((u) => ({ username: u.username, role: u.role, updatedAt: u.updatedAt }))
  }

  // ─── 会话 ───

  createSession(username: string, opts: { ttlMs?: number; device?: string } = {}): { token: string; maxAge: number } {
    const ttl = opts.ttlMs && opts.ttlMs > 0 ? opts.ttlMs : this.ttlMs
    const token = randomBytes(32).toString('base64url')
    const session: Session = { user: username, exp: Date.now() + ttl }
    if (opts.device) { session.device = opts.device; session.ttl = ttl }
    this.sessions.set(token, session)
    this.persistSessions()
    return { token, maxAge: Math.floor(ttl / 1000) }
  }

  /** 校验会话；剩余不足半程时顺绪续期（滑动过期）。 */
  checkSession(token: string | undefined): { username: string; role: Role; device?: string } | null {
    if (!token) return null
    const s = this.sessions.get(token)
    if (!s) return null
    const now = Date.now()
    if (s.exp <= now) {
      this.sessions.delete(token)
      this.persistSessions()
      return null
    }
    const ttl = s.ttl && s.ttl > 0 ? s.ttl : this.ttlMs
    if (s.exp - now < ttl / 2) {
      s.exp = now + ttl
      this.persistSessions()
    }
    const u = this.users.get(s.user)
    if (!u) return null // 账户已删，会话作废
    return s.device ? { username: u.username, role: u.role, device: s.device } : { username: u.username, role: u.role }
  }

  /** 吊销某个设备码名下的全部会话，返回被清掉的条数。 */
  dropSessionsForDevice(device: string): number {
    let removed = 0
    for (const [token, s] of [...this.sessions]) {
      if (s.device === device) { this.sessions.delete(token); removed += 1 }
    }
    if (removed) this.persistSessions()
    return removed
  }

  dropSession(token: string | undefined): void {
    if (!token) return
    this.sessions.delete(token)
    this.persistSessions()
  }

  // ─── 登录限速（按来源键，通常是 IP）───

  lockRemaining(key: string): number {
    const a = this.attempts.get(key)
    if (!a) return 0
    return Math.max(0, a.lockUntil - Date.now())
  }

  recordLoginResult(key: string, ok: boolean): void {
    const a = this.attempts.get(key) ?? { fails: 0, lockUntil: 0 }
    if (ok) {
      this.attempts.delete(key)
      return
    }
    a.fails += 1
    if (a.fails >= LOCK_FAILS) {
      a.lockUntil = Date.now() + LOCK_MS
      a.fails = 0
    }
    this.attempts.set(key, a)
  }
}
