# 回滚方案

## 一、先确认要回滚什么

V3 是一个独立目录、独立 GitHub 仓库、独立 Pages 站点：

- 源码：`C:\Users\Lenovo\Doubao\chats\2026-12-08\new-chat\evergreen-tree-v3`
- 仓库：https://github.com/xiaoyao109/evergreen-tree-v3
- 预览：https://xiaoyao109.github.io/evergreen-tree-v3/

v29 原项目在 `evergreen-tree`，版本 A 源码在 `vA-christmas-memory-tree`，两个目录都没有被 V3 修改。原来的线上地址也不是这个仓库。所以“回滚 V3”不会影响旧版本；最坏情况也只是这个独立预览站回到基线或下线。

## 二、最短路径：把 Pages 指回基线

基线提交是 `15bde41`，提交说明 `baseline: v29 (evergreen-tree) before V3 fusion`。它保留 v29 的完整行为。

```powershell
cd C:\Users\Lenovo\Doubao\chats\2026-12-08\new-chat\evergreen-tree-v3
git fetch origin
git checkout main
git reset --hard 15bde41
git push --force-with-lease origin main
```

推送后 GitHub Actions 会重新构建并部署，通常 1–2 分钟。打开 https://xiaoyao109.github.io/evergreen-tree-v3/ 确认首屏是 v29（照片从首屏就在丝带上），即回滚成功。

注意：`git reset --hard` 会丢弃本地未提交改动。执行前先 `git status`，把要保留的东西复制到 `docs/` 或另存。不要用 `git clean -fdx`，它会删掉 `shots/`、`standalone/` 这些未跟踪但重要的交付物。

## 三、只回滚视觉改动

如果只是某一版视觉不满意，不需要回到基线。最终版本会打标签 `v3-final`：

```powershell
git fetch --tags
git checkout v3-final
```

或者把 `main` 指回 `v3-final`：

```powershell
git checkout main
git reset --hard v3-final
git push --force-with-lease origin main
```

如果问题只出在一个模块，优先用 `git revert` 单个提交，而不是整站回退。这样保留其他修复：

```powershell
git log --oneline
git revert <有问题的提交>
git push origin main
```

## 四、直接下线独立站点

如果不想保留预览，可以在 GitHub 仓库：

Settings → Pages → Build and deployment → Source 选 `None`，保存。站点会在几十秒内变成 404。

或者用 API：

```powershell
$cred = "protocol=https`nhost=github.com`n" | git credential fill
$token = ($cred | Select-String '^password=').Line -replace '^password=', ''
Invoke-RestMethod -Method Delete -Uri 'https://api.github.com/repos/xiaoyao109/evergreen-tree-v3/pages' -Headers @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json' }
```

下线不影响源码仓库，也不影响 v29 与版本 A。

## 五、保留证据

回滚前先把这些复制到安全位置：

- `docs/`：五份文档。
- `shots/`：终版截图、录屏、对比图、`v3-audit.json`、`v3-final-stats.json`。
- `standalone/evergreen-tree-v3.html`：离线单文件。
- `dist/`：最后一次网页构建（可重建，但保留一份更稳）。

它们不在 git 跟踪里（`shots/`、`dist/` 被 `.gitignore` 忽略），只存在于本地。回滚前不复制，重装或清理后就没了。

## 六、回滚后的验证

基线版：

1. 打开预览，HTTP 200。
2. 首屏能看到照片（v29 行为）。
3. 控制台无红色报错。
4. 点星、焦点、关闭都能用。

V3 最终版：

1. 打开预览，HTTP 200。
2. 首屏 0 张照片，`window.__tree.stats().act === 'sealed'`。
3. 点星后 8 张照片，`act === 'open'`。
4. 焦点可进可出，控制台无报错。

## 七、不推荐的做法

- 不要直接改 `gh-pages` 分支上的构建产物。这个仓库用 Actions 部署，手改会被下一次构建覆盖。
- 不要删除仓库再重建。删除会丢 Actions 历史与 Pages 配置，回滚成本更高。
- 不要把 `evergreen-tree` 或 `vA-christmas-memory-tree` 当成回滚目标去改。它们是参考基线，不是 V3 的部署源。
- 不要在没备份 `shots/` 的情况下执行 `git clean -fdx`。

## 八、一句话

V3 出问题，最稳的是 `git push --force-with-lease origin 15bde41:main` 回到基线；只想退一版视觉，就回到 `v3-final` 标签；不想保留站点，就在 Settings → Pages 里关掉。三条路都不碰 v29 和版本 A。
