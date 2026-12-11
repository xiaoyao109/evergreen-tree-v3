# Evergreen Nocturne V7 最终交付说明

## 0. 先说结论

V7 预览地址：

```text
https://xiaoyao109.github.io/evergreen-tree-v6/v7/
```

V6 线上版本仍在原地址，没有被覆盖：

```text
https://xiaoyao109.github.io/evergreen-tree-v6/
```

本轮完成了三件事：

1. 把“手机第一眼看到不完整树冠”的 P0，从“靠运气等纹理”改成“关键纹理有结果或回退、首帧真正画出来才移除遮罩”。两张叶片纹理同时失败时，树冠仍然完整，不再只剩树干和灯泡。
2. 把点星彩蛋重构成五幕魔法：星尘汇聚、星光绽放、螺旋光带沿树冠流动、灯饰按高度依次点亮、照片沿丝带逐张显形、余韵收束。
3. 补齐了独立预览、离线单文件、根因报告、测试矩阵、性能数据、对比图和带声音录屏。

必须明确：**本轮没有真实手机、iPhone Safari、Android Chrome、微信内置浏览器的真机验证**。所有移动端结论来自 Playwright 移动仿真和故障注入，不能冒充真机。用户那台手机上的具体触发原因，仍需用预览地址和诊断字段复测。

## 1. 基线与版本

- V6 基线：`v6-preview` 标签，commit `22bf7b4`。
- V7 分支：`v7`，从 `v6-preview` 独立创建。
- V7 版本号：`7.0.0`。
- V6 线上根目录未改；V7 只新增在 gh-pages 的 `v7/` 子目录。
- V6 标签、V6 线上地址、V6 交付包都保留，可随时回滚。

V7 没有做全局美术重构。V6 的圣诞树、森林、木屋、雪地、礼物、灯饰、双场景 BGM、12 张照片丝带、照片焦点、连续浏览和隐藏信件都保留。

## 2. 手机树叶异常：根因和修复

### 2.1 复现到的事实

在 390 × 844、DPR 2、移动触控仿真下，对 V6 的 `fir-tuft-a.png`、`fir-tuft-b.png` 做请求拦截：

- 两张都延迟：`ready=true` 时树冠不完整，延迟后才补齐。
- 只让 A 失败：整棵树共用 B 纹理，树冠仍完整。
- 两张同时失败：`ready=true`，加载遮罩正常移除，画面只剩深色圆锥核心、枝干和灯泡，`app.errors` 为空。

证据：

- `reports/v7-diagnosis/v6-mobile-diagnosis.json`
- `shots/v7/diag-v6-mobile-abort-both-ready.png`
- `shots/v7/diag-v6-mobile-abort-both-12s.png`

### 2.2 根因链

V6 的 `v5Tree.js` 用 `THREE.TextureLoader.load()` 异步加载两张各约 760 KB 的 PNG：

- 没有可等待的 Promise。
- 没有失败状态。
- 没有超时。
- 没有重试。
- 没有替代纹理。
- 纹理失败时材质仍按“没有贴图”渲染。

V6 的 `finishBoot()` 主要等待照片，不等待叶片纹理，也不确认主场景已经画出完整树冠。加载遮罩因此会在树冠还没准备好时被移除。

这不是“桌面 Chrome 通过”能否定的问题。桌面 GPU、热缓存、较快网络会让纹理在遮罩消失前完成，真实手机更容易暴露这条时序缺陷。

### 2.3 V7 的修复

- 新增 `src/core/AssetManager.js`：关键纹理有成功、失败、超时、有限重试、状态记录和回退纹理；成功后调用 `renderer.initTexture()` 走一次 GPU 上传。
- 新增 `src/core/BootManager.js`：只负责阶段进度和带超时等待，不再用固定 sleep 假装资源完成。
- 新增 `src/core/RenderHealth.js`：记录纹理失败、Shader 错误、上下文丢失/恢复、首帧、窗口错误和未处理 Promise。
- `v5Tree.js` 先用 Canvas 生成的绿色回退纹理建材质，保证树冠从第一帧就是完整的；真实纹理到达后再替换。
- 两张都失败时使用两套绿色调回退纹理；只有一张成功时两侧共用成功纹理。
- `App.js` 的首屏等待链改为：树冠纹理有结果（成功或回退）→ 首屏 Shader 编译有结果（完成或超时）→ 主场景至少真实绘制一帧。
- 照片缩略图移出首屏关键路径，使用构建时配置的宽高比先建照片丝带。
- 移动端默认低画质，避免中高画质 Shader 编译和 Bloom 把首屏拖长。
- 缩略图失败时自动退回原图，原图也失败才标记相框失败，不让整条丝带卡住。
- WebGL 上下文丢失时显示恢复遮罩；短时间未恢复则进入静态贺卡，不再停留在白色画布。

