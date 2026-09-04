# DSH Usage Analytics - 部署指南

## 快速开始（3 步）

### 1. 构建插件

```bash
cd /Users/madison/Downloads/dsh-usage-analytics
npm run build
```

输出：
```
=== Standalone host/client build complete ===
```

### 2. 注入插件（开发模式）

```bash
# 使用 dsh-super-injector 热注入
```

或者在 DSH REPL 中：

```javascript
ctx.dev_inject_plugin({ 
  dir: '/Users/madison/Downloads/dsh-usage-analytics' 
})
```

### 3. 验证运行

浏览器访问：
```
http://127.0.0.1:3080/
```

点击侧边栏 **📊 用量分析** 按钮，打开仪表板。

---

## API 端点测试

### 总览统计
```bash
curl http://127.0.0.1:3080/usage-analytics/overview | jq .
```

### 时间序列（按天）
```bash
curl http://127.0.0.1:3080/usage-analytics/timeseries?bucket=day | jq .
```

### 热力图（调用次数）
```bash
curl "http://127.0.0.1:3080/usage-analytics/heatmap?metric=calls" | jq .
```

### 层级树
```bash
curl http://127.0.0.1:3080/usage-analytics/hierarchy | jq .
```

### CSV 导出
```bash
curl http://127.0.0.1:3080/usage-analytics/export.csv -o usage.csv
```

### 工作区列表
```bash
curl http://127.0.0.1:3080/usage-analytics/workspaces | jq .
```

---

## 定价管理

### 查询定价表
```bash
curl http://127.0.0.1:3080/usage-analytics/pricing | jq .
```

### 添加 DeepSeek v4 定价（¥/百万 token）
```bash
curl -X POST http://127.0.0.1:3080/usage-analytics/pricing \
  -H 'Content-Type: application/json' \
  -d '{
    "vendor": "deepseek-official",
    "modelPattern": "deepseek-v4-flash",
    "inputPerMillion": 1.0,
    "outputPerMillion": 2.0,
    "cacheReadPerMillion": 0.1,
    "cacheWritePerMillion": 1.0,
    "reasoningPerMillion": 2.0
  }'
```

### 更新定价规则
```bash
curl -X PUT http://127.0.0.1:3080/usage-analytics/pricing/1 \
  -H 'Content-Type: application/json' \
  -d '{
    "inputPerMillion": 0.8,
    "outputPerMillion": 1.8
  }'
```

### 删除定价规则
```bash
curl -X DELETE http://127.0.0.1:3080/usage-analytics/pricing/1
```

---

## 项目映射管理

### 查询项目映射
```bash
curl http://127.0.0.1:3080/usage-analytics/projects | jq .
```

### 添加项目映射
```bash
curl -X POST http://127.0.0.1:3080/usage-analytics/projects \
  -H 'Content-Type: application/json' \
  -d '{
    "workspaceId": "ws-123",
    "rootPath": "/Users/madison/Projects/my-app",
    "name": "我的应用"
  }'
```

### 更新项目映射
```bash
curl -X PUT http://127.0.0.1:3080/usage-analytics/projects/1 \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "新项目名称"
  }'
```

### 删除项目映射
```bash
curl -X DELETE http://127.0.0.1:3080/usage-analytics/projects/1
```

---

## 重建统计

清除当前统计并从历史 session 重新回填：

```bash
curl -X POST http://127.0.0.1:3080/usage-analytics/rebuild
```

**警告**：这会清空 `events.jsonl`，重新扫描所有 session。数据量大时可能需要数秒到数分钟。

---

## 热重载（开发模式）

修改代码后重新构建并热重载：

```bash
npm run build
```

然后在 DSH REPL 中：

```javascript
ctx.dev_reload_package({ packageName: 'dsh-usage-analytics' })
```

或命令行：

```bash
# 如果安装了 dsh-super-injector
# 使用相应的热重载命令
```

---

## 卸载插件

```javascript
ctx.dev_uninject_plugin({ match: 'dsh-usage-analytics' })
```

**效果**：
- 停止事件监听
- 清理 HTTP 路由
- 从 UI 移除按钮
- **保留数据目录**：`$DSH_HOME/usage-analytics/`（可手动删除）

---

## 数据存储位置

### 默认路径
```
$DSH_HOME/usage-analytics/
├── events.jsonl        # 原始事件日志（append-only）
└── catalog.json        # 定价表 + 项目映射
```

### 手动查看
```bash
# 查看最近 10 条事件
tail -10 ~/.dsh/usage-analytics/events.jsonl | jq .

# 查看定价表
jq .pricing ~/.dsh/usage-analytics/catalog.json

# 查看项目映射
jq .projects ~/.dsh/usage-analytics/catalog.json
```

---

## 性能调优

### 预期响应时间（3000+ 事件）

| API | 响应时间 | 说明 |
|-----|----------|------|
| `/overview` | ~0.4s | 总览 + 多维汇总 |
| `/timeseries` | ~0.1s | 时间序列 |
| `/heatmap` | ~0.1s | 热力图 |
| `/hierarchy` | ~1.5s | 完整层级树（可优化） |
| `/export.csv` | ~0.5s | CSV 生成 |

### 如果响应慢

1. **检查事件数量**：
   ```bash
   wc -l ~/.dsh/usage-analytics/events.jsonl
   ```

