#!/usr/bin/env node
/**
 * 一键安装：把本包的两个插件挂进 DSH。
 *
 *   node scripts/install.mjs              装（自动选路）
 *   node scripts/install.mjs --uninstall  卸（只摘登记，不删文件、不动采集器）
 *   node scripts/install.mjs --profile    强制走 profile bundle 装配
 *   node scripts/install.mjs --injector   强制走 super-injector 运行时注入
 *
 * 两条挂载路子，装的东西一样，区别只在谁把插件拉起来：
 *
 *   profile  —— DSH 原生的 bundle 静态装配。改 profile 的 package.json
 *               （bundles + link: 依赖）再在 node_modules 里做个符号链接。
 *               不依赖任何第三方插件，rc.8 起这是官方姿势。**默认走这条。**
 *   injector —— 由 super-injector 运行时注入，只改它的 registry.json。
 *               机器上有 super-injector 时才可用。
 *
 * 装的是两个包，缺一不可：
 *   @dsh-external/dsh-project-hub      面板 + 中枢同步 + 采集器自动布设
 *   @dsh-external/dsh-usage-analytics  /usage-analytics/* HTTP API（采集器上报的落地口）
 *
 * 只用 node 内置模块，macOS / Linux / Windows 通用。幂等，重复跑安全。
 */
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync,
  realpathSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const UNINSTALL = argv.includes('--uninstall')
const FORCE = argv.includes('--profile') ? 'profile' : argv.includes('--injector') ? 'injector' : ''

if (argv.includes('--help') || argv.includes('-h')) {
  console.log([
    '用法：',
    '  node scripts/install.mjs              装（自动选路：有 super-injector 就用它，没有走 profile）',
    '  node scripts/install.mjs --uninstall  卸（只摘登记，不删文件、不动采集器）',
    '  node scripts/install.mjs --profile    强制走 profile bundle 装配',
    '  node scripts/install.mjs --injector   强制走 super-injector 运行时注入',
    '',
    '环境变量：',
    '  DSH_HOME     DSH 家目录，默认 ~/.dsh',
    '  DSH_PROFILE  profile 名，默认 web',
  ].join('\n'))
  process.exit(0)
}

const PACKAGES = [
  { dir: ROOT, name: '@dsh-external/dsh-project-hub' },
  { dir: join(ROOT, 'usage-analytics'), name: '@dsh-external/dsh-usage-analytics' },
]

const say = (...a) => console.log(...a)
const die = (msg) => { console.error('✗ ' + msg); process.exit(1) }

/** DSH 家目录：环境变量优先，否则 ~/.dsh。 */
function dshHome() {
  const env = process.env.DSH_HOME
  if (env && existsSync(env)) return env
  const home = join(homedir(), '.dsh')
  if (!existsSync(home)) die(`找不到 DSH 家目录（试过 $DSH_HOME 和 ${home}）。先把 DSH 跑起来一次，或设 DSH_HOME。`)
  return home
}

/** 时间戳备份，改任何既有文件前都留一份。 */
function backup(file, tag) {
  if (!existsSync(file)) return
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  copyFileSync(file, `${file}.bak-${tag}-${stamp}`)
}

/** 原子写 JSON，UTF-8 无 BOM（PowerShell 写的 BOM 会让 DSH 解析失败）。 */
function writeJson(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
  renameSync(tmp, file)
}

function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return fallback }
}

/** 两个路径是否指向同一处（软链无关）。 */
function samePath(a, b) {
  if (!a || !b) return false
  try { return realpathSync(a) === realpathSync(b) } catch { return resolve(a) === resolve(b) }
}

/**
 * usage-analytics 的"构建"就是一次拷贝。发货包里没有 src/（只带 lib/），
 * 那种情况直接用现成的产物。
 */
function ensureUsageAnalyticsBuilt() {
  const pkg = join(ROOT, 'usage-analytics')
  const src = join(pkg, 'src', 'index.js')
  const out = join(pkg, 'lib', 'index.js')
  if (!existsSync(src)) return false
  if (existsSync(out) && readFileSync(out, 'utf8') === readFileSync(src, 'utf8')) return false
  mkdirSync(join(pkg, 'lib'), { recursive: true })
  copyFileSync(src, out)
  return true
}

/** 发货产物必须在。 */
function checkBuilt() {
  for (const p of PACKAGES) {
    const entry = join(p.dir, 'lib', 'index.js')
    if (!existsSync(entry)) die(`构建产物缺失：${entry}\n  包解压全了吗？`)
  }
}

