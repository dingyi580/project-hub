// 构建入口：用仓库 devDependencies 里的 tsdown（npm install 之后就在），
// 需要换版本/换实现时用 TSDOWN_RUN 覆盖。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const local = join(root, 'node_modules', 'tsdown', 'dist', 'run.mjs')
let entry = existsSync(local) ? local : null
if (!entry && process.env.TSDOWN_RUN && existsSync(process.env.TSDOWN_RUN)) entry = process.env.TSDOWN_RUN
if (!entry) {
  console.error('未找到 tsdown：请先 npm install，或设置 TSDOWN_RUN 指向 tsdown/dist/run.mjs')
  process.exit(1)
}

console.log(`[build] 使用 tsdown: ${entry} (v${JSON.parse(readFileSync(join(dirname(entry), '..', 'package.json'), 'utf8')).version})`)
const r = spawnSync(process.execPath, [entry, ...process.argv.slice(2)], { stdio: 'inherit', cwd: root })
process.exit(r.status ?? 1)
