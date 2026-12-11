# V7 测试矩阵与设备覆盖

## 阅读说明

这份矩阵把“真实设备验证”和“桌面/移动仿真验证”分开写。Playwright 移动仿真不是真机，不能用来冒充 iPhone、Android 或微信内置浏览器。

## 已验证的环境

### 桌面 Chrome，真实 GPU

- 环境：Windows，Chrome，RTX 5060 Laptop，ANGLE D3D11。
- 视口：1280 × 800，DPR 1。
- 画质：high。
- 首屏：`ready` 后树冠完整，照片丝带、照片焦点、隐藏信件、两首 BGM 可用。
- 生产冒烟：drawCalls 183，triangles 832,025，points 4,839，textures 43，programs 118，firstFrameAt 约 7,837 ms。
- 结论：桌面端通过。

### 桌面 Chrome，生产构建子路径

- 地址：`http://127.0.0.1:4180/v7/`，模拟 GitHub Pages 的 `/v7/` 子目录。
- 结果：`loading-poster.webp` 请求为 `/v7/loading-poster.webp`，无 4xx；两张叶片纹理均非 fallback，720 × 720，complete；页面 `ready=true`。
- 结论：子路径部署通过。

### 移动端仿真，低画质

- 环境：Chromium 移动仿真，390 × 844，DPR 2，触控。
- 首屏：约 3.2 秒 `ready`，drawCalls 151，triangles 619,922，programs 84。
- 树冠：完整，叶片纹理非 fallback。
- 结论：仿真通过，待真机确认。

### 移动端仿真，故障注入

- A 延迟 5 秒、B 延迟 10 秒：约 8.8 秒 `ready`，树冠完整，至少一张纹理走回退。
- 单张 A 404：约 3.7 秒 `ready`，共用 B 纹理，树冠完整。
- 两张同时 404：约 3.7 秒 `ready`，两套绿色回退纹理，树冠完整，无裸露树干、无白树、无黑树。
- 缩略图失败：见 `reports/v7-faults.json`。
- 回忆音轨延迟：见 `reports/v7-faults.json`。
- Shader 编译失败注入：见 `reports/v7-faults.json`。
- 快速重复点星：见 `reports/v7-faults.json`。
- 结论：故障路径不崩、不无限等待，待真机确认。

### 移动端方向切换

- 390 × 844 → 844 × 390 → 390 × 844。
- 尺寸和 DPR 正常，`errors` 为空。
- 截图：`shots/v7/audit/landscape.png`、`shots/v7/audit/portrait-again.png`。
- 结论：仿真通过。

### WebGL 上下文丢失

- 用 `WEBGL_lose_context` 主动丢失上下文。
- 页面显示恢复遮罩“画面暂时中断，正在恢复这一夜的光”。
- headless Chromium 的 `restoreContext()` 没有触发 `webglcontextrestored`，`contextRestoredCount=0`；3.2 秒后自动进入静态贺卡。
- 静态贺卡中点星、相册、信件可用。
- 结论：丢失后的兜底通过；真实 Safari/Chrome 是否能恢复上下文仍未验证。

### 慢网与加载海报

- 移动端慢叶片场景：加载层保持到树冠有结果或超时，海报、呼吸进度条、真实进度文案可见。
- 加载层淡出后只保留一层标题，不再出现“海报标题 + 直播标题”的双层文字。
- 证据：`shots/v7/loading/loading-1200ms.png`、`shots/v7/loading/first-screen-ready.png`。
- 结论：仿真通过。

### 离线单文件

- 构建：`INLINE_PHOTOS=1 npm run build`，再由 `tools/build-standalone-v7.mjs` 内联 JS、CSS、海报、兜底场景和全部照片/BGM。
- 文件：`dist/standalone.html`，约 12.70 MB。
- `file://` 打开：`ready=true`，两张叶片纹理非 fallback、720 × 720、complete，`app.errors` 为空，点星后魔法动画正常。
- 证据：`shots/v7/audit/standalone-ready.png`、`shots/v7/audit/standalone-magic.png`。
- 结论：离线单文件通过。

## 未验证的环境

以下项目没有真实设备，明确标记为未完成，不用仿真结果替代：

- iPhone Safari，真实手机。
- Android Chrome，真实手机。
- 微信内置浏览器。
- 低端移动 GPU（如 Mali-G 系列、Adreno 6 系以下）。
- 高 DPR 真机（DPR 3 及以上）。
- 真实 4G/5G 弱网与冷缓存首次访问。
- 真实 CDN 缓存命中/失效。
- 手机横竖屏在真实 Safari 地址栏收缩下的布局变化。
- 页面切后台、锁屏、来电中断后的音频恢复。
- 真实设备上的 WebGL 上下文丢失与恢复。
- 真实设备上的 Shader 编译耗时和显存峰值。

## 复测入口

预览地址：

```text
https://xiaoyao109.github.io/evergreen-tree-v6/v7/
```

诊断状态：

```js
window.__evergreen.stats()
```

建议真机复测顺序：

1. 冷缓存首次打开，记录从点击链接到完整树冠出现的时间。
2. 看 `treeTextures` 是否 `fallback=false`，`health.events` 是否有 `texture-error`。
3. 点星，观察五幕魔法是否完整，记录是否卡顿、是否白屏。
4. 打开照片焦点，连续切换 3 张，检查宽高比和滑动。
5. 打开信件，滚动到底。
6. 切后台 10 秒再回来，检查 BGM 和画面是否恢复。
7. 横屏再竖屏，检查树冠和照片布局。