### 2.4 修复后的验证

移动端故障注入，`reports/v7-audit/v7-mobile-audit.json`：

- 正常低画质：约 3.2 秒 ready，树冠完整。
- A 延迟 5 秒、B 延迟 10 秒：约 8.8 秒 ready，期间有回退纹理，树冠完整。
- 单张 A 404：约 3.7 秒 ready，使用 B 纹理，树冠完整。
- 两张同时 404：约 3.7 秒 ready，使用两套绿色回退纹理，树冠完整，无裸露树干。
- 强制中画质：约 13.9 秒 ready，主要耗时在 sky 组 Shader 编译；这是 headless ANGLE 数据，不是真机数据。

对应证据：

- `shots/v7/audit/leaf-a-404-8s.png`
- `shots/v7/audit/leaf-both-404-8s.png`
- `shots/v7/audit/slow-leaf-a5-b10-8s.png`
- `shots/v7/audit/low-quality-8s.png`
- `shots/v7/audit/normal-medium-8s.png`

## 3. 首屏资源与加载

首屏关键资源：

- 两张主要叶片纹理。
- 树体几何、树干、树枝。
- 圣诞灯饰。
- 树顶星星。
- 雪地、木屋、森林的主材质。
- 首屏所需 Shader。

非首屏资源：

- 照片缩略图。
- 高清原图。
- 回忆 BGM。
- 非关键环境细节。
- 魔法彩蛋专用资源。
- 隐藏信件装饰。

加载遮罩只在关键资源有结果、首屏 Shader 有结果、主场景至少绘制一帧后移除。不是固定等待时间，也不是只看照片进度。

加载层使用 V7 真实渲染的 `loading-poster.webp`，午夜蓝黑背景、暖金色呼吸星、克制的祝福和真实进度文案。首屏海报淡出时，直播 UI 在 `body.is-booting` 期间隐藏，避免“海报标题 + 直播标题”双层文字。

证据：

- `shots/v7/loading/loading-400ms.png`
- `shots/v7/loading/loading-1200ms.png`
- `shots/v7/loading/loading-2600ms.png`
- `shots/v7/loading/first-screen-ready.png`

## 4. 分层降级

### 高品质 3D

保留 V6 完整视觉效果和 V7 五幕魔法。适合桌面和较强移动 GPU。

### 轻量 3D

移动端默认低画质：

- 关闭 Bloom 后期链。
- 降低粒子和光带细节。
- 降低环境贴图与阴影复杂度。
- 保留完整饱满的树冠、清晰可见的圣诞灯泡、树顶星星、森林、木屋、雪地、自然飘雪、12 张照片、两首 BGM、星星彩蛋和信件。
- 没有通过删除树叶、关闭关键灯饰或隐藏环境来换性能。

### 静态贺卡

WebGL 无法稳定运行时，使用 V7 真实渲染的高保真场景图 `fallback-scene.webp`。保留：

- 圣诞 BGM。
- 点击星星的轻量魔法动画。
- 回忆 BGM 切换。
- 完整照片相册。
- 隐藏信件。
- 个性化祝福。

证据：

- `shots/v7/v7-fallback-card.png`
- `shots/v7/v7-fallback-magic.png`
- `shots/v7/v7-fallback-album.png`
- `shots/v7/audit/context-fallback.png`

## 5. 五幕魔法动画

### 第一幕：星光觉醒，约 0—0.62 秒

- 点星立即进入 `charge`，星星呼吸式收紧。
- 金色星尘向星星汇聚。
- 星芒逐渐增强。
- 播放细腻的魔法钟声。
- 圣诞 BGM 开始向回忆 BGM 交叉淡化。

### 第二幕：魔法绽放，约 0.55—1.5 秒

