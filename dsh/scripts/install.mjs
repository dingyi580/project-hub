#!/usr/bin/env node
/**
 * 一键安装：把本仓库的两个插件登记进 DSH 的 super-injector 注册表。
 *
 *   node scripts/install.mjs            # 安装
 *   node scripts/install.mjs --uninstall  # 卸载（只摘登记，不删文件）
 *
 * 跨平台：只用 node 内置模块，macOS / Linux / Windows 通用。
 * 装的是两个包，缺一不可：
 *   @dsh-external/dsh-project-hub      面板 + 中枢同步 + 采集器自动布设
 *   @dsh-external/dsh-usage-analytics  /usage-analytics/* HTTP API（采集器上报落地口）
 *
 * 幂等：重复跑只会刷新时间戳。super-injector 自己有 hasActiveEntry 防重，
 * 所以即便某个包已经走 profile 装配了，登记进来也不会双载。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const UNINSTALL = process.argv.includes('--uninstall')

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log([
    '用法：',
    '  node scripts/install.mjs              登记两个插件',
    '  node scripts/install.mjs --uninstall  摘掉登记（不删文件、不动采集器）',
    '',
    '环境变量：DSH_HOME  DSH 家目录，默认 ~/.dsh',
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

/** usage-analytics 的"构建"就是一次拷贝，缺了就补上。 */
function ensureUsageAnalyticsBuilt() {
  const pkg = join(ROOT, 'usage-analytics')
  const src = join(pkg, 'src', 'index.js')
  const out = join(pkg, 'lib', 'index.js')
  if (!existsSync(src)) die(`usage-analytics 源码缺失：${src}`)
  if (existsSync(out) && readFileSync(out, 'utf8') === readFileSync(src, 'utf8')) return false
  mkdirSync(join(pkg, 'lib'), { recursive: true })
  copyFileSync(src, out)
  return true
}

/** 发货产物必须在——lib/ 已随仓库入库，clone 下来就该有。 */
function checkBuilt() {
  for (const p of PACKAGES) {
    const entry = join(p.dir, 'lib', 'index.js')
    if (!existsSync(entry)) {
      die(`构建产物缺失：${entry}\n  仓库里本该带着 lib/。若是你自己删过，macOS/Linux 跑 bash scripts/build.sh 重建。`)
    }
  }
}

/**
 * 该包是否已经由 profile 装配（bundles 或 dependencies 里有）。
 * 有的话就别再往 registry 里塞——super-injector 的 hasActiveEntry 防重依赖
 * 装配先后顺序，profile 若晚于注入器起来就会双载。profile 能管的交给 profile。
 */
function inProfile(home, name) {
  try {
    const pkg = JSON.parse(readFileSync(join(home, 'profiles', 'web', 'package.json'), 'utf8'))
    const bundles = pkg?.dsh?.profile?.bundles ?? []
    return bundles.includes(name) || Object.prototype.hasOwnProperty.call(pkg?.dependencies ?? {}, name)
  } catch {
    return false
  }
}

/** 两个路径是否指向同一处（软链无关）。 */
function samePath(a, b) {
  if (!a || !b) return false
  try {
    return realpathSync(a) === realpathSync(b)
  } catch {
    return resolve(a) === resolve(b)
  }
}

function readRegistry(file) {
  try {
    const list = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** 原子写 + 备份，跟 super-injector 自己的写法保持一致。 */
function writeRegistry(file, list) {
  mkdirSync(dirname(file), { recursive: true })
  if (existsSync(file)) {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    copyFileSync(file, `${file}.bak-install-${stamp}`)
  }
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8')
  renameSync(tmp, file)
}

const home = dshHome()
const registryFile = join(home, 'super-injector', 'registry.json')
if (!existsSync(join(home, 'plugins', 'dsh-super-injector'))) {
  say(`⚠ 没在 ${join(home, 'plugins', 'dsh-super-injector')} 看到 super-injector。`)
  say('  没有它这两个插件装不进去——先把 super-injector 装上。')
}

let list = readRegistry(registryFile)
const before = JSON.stringify(list)
const skipped = []

if (UNINSTALL) {
  const names = new Set(PACKAGES.map((p) => p.name))
  list = list.filter((e) => !names.has(e?.name))
} else {
  if (ensureUsageAnalyticsBuilt()) say('· usage-analytics/lib/index.js 已生成')
  checkBuilt()
  const at = new Date().toISOString()
  for (const p of PACKAGES) {
    if (inProfile(home, p.name)) {
      skipped.push(p.name)
      continue
    }
    const i = list.findIndex((e) => e?.name === p.name)
    // 已有登记若解析到同一个包（比如原本走软链，绕开路径里的空格），保留原 dir——
    // 那条路径是能用的，别拿真实路径去盖。
    const keep = i >= 0 && samePath(list[i]?.dir, p.dir) ? list[i].dir : p.dir
    const entry = { dir: keep, name: p.name, at }
    if (i >= 0) list[i] = { ...list[i], ...entry }
    else list.push(entry)
  }
}

if (JSON.stringify(list) === before) {
  say(UNINSTALL ? '· 注册表里本来就没有这两个包，无事可做' : '· 登记已是最新，没改动')
} else {
  writeRegistry(registryFile, list)
  say(`✓ 已写 ${registryFile}`)
}

for (const p of PACKAGES) {
  if (skipped.includes(p.name)) {
    say(`  = ${p.name}\n      已由 profile 装配，跳过登记`)
    continue
  }
  const dir = list.find((e) => e?.name === p.name)?.dir ?? p.dir
  say(`  ${UNINSTALL ? '−' : '+'} ${p.name}\n      ${dir}`)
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