// ─────────────────────────── profile 装配 ───────────────────────────

function profileDir(home) {
  const name = process.env.DSH_PROFILE || 'web'
  const dir = join(home, 'profiles', name)
  if (!existsSync(join(dir, 'package.json'))) {
    die(`找不到 profile：${dir}\n  换个名字用 DSH_PROFILE=<名> 指定，现有的看 ${join(home, 'profiles')}`)
  }
  return dir
}

/** node_modules 里做符号链接——link: 依赖的实际形态就是这个，不需要 pnpm。 */
function linkPackage(profile, name, target) {
  const parts = name.startsWith('@') ? name.split('/') : [name]
  const link = join(profile, 'node_modules', ...parts)
  if (existsSync(link) || isDangling(link)) {
    if (isLinkTo(link, target)) return false
    rmSync(link, { recursive: true, force: true })
  }
  mkdirSync(dirname(link), { recursive: true })
  // 相对链接更耐搬家，但跨盘时退回绝对路径（Windows 常见）。
  let to = target
  try {
    const rel = relative(dirname(link), target)
    if (rel && !rel.startsWith(`..${sep}..${sep}..${sep}..${sep}..${sep}..`)) to = rel
  } catch { /* 用绝对 */ }
  symlinkSync(to, link, process.platform === 'win32' ? 'junction' : 'dir')
  return true
}

function isDangling(p) {
  try { lstatSync(p); return true } catch { return false }
}

function isLinkTo(link, target) {
  try {
    if (!lstatSync(link).isSymbolicLink()) return false
    return samePath(resolve(dirname(link), readlinkSync(link)), target)
  } catch { return false }
}

function unlinkPackage(profile, name) {
  const parts = name.startsWith('@') ? name.split('/') : [name]
  const link = join(profile, 'node_modules', ...parts)
  if (!existsSync(link) && !isDangling(link)) return false
  if (!isDangling(link) || lstatSync(link).isSymbolicLink()) { rmSync(link, { recursive: true, force: true }); return true }
  return false
}

function installProfile(home) {
  const profile = profileDir(home)
  const pkgFile = join(profile, 'package.json')
  const pkg = readJson(pkgFile, null)
  if (!pkg) die(`profile 的 package.json 读不了：${pkgFile}`)

  pkg.dsh ??= {}
  pkg.dsh.profile ??= {}
  const bundles = (pkg.dsh.profile.bundles ??= [])
  const deps = (pkg.dependencies ??= {})

  let changed = false
  for (const p of PACKAGES) {
    if (UNINSTALL) {
      const i = bundles.indexOf(p.name)
      if (i >= 0) { bundles.splice(i, 1); changed = true }
      if (p.name in deps) { delete deps[p.name]; changed = true }
      if (unlinkPackage(profile, p.name)) { changed = true; say(`  − 解链 ${p.name}`) }
    } else {
      if (!bundles.includes(p.name)) { bundles.push(p.name); changed = true }
      const want = `link:${p.dir}`
      if (deps[p.name] !== want) { deps[p.name] = want; changed = true }
      if (linkPackage(profile, p.name, p.dir)) { changed = true; say(`  + 建链 ${p.name}`) }
    }
  }

  if (changed) {
    backup(pkgFile, UNINSTALL ? 'uninstall' : 'install')
    writeJson(pkgFile, pkg)
    say(`✓ 已写 ${pkgFile}`)
  } else {
    say('· profile 里已经是这个状态，没改动')
  }
  return profile
}

// ────────────────────── super-injector 运行时注入 ──────────────────────

/** 该包是否已由 profile 装配——是的话就别再往 registry 里塞，防双载。 */
function inProfile(home, name) {
  const pkg = readJson(join(home, 'profiles', process.env.DSH_PROFILE || 'web', 'package.json'), null)
  if (!pkg) return false
  const bundles = pkg?.dsh?.profile?.bundles ?? []
  return bundles.includes(name) || Object.prototype.hasOwnProperty.call(pkg?.dependencies ?? {}, name)
}