- 多方向金色星芒。
- 多层柔和扩散光环。
- 有空间深度的星尘爆发。
- 少量带拖尾的流星状粒子。
- 短暂暖金色环境补光。
- 避免全屏纯白闪烁、频繁高亮和过强镜头震动。

### 第三幕：魔法沿树体流动，约 1.28—3.36 秒

- 三条沿树冠轮廓的螺旋光带，使用 `CatmullRomCurve3` + `TubeGeometry` + 自定义流光 Shader。
- 光带轨迹按树冠真实轮廓调整，不穿过树干，不大面积埋进树冠。
- `tree.setWave()` 和 `decor.setWave()` 是真实实现，不是空状态变量。
- 光流经过某个高度时，对应灯泡依次增强、附近枝叶产生轻微暖光、装饰球出现细腻金色反射、少量星尘沿枝条飘散。
- 形成“光流经过—灯泡变亮—枝叶回暖”的可见因果关系。

### 第四幕：回忆显形，约 2.15 秒起

- 魔法光带逐渐演化为照片丝带。
- 每张照片先出现金色轮廓，再有细小星尘向照片区域汇聚，相框逐渐显形，图片从低透明度过渡到清晰，边缘残余星尘向外消散。
- 照片出现与光带具有连续关系，不是普通网页卡片突然弹出。
- 时间线按实际照片数量和资源状态决定结束时间，不会在最后几张还没显现时提前进入 open。

### 第五幕：魔法余韵，约 4.7 秒起

- 爆发粒子和光环逐渐消散。
- 少量金色星尘沿丝带缓慢移动。
- 树灯稳定在温暖状态。
- 回忆 BGM 成为主旋律。
- 祝福语自然出现，进入可自由旋转、点击照片的稳定观赏状态。

核心时间线：

- `MagicFlow`：charge 0—0.62 秒；burst 0.55 秒起；flow 1.28—3.36 秒；afterglow 4.7 秒起；duration 6.9 秒。
- `EasterEgg`：`chargeEnd=0.62`、`burstAt=0.55`、`cascadeStart=1.32`、`cascadeLength=1.82`、`revealDelay=2.15`、`eggPanelAt=4.05`、`done=max(5.8, 2.15 + ribbonTiming.done + 0.35)`、`closeLength=1.15`。

## 6. 魔法原型对比

本轮保留了两个真实运行过的原型，不是只画了概念图。

### 原型 A：早期爆发粒子 + 双光环 + 下行粒子

- 约 2.2 秒。
- 以星芒、两道光环和向下粒子为主。
- 优点：实现直接、性能低。
- 缺点：缺少光带沿树冠流动的连续叙事，灯饰和照片显形之间没有因果，容易像普通游戏技能特效。
- 证据：`shots/v7/magic/desktop-high-0_3s.png` 到 `desktop-high-7_2s.png`，以及 `shots/v7/magic/mobile-low-1_8s.png` 等。

### 原型 B：五幕光带叙事，当前采用

- 约 6.9 秒，按照片数量动态收束。
- 星尘汇聚 → 星光绽放 → 三条螺旋光带 → 灯饰高度传播 → 照片金框显形 → 余韵。
- 优点：有开始、高潮、收束；光带轨迹符合树冠轮廓；灯饰、树叶、照片之间有清晰的因果；照片显形与光带连续。
- 代价：Draw Calls 和透明物体更多，因此按高、中、低画质分别降级；低画质仍保留完整五幕，不只做淡入淡出。
- 证据：`shots/v7/magic-stages/01-charge.png` 到 `08-open.png`。

选择 B 的原因不是“粒子更多”，而是 B 的视觉事件有先后关系：光带经过哪里，哪里的灯才亮；光带走到照片位置，照片才显形。A 的粒子和照片之间没有这种关系。

## 7. 音乐与交互

- 保留 `christmas-nocturne.m4a` 和 `memory-nocturne.m4a`。
- 初始播放圣诞音乐，回忆展开后播放温柔回忆音乐。
- `MusicManager` 改为 32 点等功率 `setValueCurveAtTime` 交叉淡化，不再用线性音量假装等功率。
- 回忆音轨延迟加载时，不突然停止圣诞音乐，不出现长时间静音；视觉动画独立进行，音轨准备完成后自然交叉淡化。
- 新增星尘汇聚、星星绽放、柔和魔法流动、照片显形、最终温馨收束音效，音量克制，不覆盖 BGM。
- 连续查看照片和阅读信件时保持回忆 BGM。
- 快速重复触发、静音、页面后台和音频解码失败时有状态保护；本轮已测快速重复点星和回忆音轨延迟。

