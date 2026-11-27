// 构建入口：优先用仓库本地 tsdown；本地没有时回退到 maid-atelier 里的 tsdown
// （本仓库零运行时依赖，构建工具不必 vendor 进来）。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const candidates = [
  join(root, 'node_modules', 'tsdown', 'dist', 'run.mjs'),
  join(root, 'variants', 'ui-dreamcore', 'node_modules', 'tsdown', 'dist', 'run.mjs'),
  '/Users/madison/Downloads/dsh-deep-whale/maid-atelier/node_modules/tsdown/dist/run.mjs',
]

let entry = candidates.find((p) => existsSync(p)) ?? null
if (!entry) {
  // 从环境变量里找备选路径
  if (process.env.TSDOWN_RUN && existsSync(process.env.TSDOWN_RUN)) entry = process.env.TSDOWN_RUN
}
if (!entry) {
  console.error('未找到 tsdown：请 npm i -D tsdown，或设置 TSDOWN_RUN 指向 tsdown/dist/run.mjs')
  process.exit(1)
}

console.log(`[build] 使用 tsdown: ${entry} (v${JSON.parse(readFileSync(join(dirname(entry), '..', 'package.json'), 'utf8')).version})`)
const r = spawnSync(process.execPath, [entry, ...process.argv.slice(2)], { stdio: 'inherit', cwd: root })
process.exit(r.status ?? 1)
