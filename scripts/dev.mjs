// 开发预览：先做一次完整构建，再以指定端口启动服务。
// CLI 的 --port <N>（默认 7100）转成 PORT 环境变量传给 server（server/config.ts 读 PORT）。
import { spawn, spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// 解析 --port <N>（也兼容 --port=<N>）
function parsePort(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port' && argv[i + 1]) return Number(argv[i + 1])
    const m = argv[i].match(/^--port=(\d+)$/)
    if (m) return Number(m[1])
  }
  return 7100
}

const port = parsePort(process.argv.slice(2))
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`无效端口: ${port}`)
  process.exit(1)
}

// 先完整构建（server + web 两个产物）
const build = spawnSync(process.execPath, [join(root, 'scripts', 'build.mjs')], { stdio: 'inherit', cwd: root })
if (build.status !== 0) process.exit(build.status ?? 1)

console.log(`[dev] 启动服务: http://localhost:${port}/ （Ctrl+C 停止）`)
const child = spawn(process.execPath, [join(root, 'dist', 'server.js')], {
  stdio: 'inherit',
  cwd: root,
  env: { ...process.env, PORT: String(port) },
})

// 父进程收到退出信号时把信号转给子进程，保证不留驻后台进程
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    child.kill(sig)
  })
}
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 0)
})