## 8. 测试结果

### 单元测试

`npm test`：21 项全部通过。

### 桌面生产冒烟

- 真实 GPU：RTX 5060 Laptop，ANGLE D3D11。
- drawCalls 183，triangles 832,025，points 4,839，textures 43，programs 118。
- `firstFrameAt` 历史最好约 7.8 秒，最新一轮约 13.3 秒。差异来自 Shader 缓存、后台负载和 ANGLE 编译波动，不是固定值。
- 照片焦点 800 × 1000 正常，`errors=[]`。

### 移动端仿真

- 低画质：约 3.2 秒 ready，drawCalls 151，triangles 619,922，programs 84。
- 强制中画质：约 13.9 秒 ready。
- 慢叶片 A5/B10：约 8.8 秒 ready。
- 单 A 404：约 3.7 秒 ready。
- 双 404：约 3.7 秒 ready，完整树冠。
- 方向切换：390 × 844 ↔ 844 × 390，尺寸和 DPR 正常，`errors=[]`。

### 故障注入

`reports/v7-faults.json`：

- 强制 Shader 编译失败（`?shaderfail=1`，应用层注入）：ready，加载遮罩移除，树冠完整，记录 `shader-compile-error`，`errors=[]`。
- 回忆音轨延迟 6 秒：视觉动画正常，音乐进入回忆场景，`errors=[]`。
- 第一张缩略图失败：自动回退原图，12 张照片加载完成，无崩溃。
- 魔法期间 120 毫秒内快速重复点星：最终 `act=open`，音乐进入回忆场景，`errors=[]`。

### 子路径部署

- 本地 `http://127.0.0.1:4180/v7/`：海报 `/v7/loading-poster.webp`，无 4xx，两张叶片纹理非 fallback，720 × 720，complete。
- 公开 `https://xiaoyao109.github.io/evergreen-tree-v6/v7/`：HTTP 200，`ready=true`，quality 3，两张叶片纹理非 fallback，`errors=[]`，无 4xx。
- 公开预览移动视口截图：`shots/v7/audit/public-preview-mobile.png`。

## 9. 真实性能数据

只记录实际测到的数据，不把仿真写成真机。

- 桌面 high：drawCalls 183，triangles 832,025，programs 118；`firstFrameAt` 约 7.8—13.3 秒。
- 移动仿真 low：drawCalls 151，triangles 619,922，programs 84；ready 约 3.2 秒。
- 移动仿真 medium：ready 约 13.9 秒，主要瓶颈是 sky 组 Shader 编译。
- 移动仿真慢叶片：ready 约 8.8 秒。
- 移动仿真双 404：ready 约 3.7 秒，树冠完整。
- 桌面录屏：1280 × 800，H.264 + AAC 48 kHz 立体声。
- 移动录屏：390 × 844，H.264 + AAC 48 kHz 立体声。

没有真机 GPU、真机内存、真机帧率数据。不能把 Playwright 的 drawCalls 当作手机帧率。

## 10. 截图与录屏

### 首屏

- `docs/images/v6-v7-sealed.png`：V6/V7 同机位封印态对比。
- `docs/images/v6-v7-open.png`：V6/V7 同机位展开态对比。
- `docs/images/v7-desktop-sealed.png`
- `docs/images/v7-desktop-open.png`
- `docs/images/v7-mobile-sealed.png`
- `docs/images/v7-mobile-open.png`
- `shots/v7/loading/loading-1200ms.png`
- `shots/v7/loading/first-screen-ready.png`
- `shots/v7/audit/public-preview-mobile.png`

### 故障与降级

- `shots/v7/audit/leaf-both-404-8s.png`
- `shots/v7/audit/leaf-a-404-8s.png`
- `shots/v7/audit/slow-leaf-a5-b10-8s.png`
- `shots/v7/audit/low-quality-8s.png`
- `shots/v7/audit/normal-medium-8s.png`
- `shots/v7/audit/context-recovering.png`
- `shots/v7/audit/context-fallback.png`
- `shots/v7/audit/shaderfail.png`
- `shots/v7/v7-fallback-card.png`
- `shots/v7/v7-fallback-album.png`
- `shots/v7/audit/standalone-ready.png`
- `shots/v7/audit/standalone-magic.png`