2. **考虑归档旧数据**：
   ```bash
   # 备份
   cp ~/.dsh/usage-analytics/events.jsonl ~/backup-events-$(date +%Y%m%d).jsonl
   
   # 只保留最近 30 天（需自行实现日期过滤）
   # 或直接删除重建
   rm ~/.dsh/usage-analytics/events.jsonl
   ```

3. **重建统计**：
   ```bash
   curl -X POST http://127.0.0.1:3080/usage-analytics/rebuild
   ```

---

## 故障排查

### 插件未出现在侧边栏

**检查**：
1. 插件是否成功注入？
   ```javascript
   ctx.dev_plugin_status()
   ```

2. 客户端是否加载？
   - 打开浏览器开发者工具 Console
   - 查找 `[dsh-usage-analytics]` 相关日志

3. 刷新浏览器页面

### API 返回空数据

**检查**：
1. 事件文件是否存在？
   ```bash
   ls -lh ~/.dsh/usage-analytics/
   ```

2. 是否有历史 session？
   ```javascript
   await ctx.sessionQuery.listSessions()
   ```

3. 重建统计：
   ```bash
   curl -X POST http://127.0.0.1:3080/usage-analytics/rebuild
   ```

### 费用显示为 0

**原因**：缺少定价规则。

**解决**：添加对应供应商/模型的定价：
```bash
curl -X POST http://127.0.0.1:3080/usage-analytics/pricing \
  -H 'Content-Type: application/json' \
  -d '{
    "vendor": "deepseek-official",
    "modelPattern": "deepseek-v4-flash",
    "inputPerMillion": 1.0,
    "outputPerMillion": 2.0,
    "cacheReadPerMillion": 0.1
  }'
```

然后刷新页面。

### 浏览器 UI 无响应

**检查**：
1. API 是否正常？
   ```bash
   curl http://127.0.0.1:3080/usage-analytics/overview
   ```

2. 浏览器 Console 是否有错误？
3. 尝试热重载：
   ```bash
   npm run build
   # 然后热重载插件
   ```

---

## 数据备份

### 手动备份
```bash
# 备份整个数据目录
cp -r ~/.dsh/usage-analytics ~/backup-usage-analytics-$(date +%Y%m%d)

# 或只备份关键文件
cp ~/.dsh/usage-analytics/events.jsonl ~/events-backup.jsonl
cp ~/.dsh/usage-analytics/catalog.json ~/catalog-backup.json
```

### 定期备份（cron）
```bash
# 每天 2:00 备份
0 2 * * * cp -r ~/.dsh/usage-analytics ~/backups/usage-analytics-$(date +\%Y\%m\%d)
```

---

## 生产部署建议

### 1. 使用标准插件安装（非注入模式）

构建 tarball：
```bash
npm pack
```

产出：`dsh-external-dsh-usage-analytics-0.1.0.tgz`

安装到 profile：
```bash
# 将 tgz 复制到可访问路径
# 在 DSH 中安装（假设支持手动安装社区插件）
```

### 2. 配置定价表

首次部署后立即配置常用模型定价，避免费用显示为 0。

### 3. 设置数据保留策略

定期归档或清理旧事件日志，避免无限增长。

### 4. 监控性能

如果 API 响应时间超过 5 秒，考虑：
- 归档历史数据
- 迁移到 SQLite 后端（未来功能）
- 增加缓存层

---

## 安全建议

### 1. API 访问控制

当前 API 无认证，依赖 DSH webServer 的访问控制。

**建议**：仅在可信网络环境部署，或在 webServer 层添加认证。

### 2. 敏感数据

- **events.jsonl**：可能包含 session cwd、模型名称等元数据
- **catalog.json**：包含定价信息（可能是商业敏感）

**建议**：设置适当文件权限：
```bash
chmod 600 ~/.dsh/usage-analytics/*
```

### 3. CSV 导出

CSV 导出包含完整用量数据，避免泄露给未授权用户。

---

## 版本升级

### 从 v0.1.0 升级（未来版本）

1. 备份当前数据
2. 卸载旧版本
3. 安装新版本
4. 新版本会自动检测并升级数据格式（通过 envelope `VERSION` 字段）

---

## 性能基准

### 测试环境
- **系统**：macOS（Apple Silicon）
- **DSH 版本**：最新
- **数据集**：3037 条调用，2.9 亿 token

### 基准结果

| 操作 | 耗时 | 说明 |
|------|------|------|
| 冷启动（历史回填） | ~2s | 扫描所有 session |
| 实时事件处理 | <1ms | 单条事件 append |
| Overview API | 0.38s | 含多维聚合 |
| Timeseries API | 0.09s | 53 周热力图 |
| Heatmap API | 0.08s | GitHub 风格 |
| Hierarchy API | 1.4s | 完整树展开 |
| CSV 导出 | 0.5s | 全量数据 |
| Rebuild | ~2s | 清空 + 回填 |

---

## 许可与支持

**许可**：MIT（假设）  
**作者**：DSH Usage Analytics Team  
**仓库**：`/Users/madison/Downloads/dsh-usage-analytics`

**问题反馈**：
- 开发者工具：`dev_plugin_status()`
- 日志位置：`~/.dsh/usage-analytics/`
- 系统日志：DSH 主进程日志

---

**部署状态**：✅ 就绪  
**最后更新**：2026-08-19
