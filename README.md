# project-hub · 皇家项目档案馆（独立服务版）

个人项目管理面板，部署为独立 Web 服务：项目卷宗（状态/进度/描述）+
以 **Gitee / GitHub 提交为准绳**的进展编年史。从 dsh 插件面板移植而来，
档案馆视觉与交互原样保留，仓库层从「本地工作区探测」改为「远端仓库绑定」。

- 纯闭源项目：只绑 Gitee 私有仓库
- 有开源部分的项目：Gitee + GitHub 各绑一个（镜像仓库提交按 hash 去重自动合并）
- 账号密码登录（scrypt 哈希 + HttpOnly 会话 cookie + 登录限速）
- 零运行时依赖（纯 Node 内置模块），Docker 里不用 npm install

## 结构

```
server/                 后端（node:http，无框架）
├── index.ts            入口：路由 + 静态页 + 定时同步
├── config.ts           环境变量配置
├── store.ts            项目 JSON 存储（原子写）+ 仓库标识解析
├── auth.ts             凭据/会话/登录限速
├── git-sync.ts         同步引擎（水位线 + hash 去重 + 统计预算）
└── providers/          gitee.ts / github.ts（API v5 / REST，超时重试）
web-src/                前端源码（TS，无框架 DOM）
├── panel.ts            面板本体（自 dsh 插件移植，700 行主题 CSS 原样保留）
└── main.ts             入口：登录门 + 面板挂载
web/                    构建产物（index.html + main.js），随服务一起分发
dist/server.js          构建产物（服务端单文件）
deploy/                 nginx 站点样例
data/                   运行数据（projects.json / auth.json / sessions.json）
```

## 本地开发

```sh
npm install          # tsdown / typescript / @types/node，仅构建用，运行时零依赖
npm run build        # 或 node scripts/build.mjs —— 打包 server + web
npm run typecheck    # tsc --noEmit
PORT=8787 AUTH_USER=admin AUTH_PASSWORD=xxxx node dist/server.js
```

构建产物 `dist/server.js` 和 `web/main.js` 随仓库提交；改了 `server/` 或
`web-src/` 后要重新构建一起提交。tsdown 版本以 `package-lock.json` 为准，
需要换版本时用 `TSDOWN_RUN=` 指向别的 `tsdown/dist/run.mjs`。

## 配置

全部环境变量见 `.env.example`。要点：

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | 8787 | 监听端口 |
| `DATA_DIR` | ./data | 数据目录 |
| `AUTH_USER` / `AUTH_PASSWORD` | admin / 随机 | 仅首次生成凭据时用；密码不设则随机生成打印一次 |
| `GITEE_TOKEN` / `GITHUB_TOKEN` | 空 | 只读令牌；不配的源整体禁用，无匿名请求 |
| `SYNC_INTERVAL_MIN` | 15 | 自动同步间隔（分钟），0 关闭 |
| `GIT_LOOKBACK_DAYS` | 30 | 首次绑定仓库的回看天数 |
| `TRUST_PROXY` | false | nginx 后面置 true（配合 x-real-ip） |

首次登录后请在详情页「🔑 改密」改掉初始密码。

## 服务器部署（Docker + nginx 子域名）

```sh
# 服务器上
cp .env.example .env       # 填令牌和初始密码
docker compose up -d --build
# 验证
curl http://127.0.0.1:8787/api/health

# nginx（样例在 deploy/nginx-site.conf.example）
#  1) DNS 加 A 记录：<子域名> → 服务器 IP
#  2) 拷站点配置，server_name 换成实际子域名，ln -s 到 sites-enabled
#  3) nginx -t && systemctl reload nginx
#  4) sudo certbot --nginx -d <子域名>   # 签 HTTPS 证书
```

GitHub 从国内服务器访问偶发抖动：provider 已内置超时 + 重试；仍不稳可把
`GITHUB_API` 指向反代地址。

## HTTP API（前缀 /api）

| 方法/路径 | 鉴权 | 说明 |
|---|---|---|
| GET `/health` | ✗ | 探活 + 两个 provider 配置状态 |
| POST `/auth/login` | ✗ | 登录（限速：连续失败 8 次锁 10 分钟） |
| POST `/auth/logout` / GET `/auth/me` / POST `/auth/password` | ✓ | 会话管理 |
| GET `/state` | ✓ | 全部项目 + meta |
| GET `/providers` | ✓ | Gitee/GitHub 配置状态 |
| POST `/project` | ✓ | 新建（repos 可传 URL 或 `gitee:owner/repo`） |
| POST `/project/update` / `/project/delete` / `/project/log` | ✓ | 更新 / 删除 / 手工记动态 |
| GET `/project/repos?id=` | ✓ | 绑定仓库的远端状态卡 |
| POST `/project/sync` | ✓ | 同步单项目 `{id, full?}` |
| POST `/sync` | ✓ | 同步全部 `{full?}`（防重入） |

## 数据

- `data/projects.json`：项目 + 时间线（含提交快照），原子写
- 同步策略：每项目记 `lastGitSyncAt` 水位线，往前留 24h 重叠窗口 +
  commit hash 去重，镜像仓库（Gitee↔GitHub）天然合并、重复同步不灌水
- 文件统计（+x/-y）按预算抓取（`SYNC_DETAIL_MAX`，默认 60）：只有最新
  N 条有明细，更早的只有标题

## 已知边界

1. 面板用毛玻璃（backdrop-filter）：真实浏览器正常；个别无 GPU 的
   软渲染环境整帧丢（测试截图工具就黑屏），不影响实际使用
2. store 在内存：直接改 `projects.json` 会被运行中的服务覆盖，改完要重启
3. GitHub 匿名限速 60 次/小时——多仓库 + 短间隔同步必须配令牌
4. 首版为单用户（一个账号）；面板里改密即改全站凭据
