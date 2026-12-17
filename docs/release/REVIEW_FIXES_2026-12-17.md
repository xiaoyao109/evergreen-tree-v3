# Evergreen Nocturne V9.3 外部审查修复记录

修复日期：2026-12-17
审查对象：公开部署构建 `1505bd6`（V9.3 预览）
修复范围：仅针对外部审查确认的问题做修复与回归，不新增 3D 场景，不改变礼物内容
验证性质：本地真实浏览器（Chromium 仿真）回归；仍不等同于 iPhone Safari / Android / 微信真机验收

## 一、结论先行

外部审查提出的四类问题已全部在源码和公开构建中处理：

1. Lite 相册与信件弹窗现在会圈禁键盘焦点，焦点即使跑到背后的星星上，按 Esc 仍能关闭弹窗。
2. 照片加载失败会明确提示、保留配文和下一张，并给出「重新加载照片」；音乐加载失败按钮显示「音乐加载失败 · 重试」，点击后可以恢复播放。
3. 丝带读屏标签按真实照片数量生成（16 张样本显示「16 张回忆照片」），不再写死「十二张」。
4. 离线单文件 standalone 不再显示 `lite.html` / `diag.html` 死链，静态贺卡直接内置相册与信；Web 主站仍保留独立 Lite 入口。
5. WebGL 运行中丢失后退回静态贺卡时，照片查看器 z-index 40、信件 z-index 42，均真正盖过 z-index 30 的贺卡。
6. 独立诊断页拆成「页面可达 / 脚本加载 / 3D 首帧 / 发生降级」四项；拦截主脚本时不再误报全绿；诊断标题、版本号、下载文件名统一为 V9.3.0。
7. Lite 独立分享封面 `lite-share.webp` 已生成并接入 `og:image` / `twitter:image`；点星后只请求当前需要的回忆曲，不再预先拉取另一首音乐。
8. 森林贴图兜底保留，原有单测与回归测试全部通过。

仍然待做的正式交付阻塞项没有变化：真实 iPhone / Android / 微信冷启动、声音与触控未验收；真实照片与信件授权未收到；本轮只验证公开占位构建，不把公开 Pages 当作私密访问控制。

## 二、逐项修复

### 1. 弹窗焦点与 Esc

- 新增 `src/utils/modalFocus.js`：收集弹窗内真正可聚焦的元素（过滤 hidden / inert / aria-hidden / 不可见元素），Tab 在首尾循环，焦点在弹窗外时下一次 Tab 拉回。
- `PhotoViewer.js` 与 `Letter.js` 改为在 document 捕获阶段处理 Esc 与 Tab，焦点在 App 背部时 Esc 仍先交给弹窗。
- 信件按阶段切换 `paper.inert` 与 `envelope.inert`：信封阶段信纸不可聚焦，阅读阶段信封不可聚焦。
- 关闭弹窗时焦点回到打开前的触发元素，并检查该元素仍可见。

### 2. 资源失败反馈

- 照片查看器在相框内新增错误层与重新加载按钮：
  - 首图或缩略图失败：显示「这张照片暂时没有加载出来」，保留标题、日期、配文、计数与上一张/下一张。
  - 缩略图成功但高清图失败：显示软提示「高清照片没有加载完整」，继续展示缩略图。
  - 重试对非 data/blob 地址追加时间戳重新请求；切到下一张自动清除错误态。
- 错误层本身不拦截翻页按钮的点击，只有重试按钮接收点击。
- 音乐管理器 `enable()` 返回真实结果并在失败时记录 `state.error`，新增 `retry()`；Lite 与主站声音按钮失败时显示「音乐加载失败 · 重试」，点击后清理错误并重新播放。

### 3. 读屏标签跟随真实数量

- Lite 丝带渲染时动态写入 `aria-label="${photos.length} 张回忆照片"`，初始 HTML 不再写死「十二张回忆照片」。
- 用 16 张跨月模拟数据验证显示「16 张回忆照片」，恢复 12 张后显示「12 张回忆照片」。

### 4. 离线单文件与兜底

- 单文件构建注入 `window.__EVERGREEN_STANDALONE__ = true`。
- standalone 下静态贺卡、加载卡死兜底、12 秒兜底脚本与诊断面板均不再生成 `./lite.html`、`./diag.html` 或相对目录链接，改为「离线单文件 · 相册与信已内置」与 `?diag=1`。
- 主站（非 standalone）在 3D 丢失上下文退回贺卡时，照片查看器与信件层级高于贺卡。
- 森林贴图失败兜底逻辑保留并通过故障注入测试。

### 5. 诊断页与版本

- `vite.config.js` 从 `package.json` 读取版本，构建时注入 `__APP_VERSION__` 并替换 `diag.html` 版本占位符。
- 主站 `?diag=1` 面板与独立 `diag.html` 统一显示 `V9.3.0`，导出文件名统一为 `evergreen-v9.3.0-diag-*.json`。
- 独立诊断页先检查页面与主脚本，再用隐藏同源 iframe 实际等待 3D 首帧或降级信号（最多 30 秒），报告输出 `statusSummary`、`probe` 等结构化字段。

### 6. 分享封面与弱网

- 新增 `tools/generate-lite-share.mjs`，用真实渲染生成 1200×630 的 `public/lite-share.webp`；`lite.html` 增加 og / twitter 分享元信息。
- Lite 音乐改为只在当前曲目成功播放后延迟预取下一首；点星进入回忆场景只加载 `memory-nocturne`，不提前下载 `christmas-nocturne`。

## 三、本轮验证结果

| 项目 | 结果 |
| --- | --- |
| `npm test` | 34 / 34 通过 |
| `node tools/v9.3-review-fixes.mjs`（本轮新增审查回归） | 25 / 25 通过 |
| `npm run test:e2e` | 23 / 23 通过 |
| `npm run test:mobile` | 5 / 5 通过 |
| `npm run test:stationery` | 37 / 37 通过 |
| `npm run test:faults` | 8 / 8 通过 |
| `npm run test:standalone` | 11 项输出全部为 true |
| `npm run build` | 成功 |
| `npm run build:standalone` | 成功，standalone 13.84 MB，内联媒体 45 项 |

本轮新增证据：

- `reports/v9.3-review-fixes.json`：25 项检查的详细结果、状态摘要与音频请求记录。
- `shots/v9.3/review-fixes/`：照片失败提示、丢 WebGL 后相册、静态贺卡、诊断正常/主脚本被拦、standalone 离线无 WebGL、分享封面等截图。
- `shots/v9.3/share/lite-share-1200x630.png`：Lite 分享封面预览。

## 四、仍未关闭的事项

- 真机验收：iPhone Safari、Android Chrome、微信内置浏览器的冷启动、声音解锁、触控与弱网首图/首音等待时间，仍需真实设备确认。
- 源码重打包：本轮修改已写入当前源码并重新构建，但正式重新打包交付前仍应使用干净目录从源码复现。
- 正式内容与访问控制：公开构建只使用占位照片与模板信件；正式礼物不要把真实照片和信件直接替换进公开 GitHub Pages，隐藏链接和 noindex 都不是访问控制。
- 私密性：正式照片、姓名、信件内容的授权与投放范围仍需用户确认。