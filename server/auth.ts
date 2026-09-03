import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * 账号密码登录：
 *  - 凭据 scrypt 加盐哈希存 DATA_DIR/auth.json，明文密码绝不落盘
 *  - 会话是随机 token（HttpOnly cookie），持久化到 sessions.json，服务重启不掉线
 *  - 登录失败按来源 IP 限速（连续失败锁定），防爆破
 */

interface Credentials {
  username: string
  salt: string // hex
  hash: string // hex, scrypt(password, salt, 64)
  updatedAt: string
}

const SCRYPT_KEYLEN = 64
const LOCK_FAILS = 8
const LOCK_MS = 10 * 60 * 1000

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

export class Auth {
  readonly username: string
  private credFile: string
  private cred: Credentials
  private sessionsFile: string
  private sessions = new Map<string, number>() // token -> 过期时间戳 ms
  private ttlMs: number
  private attempts = new Map<string, { fails: number; lockUntil: number }>()

  constructor(dataDir: string, username: string, initialPassword: string | null, ttlMs: number) {
    this.credFile = join(dataDir, 'auth.json')
    this.sessionsFile = join(dataDir, 'sessions.json')
    this.ttlMs = ttlMs
    mkdirSync(dataDir, { recursive: true })

    const existing = readJson<Partial<Credentials>>(this.credFile)
    if (existing && existing.username && existing.salt && existing.hash) {
      this.cred = existing as Credentials
      this.username = this.cred.username
    } else {
      const password = initialPassword && initialPassword.length >= 6
        ? initialPassword
        : randomHex(8) // 未提供初始密码则随机生成，启动日志里打印一次
      this.cred = {
        username,
        salt: randomHex(16),
        hash: '',
        updatedAt: new Date().toISOString(),
      }
      this.cred.hash = hashPassword(password, this.cred.salt)
      writeJsonAtomic(this.credFile, this.cred)
      this.username = this.cred.username
      if (!initialPassword) {
        console.warn(`[auth] 已生成初始账号。用户名: ${this.cred.username}  初始密码: ${password}`)
        console.warn('[auth] 请登录后在面板中修改密码。此密码不会再次显示。')
      }
    }
    this.loadSessions()
  }

  /** 首次启动且未配置 AUTH_PASSWORD 时，用于判断是否要提示随机密码。 */
  static needsInitialPassword(dataDir: string): boolean {
    return !existsSync(join(dataDir, 'auth.json'))
  }

  private loadSessions(): void {
    const raw = readJson<Record<string, number>>(this.sessionsFile)
    const now = Date.now()
    if (raw) {
      for (const [token, exp] of Object.entries(raw)) {
        if (typeof exp === 'number' && exp > now) this.sessions.set(token, exp)
      }
    }
  }

  private persistSessions(): void {
    writeJsonAtomic(this.sessionsFile, Object.fromEntries(this.sessions))
  }

  verify(username: string, password: string): boolean {
    const uOk = username.trim() === this.cred.username
    const expect = Buffer.from(this.cred.hash, 'hex')
    const got = Buffer.from(hashPassword(password, this.cred.salt), 'hex')
    const pOk = expect.length === got.length && timingSafeEqual(expect, got)
    return uOk && pOk
  }

  changePassword(oldPassword: string, newPassword: string): void {
    if (!this.verify(this.cred.username, oldPassword)) throw new Error('原密码不正确')
    if (typeof newPassword !== 'string' || newPassword.length < 6) throw new Error('新密码至少 6 位')
    this.cred.salt = randomHex(16)
    this.cred.hash = hashPassword(newPassword, this.cred.salt)
    this.cred.updatedAt = new Date().toISOString()
    writeJsonAtomic(this.credFile, this.cred)
  }

  // ─── 会话 ───

  createSession(): { token: string; maxAge: number } {
    const token = randomBytes(32).toString('base64url')
    this.sessions.set(token, Date.now() + this.ttlMs)
    this.persistSessions()
    return { token, maxAge: Math.floor(this.ttlMs / 1000) }
  }

  /** 校验会话；剩余不足半程时顺手续期（滑动过期）。 */
  checkSession(token: string | undefined): boolean {
    if (!token) return false
    const exp = this.sessions.get(token)
    if (exp === undefined) return false
    const now = Date.now()
    if (exp <= now) {
      this.sessions.delete(token)
      this.persistSessions()
      return false
    }
    if (exp - now < this.ttlMs / 2) {
      this.sessions.set(token, now + this.ttlMs)
      this.persistSessions()
    }
    return true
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