function installInjector(home) {
  const file = join(home, 'super-injector', 'registry.json')
  const raw = readJson(file, [])
  let list = Array.isArray(raw) ? raw : []
  const before = JSON.stringify(list)
  const skipped = []

  if (UNINSTALL) {
    const names = new Set(PACKAGES.map((p) => p.name))
    list = list.filter((e) => !names.has(e?.name))
  } else {
    const at = new Date().toISOString()
    for (const p of PACKAGES) {
      if (inProfile(home, p.name)) { skipped.push(p.name); continue }
      const i = list.findIndex((e) => e?.name === p.name)
      // 已有登记若解析到同一个包（比如原本走软链绕开路径里的空格），保留原 dir。
      const keep = i >= 0 && samePath(list[i]?.dir, p.dir) ? list[i].dir : p.dir
      const entry = { dir: keep, name: p.name, at }
      if (i >= 0) list[i] = { ...list[i], ...entry }
      else list.push(entry)
    }
  }

  if (JSON.stringify(list) === before) {
    say(UNINSTALL ? '· 注册表里本来就没有，无事可做' : '· 登记已是最新，没改动')
  } else {
    backup(file, UNINSTALL ? 'uninstall' : 'install')
    writeJson(file, list)
    say(`✓ 已写 ${file}`)
  }
  for (const p of PACKAGES) {
    if (skipped.includes(p.name)) { say(`  = ${p.name}\n      已由 profile 装配，跳过登记`); continue }
    const dir = list.find((e) => e?.name === p.name)?.dir ?? p.dir
    say(`  ${UNINSTALL ? '−' : '+'} ${p.name}\n      ${dir}`)
  }
}

/**
 * 走 profile 路时把 registry 里的同名登记摘掉。
 * 两条路同时挂着会双载；注入器不在时那些登记也只是死文件。
 */
function purgeRegistry(home) {
  const file = join(home, 'super-injector', 'registry.json')
  if (!existsSync(file)) return
  const raw = readJson(file, [])
  const list = Array.isArray(raw) ? raw : []
  const names = new Set(PACKAGES.map((p) => p.name))
  const kept = list.filter((e) => !names.has(e?.name))
  if (kept.length === list.length) return
  backup(file, 'purge')
  writeJson(file, kept)
  say(`✓ 已从 ${file} 摘掉 ${list.length - kept.length} 条旧登记`)
}

// ─────────────────────────────── 主流程 ───────────────────────────────

const home = dshHome()
if (!UNINSTALL) {
  if (ensureUsageAnalyticsBuilt()) say('· usage-analytics/lib/index.js 已生成')
  checkBuilt()
}

const hasInjector = existsSync(join(home, 'plugins', 'dsh-super-injector'))
  || inProfile(home, '@dsh-external/dsh-super-injector')
const inRegistry = (readJson(join(home, 'super-injector', 'registry.json'), []) || [])
  .some((e) => PACKAGES.some((p) => p.name === e?.name))

// 已登记在 registry 里的**且这台机真有注入器**才继续走老路——别搬动一套正在跑的。
// 注入器不在的机器上 registry 是死文件，里面有登记也不能认：认了就只刷时间戳，
// 装了等于没装（2026-09-05 Windows 那台就是这么空转的）。
const mode = FORCE || (hasInjector && inRegistry ? 'injector' : 'profile')
say(`挂载方式：${mode === 'profile' ? 'profile bundle 静态装配' : 'super-injector 运行时注入'}`)
if (mode === 'profile' && inRegistry && !hasInjector) {
  say('  （registry 里有旧登记，但这台机没有 super-injector——顺手清掉）')
}
say('')

if (mode === 'profile') {
  installProfile(home)
  purgeRegistry(home)
} else {
  installInjector(home)
}

say('')
if (UNINSTALL) {
  say('重启 DSH 后生效。采集器留在原地（~/.dsh/usage-collectors 或 ~/.claude-usage），')
  say('Claude Code 的 hook 和 Codex 的 notify 也没动——要清的话手工改回去。')
} else {
  say('接下来两步：')
  say('  1) 重启 DSH')
  say('     macOS（launchd 托管）：launchctl kickstart -k gui/$(id -u)/com.deepseek.dsh-web')
  say('     其他：把 dsh 进程停掉重开')
  say('  2) 打开面板 →「典藏计量司」→「星槎驿站」，填中枢地址 + 面板账号密码，点接入')
  say('')
  say('采集器（Claude Code / Codex / Zcode / Kimi App）在插件启动时自动布设，')
  say('装了哪个采哪个，没装的自动跳过。想看状态就在「星槎驿站」页往下翻。')
}
