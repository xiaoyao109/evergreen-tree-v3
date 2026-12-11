# V6 手机端树叶异常：根因分析与复现记录

## 结论先说

V6 的树叶问题不是“树冠模型没有创建”，而是**关键叶片纹理的加载没有被纳入首屏就绪条件**。当两张叶片纹理在真实手机上加载慢、失败、解码失败或被系统回收时，V6 仍然会移除加载遮罩并进入可交互状态，于是第一眼只剩下深色圆锥核心、枝干和灯泡。

本轮在移动端视口、DPR 2、触控环境下，用请求拦截复现了这条故障链：

- 两张叶片纹理都延迟：`ready=true` 时树冠不完整，过一段时间纹理到达后才补齐。
- 单张 A 失败：整棵树退回共用 B 纹理，树冠仍完整。
- 两张同时失败：`ready=true`，加载遮罩正常移除，画面只剩树干、核心和灯泡，`app.errors` 为空。

因此可以确认：**V6 缺少关键纹理的失败状态、首屏等待、超时重试和替代材质**，这是一个真实的 P0 缺陷。它是否就是用户手机上唯一触发原因，还需要真机日志确认；Shader 编译、显存压力、WebGL 上下文丢失等因素不能仅凭现有证据排除。

## 复现方法

工具：`tools/v7-diag-v6.mjs`

环境：

- Chromium 移动端仿真，390 × 844，DPR 2，`isMobile`、`hasTouch`
- 本地 V6 生产构建，固定相机
- 对 `fir-tuft-a.png`、`fir-tuft-b.png` 做请求延迟或 abort

四个场景：

1. 正常加载。
2. A 延迟 5 秒、B 延迟 10 秒。
3. 只让 A 返回失败。
4. A、B 同时失败。

每个场景在 `ready` 瞬间和 12 秒后各截一张图，并记录 `treeTextures`、`app.errors`、加载遮罩状态。

证据文件：

- `reports/v7-diagnosis/v6-mobile-diagnosis.json`
- `shots/v7/diag-v6-mobile-normal-ready.png`
- `shots/v7/diag-v6-mobile-normal-12s.png`
- `shots/v7/diag-v6-mobile-delay-a5-b10-ready.png`
- `shots/v7/diag-v6-mobile-delay-a5-b10-12s.png`
- `shots/v7/diag-v6-mobile-abort-a-ready.png`
- `shots/v7/diag-v6-mobile-abort-both-ready.png`
- `shots/v7/diag-v6-mobile-abort-both-12s.png`

## 关键代码原因

V6 的 `src/world/v5Tree.js` 直接用 `THREE.TextureLoader.load()` 异步取两张约 760 KB 的 PNG：

- 没有返回可等待的 Promise。
- 没有失败回调状态。
- 没有超时。
- 没有重试。
- 没有替代纹理。
- 材质先创建，纹理后到；纹理失败时材质仍按“没有贴图”渲染。

V6 的 `src/App.js` 中，`finishBoot()` 主要等待照片清单和缩略图，不等待叶片纹理，也不确认主场景已经画出完整树冠。加载遮罩因此会在树冠还没准备好时被移除。

这不是“桌面 Chrome 能通过”就能否定的问题：桌面 GPU、热缓存和较快网络会让纹理在遮罩消失前完成，真实手机更容易把这条时序缺陷暴露出来。

## V7 的修复策略

1. 新增 `src/core/AssetManager.js`：关键纹理有成功、失败、超时、有限重试、状态记录和回退纹理；成功后调用 `renderer.initTexture()` 走一次 GPU 上传。
2. `src/world/v5Tree.js` 先用 Canvas 生成的绿色回退纹理建材质，保证树冠从第一帧就是完整的；真实纹理到达后再替换。
3. 两张都失败时使用两套绿色调回退纹理；只有一张成功时两侧共用成功纹理。
4. `src/App.js` 的首屏等待链改为：树冠纹理有结果（成功或回退）→ 首屏 Shader 编译有结果（完成或超时）→ 主场景至少真实绘制一帧。
5. 照片缩略图移出首屏关键路径，使用构建时配置的宽高比先建照片丝带。
6. 移动端默认低画质，避免中高画质 Shader 编译和 Bloom 把首屏拖长。
7. WebGL 上下文丢失时显示恢复遮罩；短时间未恢复则进入静态贺卡，不再停留在白色画布。

## 验证结果

移动端故障注入，`reports/v7-audit/v7-mobile-audit.json`：

- 正常低画质：约 3.2 秒 ready，树冠完整。
- A 延迟 5 秒、B 延迟 10 秒：约 8.8 秒 ready，期间有回退纹理，树冠完整。
- 单张 A 404：约 3.7 秒 ready，使用 B 纹理，树冠完整。
- 两张同时 404：约 3.7 秒 ready，使用两套绿色回退纹理，树冠完整，无裸露树干。
- 强制中画质：约 13.9 秒 ready，主要耗时在 sky 组 Shader 编译；这是 headless ANGLE 数据，不是真机数据。

对应截图：

- `shots/v7/audit/leaf-a-404-8s.png`
- `shots/v7/audit/leaf-both-404-8s.png`
- `shots/v7/audit/slow-leaf-a5-b10-8s.png`
- `shots/v7/audit/low-quality-8s.png`
- `shots/v7/audit/normal-medium-8s.png`

## 仍需真机确认的部分

当前环境没有 iPhone Safari、Android Chrome、微信内置浏览器和低端移动 GPU 的真机。Playwright 移动仿真只能证明“请求失败时不再裸露树干”，不能证明用户那台手机的实际触发原因已经被完全消除。

V7 内置了可读取的诊断状态：

```js
window.__evergreen.stats()
```

其中包含：

- `assets.snapshot()`：每张关键纹理的状态、尝试次数、错误、耗时、是否回退。
- `health.snapshot()`：首帧、Shader 错误、纹理回退、上下文丢失与恢复、未处理错误。
- `treeTextures`：叶片纹理的尺寸、来源和 `fallback` 标记。
- `loading`、`bootPhases`：首屏阶段与加载遮罩状态。
- `errors`：应用层错误。

真机复测时，建议在手机浏览器地址后加 `?diag=1`（如果后续启用诊断面板），或直接用远程调试读取 `window.__evergreen.stats()`，重点看：

- `treeTextures[].fallback` 是否为 true。
- `assets.records[].status` 是否为 `fallback`。
- `health.events` 是否出现 `texture-error`、`shader-compile-error`、`context-lost`。
- `ready` 时 `loading.active` 是否已经为 false。

只有拿到这些真机字段，才能对“用户那台手机的具体根因”下最终结论。
