# V9.3 部署与回滚指南

## 一、当前部署事实

- 源码工程：`C:\Users\Lenovo\Doubao\chats\2026-12-08\new-chat\evergreen-tree-v3`
- 部署工作区：`C:\Users\Lenovo\Doubao\chats\2026-12-08\new-chat\gh-pages-v7`
- 部署分支：`deploy-v8-20261212`
- 远程：`v6`，推送目标 `gh-pages`
- V9.2 公网：`https://xiaoyao109.github.io/evergreen-tree-v6/v9.2/`
- V9.2 兼容入口：`/v9.2/lite.html`、`/v9.2/stationery.html`、`/v9.2/diag.html`、`/v9.2/standalone.html`
- V9.2 部署 commit：`ec34cab`
- V9.3 已部署：`https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/`，部署 commit `1505bd6`。
- V9.3 兼容入口：`/v9.3/lite.html`、`/v9.3/stationery.html`、`/v9.3/diag.html`、`/v9.3/standalone.html`。
- V9.3 源码 commit `6f1947d`，标签 `v9.3`；发布文档封版标签 `v9.3-final`。

## 二、V9.3 部署步骤（已执行，保留用于复现）

在源码工程完成最终构建后：

1. 确认 `dist/` 为 V9.3 生产构建，`dist-standalone/` 为 V9.3 独立版。
2. 在 `gh-pages-v7` 创建 `v9.3/` 目录，复制 `dist/` 内容，保留 `lite.html`、`stationery.html`、`diag.html`、`standalone.html`。
3. 确认 `v9.2/` 原目录不被覆盖；V9.3 与 V9.2 并存。
4. 在部署仓库执行 `git status`，只提交 `v9.3/` 与必要的索引页变更。
5. 提交信息建议：`deploy(v9.3): final audit preview`。
6. 推送：`git push v6 HEAD:gh-pages`。
7. 等待 GitHub Pages 构建完成，再访问：
   - `https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/`
   - `https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/lite.html`
   - `https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/stationery.html`
   - `https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/standalone.html`
8. 每个地址至少验证 HTTP 200、主 JS 加载、首屏 `READY_3D`、手机 viewport 无横向溢出。

## 三、回滚触发条件

出现以下任一情况立即回滚到 V9.2：

- V9.3 首页 404、白屏、主 JS 加载失败。
- 手机微信打开白屏或持续严重卡顿。
- 首屏树叶缺失、树冠大面积空洞。
- 灯光严重过曝或高频闪烁。
- 漂浮雪块、明显穿模、石阶缺失。
- 照片、音乐、魔法、信件任一核心路径不可用。
- 私有内容被未授权公开。
- 部署后无法在 10 分钟内恢复。

## 四、快速回滚

### 方案 A：保留 V9.2 路径，撤下 V9.3 入口

1. 如果首页索引已指向 V9.3，把索引改回 V9.2。
2. 不删除 `v9.2/`。
3. 提交并推送 `gh-pages`。
4. 验证 V9.2 所有入口 200。

这是最低风险方案，适合正式分享已经开始的情况。

### 方案 B：Git 回退部署提交

1. 在 `gh-pages-v7` 执行 `git log --oneline -5`，找到 V9.3 部署提交。
2. 执行 `git revert <commit>`，不要 `reset --hard` 覆盖其他人的提交。
3. `git push v6 HEAD:gh-pages`。
4. 验证 V9.2 仍是可用版本。

### 方案 C：本地预览回退

如果只是本地演示：

1. 停止本地服务。
2. 切回 `v9.2` 标签或 `4ef6310`。
3. 重新 `npm ci && npm run build`。
4. 打开 V9.2 构建。

## 五、回滚后的检查

- V9.2 首页、lite、stationery、diag、standalone 全部 200。
- V9.2 桌面/手机截图与 V9.2 发布时一致。
- 没有残留 V9.3 的缓存索引；必要时在页面加版本查询参数。
- 通知用户当前为 V9.2，V9.3 暂停发布。
- 记录回滚原因、时间、提交号、验证人。

## 六、不要做的事

- 不要删除 `v9.2/` 作为“清理”。
- 不要用 `git push --force` 覆盖 `gh-pages`。
- 不要在没有备份的情况下重建部署目录。
- 不要把 V9.3 的失败归因于“用户手机问题”而不回滚。
- 不要在回滚后继续宣称 V9.3 已发布。

## 七、备份

部署前至少保留：

- V9.2 部署目录完整副本。
- V9.2 公网截图与 `reports/v9.2-report.md`。
- 当前 `gh-pages` 分支 commit hash。
- V9.3 源码分支与构建产物 zip。

回滚不是失败，是正式发布流程的一部分。用户能打开一个稳定的 V9.2，比打开一个坏掉的 V9.3 更重要。

## 八、2026-12-14 实际部署记录

- 部署 commit：`1505bd6`。
- 部署分支：`deploy-v8-20261212` 推送至 `v6` 的 `gh-pages`。
- V9.3 预览：`https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/`
- lite：`https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/lite.html`
- stationery：`https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/stationery.html`
- diag：`https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/diag.html`
- standalone：`https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/standalone.html`（HEAD 200，14,513,072 bytes）
- 回滚：V9.2 仍在 `https://xiaoyao109.github.io/evergreen-tree-v6/v9.2/`，无需删除 V9.3 即可切回。
- 注意：V9.3 首页/手机端公网冷加载存在 `READY_DEGRADED_3D` 风险（桌面森林纹理 fallback），正式发布前应先修复 D-16 或明确告知用户这是预览。
