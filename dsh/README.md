# dsh-project-hub

个人项目管理面板 + 用量分析（DeepSeek Harness / web profile）。
**一个仓库，两个 host 插件，一个前端入口。**

## 仓库结构

```
dsh-project-hub/              @dsh-external/dsh-project-hub —— 主体，提供唯一的侧栏入口和全部 UI
├── src/index.ts              host：项目 store / 工具×4 / 归档 daemon / /dsh-project-hub/api
├── src/client/index.ts       client：皇家档案馆面板 +「典藏计量司」三页（用量分析前端）
└── usage-analytics/          @dsh-external/dsh-usage-analytics —— host-only，后端完全独立
    └── src/index.js          host：事件采集 / 聚合 / 定价 / /usage-analytics API
```

两个包**各自独立注入**（`~/.dsh/super-injector/registry.json` 各一条），
后端一行没合：项目数据仍在 `$DSH_HOME/project-hub/projects.json`，
用量数据仍在 `$DSH_HOME/usage-analytics/{events.jsonl,catalog.json}`，
两套 HTTP API 前缀原样保留。合并的只有前端——
usage-analytics 不再注册任何 slot，它的三个页面由本包的面板渲染。

## 面板布局

左栏「档案卷宗目录」（全部 / 督办 / 灵感 / 封存 / 桂冠 / 未归档散轶篇章）
下方一条横杠，接「典藏计量司」一栏：

| 入口 | 内容 | 数据来源 |
|---|---|---|
| 📊 总览与下钻 | KPI × 12、趋势图、53 周热力图、日期→工作区/项目→供应商→模型 层级树、供应商/模型汇总 | `/usage-analytics/{overview,hierarchy,timeseries,heatmap}` |
| 💰 模型定价 | 分项定价维护（输入/输出/缓存读写/推理，每百万 Token） | `/usage-analytics/pricing` |
| 🗂️ 工作区 / 项目 | 计量司自己的工作区↔项目映射（与 PH-n 卷宗相互独立） | `/usage-analytics/{projects,workspaces}` |

再下面是「↻ 重建」「⭳ CSV」两个动作按钮。

> 计量司三页沿用原 usage-analytics 的深蓝仪表盘配色，**尚未做皇家档案馆化改造**，
> 皮肤统一是后续工作。样式已收进 `.dsh-ph-ua` 作用域，宽内容（53 列热力图、
> nowrap 表格）只在自己面板里横向滚动，不会挤压左侧 280px 档案目录。

## 能力

- **项目 CRUD**：想法 💡 / 进行中 🚧 / 暂停 ⏸️ / 已完成 ✅，进度 0-100，描述，绑定工作区
- **对话内工具**：`project_create` / `project_list` / `project_update` / `project_log`——直接对 agent 说「建个项目 X」「给 PH-1 记一条进展」
- **Web 面板**：侧栏底部「📁 项目」→ 全屏 overlay（卡片墙 / 状态筛选 / 详情编辑 / 动态时间线 / 未分配箱）
- **自动归档**：timer 每 30 分钟检查，到期（默认 24h）把各工作区当日会话读出来（`sessionQuery.readSession` 取末尾内容 + `observeSessionTitle` 取真实标题）→ 主模型逐条生成进展摘要 → 按「工作区↔项目」绑定写入项目动态；未绑定的进「📥 未分配」箱，面板里可一键归入
- **手动触发**：面板「↻ 立即归档」按钮，或 `POST /dsh-project-hub/api/archive`

## 存储

`$DSH_HOME/project-hub/projects.json`（原子写：tmp + rename）。项目 id 形如 `PH-1`。

## HTTP API（前缀 `/dsh-project-hub/api`）

| 方法/路径 | 说明 |
|---|---|
| GET `/state` | `{ projects, unassigned, meta }` |
| GET `/workspaces` | 工作区列表（拍平 id/path/title） |
| POST `/project` | 新建 `{name, description?, status?, workspaces?}` |
| POST `/project/update` | 更新 `{id, ...patch}` |
| POST `/project/log` | 记动态 `{id, text}` |
| POST `/project/delete` | 删除 `{id}` |
| POST `/archive` | 立即跑一轮归档 |

## 装到另一台机

`lib/` 随仓库入库，clone 下来就是能跑的形态——**不需要** DSH 源码检出，也不需要
tsdown / pnpm install。只有你自己改了 `src/` 才需要构建（见下节）。

```bash
git clone <repo> && cd <repo>/dsh
node scripts/install.mjs
```

安装器只干一件事：把这两个包登记进 `~/.dsh/super-injector/registry.json`。