### 五幕魔法

- `shots/v7/magic-stages/01-charge.png`：星尘汇聚。
- `shots/v7/magic-stages/02-burst.png`：星光爆发。
- `shots/v7/magic-stages/03-flow-start.png`：光带起始、金色光环。
- `shots/v7/magic-stages/04-flow-mid.png`：树冠暖金、螺旋光带。
- `shots/v7/magic-stages/05-first-photo.png`：第一张照片显形。
- `shots/v7/magic-stages/06-photos.png`：多张照片半透明显形。
- `shots/v7/magic-stages/07-last-photo.png`：最后照片仍在显形。
- `shots/v7/magic-stages/08-open.png`：稳定观赏态、照片清晰、丝带回到酒红。

### 录屏

- 最终构建：`index-XixGcV2o.js`，829,556 字节；部署 commit `a8c269f`。
- 桌面完整版：`shots/demo/v7-desktop-magic-demo.mp4`，39.71 秒，15,133,607 字节，1280 × 800，H.264 + AAC。
- 桌面观赏版：`shots/demo/v7-desktop-magic-highlight.mp4`，25.84 秒，14,147,915 字节，从封印态开始，保留真实连续画面和声音。
- 移动完整版：`shots/demo/v7-mobile-magic-demo.mp4`，33.29 秒，5,177,634 字节，390 × 844，H.264 + AAC；音频按实际视频起点重新对齐。
- 移动观赏版：`shots/demo/v7-mobile-magic-highlight.mp4`，24.52 秒，4,924,800 字节。
- 联系表：`shots/demo/v7-desktop-final-contact.png`、`shots/demo/v7-mobile-final-contact.png`。

录屏使用真实页面 `captureStream()` 接入 WebAudio，不是后期贴 BGM。移动端重新录制后改为用墙钟差值对齐音频起点，避免旧版“树顶亮度跳变”被照片焦点高光误导。

## 11. 未验证与已知限制

- 真实手机、iPhone Safari、Android Chrome、微信内置浏览器：未验证。
- 低端移动 GPU、高 DPR 真机、真实 4G/5G 弱网、冷缓存/热缓存、页面切后台、锁屏：未验证。
- headless Chromium 的 `restoreContext()` 没有触发 `webglcontextrestored`，只验证了“3.2 秒未恢复则进入静态贺卡”；真实 Safari/Chrome 是否能恢复上下文未知。
- `?shaderfail=1` 是应用层注入的编译失败，不是真实 GLSL 链接错误；它验证的是失败路径，不证明所有 GPU Shader 都兼容。
- 12 张照片仍是 V5 场景占位图，不是真实双人合照；用户没有提供真实照片。
- 桌面 high 的 `firstFrameAt` 有 7.8—13.3 秒波动；移动 medium 约 13.9 秒，主要瓶颈是 sky Shader 编译。默认移动 low 约 3.2 秒。
- 录屏是桌面 Chrome 和 Chromium 移动仿真，不是 iPhone/Android 真机录屏。
- 没有做正式的主观听音测试、响度计测试和真实设备音频中断测试。

## 12. 文件位置

- 源码：`C:\Users\Lenovo\Doubao\chats\2026-12-08\new-chat\evergreen-tree-v3`
- 分支：`v7`
- V6 基线：`v6-preview` / `22bf7b4`
- 生产构建：`dist/`
- 离线单文件：`standalone-v7.html`（约 12.70 MB）
- 报告：`reports/v7-final-report.md`、`reports/v7-root-cause.md`、`reports/v7-device-matrix.md`
- 预览：`https://xiaoyao109.github.io/evergreen-tree-v6/v7/`

## 13. 回滚

V6 线上根目录没有被改动。需要回到 V6 时：

```bash
git checkout v6
# 或从标签恢复
git checkout v6-preview
```

V7 预览只占 gh-pages 的 `v7/` 子目录。删除预览：

```bash
git worktree add --detach gh-pages-rollback v6proxy/gh-pages
cd gh-pages-rollback
git rm -r v7
git commit -m "remove V7 preview"
git push v6proxy HEAD:gh-pages
```

V6 的 `v6-preview` 标签和线上地址始终保留。
