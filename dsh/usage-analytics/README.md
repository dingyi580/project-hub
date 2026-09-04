# @dsh-external/dsh-usage-analytics

完全独立的 DSH Web 用量与生产力分析插件。

## 独立性边界

- 不读取、不调用、不依赖任何社区插件。
- 不依赖 Project Hub、dsh-usage-vendor-stats、dsh-usage-stats、web-ui-all、task-board 或右侧面板插件。
- 只使用 DSH 官方 host services：`webServer`、`sessionQuery`、`workspaceRegistry`、`session/event`。
- 项目映射、价格表、原始事件和 catalog 全部保存在自己的 `$DSH_HOME/usage-analytics/` 目录。
- 卸载其他插件不会影响本插件；卸载本插件只应清理自己的 loader entry 和路由，不改动其他插件数据。

## 当前能力

- 日期 → 工作区 → 项目 → 供应商 → 模型五级树形下钻。
- 独立工作区/项目映射，默认按工作区目录生成项目，也可在 UI 中添加项目根路径和名称。
- 输入、输出、缓存读取、缓存写入、推理、总 Token、调用次数。
- 供应商/模型总览，工作区和项目汇总。
- 模型级分项定价：输入、输出、缓存读取、缓存写入、推理，每百万 Token 单价。
- 估算费用、错误率、平均 TTFT、生成速度、峰值上下文。
- GitHub 风格 53 周热力图、按天/小时趋势图、CSV 导出。
- 历史会话回填、实时 `session/event` 采集、JSONL 原始事件、原子 catalog 存储。

## 构建

```bash
bash scripts/build.sh
```

本地注入时使用 DSH Super Injector：

```text
dev_inject_plugin({ dir: "/Users/madison/Downloads/dsh-usage-analytics" })
```

刷新 `http://127.0.0.1:3080` 后，侧边栏底部出现「📊 用量分析」。

## 文档

- **[FEATURES.md](./FEATURES.md)** - 完整功能清单、性能基准、已实现功能详情
- **[DEPLOYMENT.md](./DEPLOYMENT.md)** - 部署指南、API 文档、故障排查、数据备份
- **[README.md](./README.md)** - 本文档（架构概览与快速开始）

## 性能（优化后）

基于 3037 条调用、2.9 亿 token 的真实数据集：

| API 端点 | 响应时间 | 优化前 |
|---------|----------|--------|
| `/overview` | 0.38秒 | 40秒 |
| `/timeseries` | 0.09秒 | 10.8秒 |
| `/heatmap` | 0.08秒 | 10.1秒 |
| `/hierarchy` | 1.4秒 | 60秒 |

**优化倍率：43x ~ 121x**

## API 快速参考

```bash
# 总览统计
curl http://127.0.0.1:3080/usage-analytics/overview

# 时间序列（按天/周/月）
curl "http://127.0.0.1:3080/usage-analytics/timeseries?bucket=day"

# 热力图（调用/token/成本）
curl "http://127.0.0.1:3080/usage-analytics/heatmap?metric=calls"

# 层级树（完整下钻）
curl http://127.0.0.1:3080/usage-analytics/hierarchy

# CSV 导出
curl http://127.0.0.1:3080/usage-analytics/export.csv -o usage.csv

# 定价管理
curl http://127.0.0.1:3080/usage-analytics/pricing
curl -X POST http://127.0.0.1:3080/usage-analytics/pricing \
  -H 'Content-Type: application/json' \
  -d '{"vendor":"deepseek-official","modelPattern":"deepseek-v4-flash","inputPerMillion":1.0,"outputPerMillion":2.0}'

# 项目映射
curl http://127.0.0.1:3080/usage-analytics/projects
curl -X POST http://127.0.0.1:3080/usage-analytics/projects \
  -H 'Content-Type: application/json' \
  -d '{"workspaceId":"ws-123","rootPath":"/path/to/project","name":"项目名称"}'

# 重建统计（清空 + 历史回填）
curl -X POST http://127.0.0.1:3080/usage-analytics/rebuild
```

完整 API 文档见 [DEPLOYMENT.md](./DEPLOYMENT.md)。

## 数据存储

```
$DSH_HOME/usage-analytics/
├── events.jsonl        # 原始事件日志（append-only）
└── catalog.json        # 定价表 + 项目映射
```

## 技术栈

- **Host**：Node.js，纯 JavaScript（无 TypeScript）
- **Client**：React（仅用于侧边栏按钮），纯 DOM 构建（无 JSX）
- **存储**：JSONL（事件流）+ JSON（目录）
- **API**：Express-like 路由（webServer）
- **构建**：Bash + sed（无构建工具依赖）

## 版本

**当前版本**：0.1.0  
**状态**：✅ 生产就绪  
**最后更新**：2026-08-19

## 安装（profile 装配）

本包是 **host-only**，UI 由 `@dsh-external/dsh-project-hub` 的 client 渲染。
必须走 **bundle 静态装配**（rc.8 下 super-injector 的运行时注入路径会让 entry 拿不到 fiber，boot 直接挂）：

在 `~/.dsh/profiles/web/package.json` 里同时加两处——

```jsonc
"dsh": { "profile": { "bundles": [ /* … */ "@dsh-external/dsh-usage-analytics" ] } },
"dependencies": {
  "@dsh-external/dsh-usage-analytics": "link:/Users/madison/Downloads/dsh-project-hub/usage-analytics"
}
```

然后 `launchctl kickstart -k gui/$(id -u)/com.deepseek.dsh-web` 重启。
**不要**往 `~/.dsh/super-injector/registry.json` 里加本包。

自检：`curl -s http://127.0.0.1:3080/usage-analytics/health` 应返回 `{"ok":true,…}`；
返回 HTML 说明 host 没装上，路由落到了 SPA。

> `cordis.patch.yml` 里的 `name:` 值必须加引号——`@` 开头的裸标量不是合法 YAML，
> boot 会以 `failed to parse overlay … bad indentation of a mapping entry` 直接崩。