| 包 | 作用 |
| --- | --- |
| `@dsh-external/dsh-project-hub` | 面板、中枢同步、采集器自动布设 |
| `@dsh-external/dsh-usage-analytics` | `/usage-analytics/*` HTTP API，采集器上报的落地口 |

两个都要，缺 usage-analytics 的话采集器上报会 404。已经由 profile 装配的包会自动跳过，
已有的登记路径（比如为绕开空格建的软链）会原样保留，重复跑只刷时间戳。
摘掉登记用 `node scripts/install.mjs --uninstall`（不删文件、不动采集器）。

然后：

1. 重启 DSH。macOS 是 launchd 托管：
   `launchctl kickstart -k gui/$(id -u)/com.deepseek.dsh-web`
2. 面板 →「典藏计量司」→「星槎驿站」，填中枢地址 + 面板账号密码，点接入。
   设备码自动生成，不用手配。

采集器（Claude Code / Codex / Zcode / Kimi App）在插件启动时自动布设，装了哪个采哪个，
没装的静默跳过。状态在「星槎驿站」页往下翻。

### Windows 注意

* 没有 `python3` 这个命令。`findPython()` 会依次试 `python` / `python3` / `py`，
  三个都不通就只铺脚本不采集——装个 Python 3 即可。
* Claude Code 的 hook 用 `start /b` 形式，Codex 的 notify 用 `codex-notify.cmd`，
  都由插件自动写入，不用手改。
* **别用 PowerShell 的 `Set-Content -Encoding UTF8` 改 `package.json`**——它会写 BOM，
  super-injector 的构建校验会直接拦下。要改就用 `node -e` 或别的无 BOM 工具。

### 别跨机拷贝的东西

采集器目录里这几个是**单机账本**，拷过去会串账：
`events.jsonl`、`seen.txt`、`state.json`、`.lock`。
新机让它自己从零建——历史用量本来就在中枢那边汇总。

## 构建

```sh
# 主体（host + client 一把出）：tsdown 复用 maid-atelier 的 node_modules（v0.22.14）
node /Users/madison/Downloads/dsh-deep-whale/maid-atelier/node_modules/tsdown/dist/run.mjs

# 子包 usage-analytics（host-only，纯 cp + node --check）
bash usage-analytics/scripts/build.sh
```

`lib/index.mjs` 双入口 hack 已删除。它原本是为了绕开 web 进程对本包
ESM 入口的解析缓存；仓库经过一次搬移再搬回，缓存已失效，`lib/index.js` 直接生效。
若哪天注入报 `lib/index.mjs` ENOENT，重启 dsh web 即可，不要再把 `.mjs` 加回来。

## 部署/迭代

两个包各自独立注入，注入器 registry 各一条：

```sh
dev_inject_plugin dir=/Users/madison/Downloads/dsh-project-hub
dev_inject_plugin dir=/Users/madison/Downloads/dsh-project-hub/usage-analytics
```

改完前端要生效：重跑 tsdown → `dev_uninject_plugin match=dsh-project-hub` →
`rm -f ~/.dsh/profiles/web/node_modules/@dsh-external/dsh-project-hub`（junction 需手动删）→
重新 inject；或者直接 launchctl 重启 dsh web。

## 已知坑

1. **注入器 junction 删除 bug**：uninject 对 symlink 用 rmdir 报 ENOTDIR，需手动 `rm -f`。
2. **store 在内存**：外部直接改 `projects.json` 会被运行中的插件覆盖；改完需重载插件。
3. 归档依赖主模型路由捕获（`llm/stream` 监听）：插件注入后还没发生过任何模型调用时，摘要降级为会话标题。
4. **计量司缓存不随映射失效**：`usage-analytics/src/index.js` 的 `decoratedCache` 只在 `addEvent` 时失效，
   在「工作区 / 项目」页改完映射后，已缓存事件的归属不会立即刷新——需重载插件或重启。
5. **工作区路径改名会留下幽灵行**：用量事件里存的是当时的 `workspacePath`，
   路径改名后旧事件匹配不上任何注册工作区，会以 basename 作为标题单独成行；
   `/rebuild` 只重新读取、不清空事件，清不掉这些行。

## 结构

```
src/index.ts               host：store / 工具×4 / 归档 daemon / HTTP API
src/client/index.ts        client：sidebar.footer.action 按钮 + 全屏 overlay 面板 + 典藏计量司三页
src/client/index.*.ts      早期皮肤稿（maid-v1 / modern），未参与构建
tsdown.config.ts           host(esm→lib/index.js) + client(cjs→lib/client.js, ModuleLoader 包装)
usage-analytics/src/index.js   独立 host：session/event 采集、聚合、定价、/usage-analytics API
```
