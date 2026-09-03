// 纯对象配置，不 import tsdown 类型——构建器在别的目录也能加载这份配置。
export default [
  {
    entry: { server: 'server/index.ts' },
    outDir: 'dist',
    platform: 'node',
    format: 'esm',
    target: 'node22',
    clean: true,
    dts: false,
    outputOptions: { entryFileNames: 'server.js' },
  },
  {
    entry: { main: 'web-src/main.ts' },
    outDir: 'web',
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    clean: false,
    minify: true,
    dts: false,
    outputOptions: { entryFileNames: 'main.js' },
  },
]
