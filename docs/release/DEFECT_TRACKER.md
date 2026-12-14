# V9.3 缺陷跟踪表

本表只记录本轮实际发现或复核过的缺陷。历史报告中标注“已修复”的项，不自动视为本轮通过。状态定义：已关闭 / 待验证 / 未关闭 / 外部阻塞 / 需用户确认。

## D-01 树冠局部过曝，灯光成白团

- 严重程度：P0
- 复现：桌面 1440×900，正常灯光状态，树冠中上部出现近白爆光团。
- 根因：`Decor` 光点尺寸与光晕强度过高，灯泡 emissive 与点光叠加，`PostFX` bloom 阈值过低，导致高光溢出。
- 修改：`src/world/Decor.js` 光点 32→24px、halo 1.35/0.13→1.12/0.085、core 0.46/0.55→0.40/0.36、灯泡 emissive 1.3→1.12/1.02、点光 3.3+1.3→2.35+0.9；`src/core/PostFX.js` level2 bloom 0.45→0.34、阈值 0.78→0.88、半径 0.7→0.62。
- 证据：`shots/v9.3/baseline-before/crown-lights-on.png` 与 `shots/v9.3/baseline/crown-lights-on.png`；`reports/v9.3-baseline.json`。
- 量化：树冠裁剪区近白像素 0.68%→0.38%，降幅 44%。
- 状态：已关闭（桌面 Chromium 验证）；真机待复测。

## D-02 路灯下雪面与木屋墙接近纯白

- 严重程度：P0
- 复现：路灯近景、门廊区域，地面与墙面被暖光洗白，细节丢失。
- 根因：路灯 PointLight 强度过高（6.0），glow/halo 叠加，地面暖光反射过强。
- 修改：`src/world/V5Environment.js` 路灯 6.0→2.8（手机 3.4→2.1，距离 10→9 / 7→6.8），glow 0.085→0.06、scale 0.55→0.42、halo 0.03→0.02；`Decor` groundWarm 0.78→0.7。
- 证据：`shots/v9.3/baseline/lantern-env-off.png`、`lantern-env-on.png`、`lantern-pool.png`。
- 量化：路灯下雪面近白像素 0.49%→0.08%，降幅 84%。
- 状态：已关闭（静态截图）；环境照明开关对照已生成，真机待复测。

## D-03 手机主场景树冠偏小、上方森林成黑色剪影

- 严重程度：P1
- 复现：390×844，默认机位树只占画面约 44%，上方近景森林是一堵黑墙。
- 根因：手机相机 baseRadius 24.6、fov 50，target 偏低；近景森林半径 31、数量 24、高度 7.6–12.6。
- 修改：`src/core/CameraRig.js` baseRadius 24.6→20.5、fov 50→46、target(-0.7,4.55)→(-0.55,4.8)；近景森林 radius 31→35、count 24→20、高度 6.6–10.8。
- 证据：`shots/v9.3/mobile-camera-test/` 四个变体；`shots/v9.3/baseline/mobile-full.png`。
- 状态：已关闭（Chromium 390×844）；真机待复测。

## D-04 照片数量被强制至少 12 张，缺少月份分组

- 严重程度：P0（用户明确要求每年一至两张、动态数量）
- 复现：不足 12 张时 `placeholderPhotos` 会补足；没有月份字段；查看器只显示序号。
- 根因：`photos.js` 使用 `Math.max(12, ...)`；`photoModel` 只按 order 排序。
- 修改：`src/content/photoModel.js` 新增 `MONTH_LABELS/monthOf/monthLabelOf/groupPhotosByMonth`，`normalizePhotoEntries` 增加 `month/monthLabel/year`，按 month 优先再 order 排序；`src/content/photos.js` 至少 1 张；`src/config.js` 12 条加 `month:12`；`PhotoViewer` 显示“十二月 · 04 / 12”。
- 证据：`reports/v9-e2e.json`、`shots/v9/e2e/main-mobile-photo.png`；单元测试新增月份/短相册用例。
- 状态：已关闭（仿真与自动化）；真实 1–12 月内容待用户提供。

## D-05 照片框厚白、偏灰绿，像 UI 占位框

- 严重程度：P1
- 复现：丝带展开近景，照片边框厚、发白，树影把纸面染成灰绿。
- 根因：多层白边尺寸过大、材质受环境光影响；缺少纸纤维与暖色衬纸。
- 修改：`src/world/Ribbon.js` 新增 512px 暖象牙纸纹；相纸改 `MeshBasicMaterial` 保留暖色；边框 0.044/0.05/0.074→0.034/0.038/0.062，照片内缩 0.088/0.124→0.068/0.100，纸衬 0.062/0.094→0.048/0.076；黄铜夹金属度 0.86→0.8，微 emissive。
- 证据：`shots/v9.3/photos/desktop-photo-paper-close.png`；V9.2 旧框在 `shots/v9.2/baseline/baseline-photo-close.png`。
- 状态：已关闭（近景）；完整查看器桌面截图待补。

## D-06 石阶雪沿过亮，像描白边

- 严重程度：P1
- 复现：石阶近景，每块石板边缘有粗白边，像贴片。
- 根因：雪沿 size 0.44、厚度 0.016、偏移 0.004，石板宽 0.52/0.48，比例过大。
- 修改：`src/world/StonePath.js` 石板 0.52/0.48→0.46/0.43，颜色明度 0.5→0.43；雪沿 0.44→0.30、厚度 0.016→0.012、偏移 0.004→0.002。
- 证据：`shots/v9.3/baseline/path.png`、`path-porch.png`。
- 状态：已关闭（近景）；个别石板偏暗，列入 P2 视觉优化。

## D-07 木屋屋顶雪与檐口几何偏粗

- 严重程度：P1
- 复现：木屋近景，屋顶雪分段少、檐口雪球有棱角、原木表面偏平。
- 根因：屋顶雪 box 分段 26×12、檐口球 15 个、segments 7,5、原木分段 9。
- 修改：`src/world/V5Environment.js` 屋顶雪 40×18、檐口球 19 个、segments 10,7、屋脊雪 11→13、原木 Cylinder 9→14。
- 证据：`shots/v9.3/baseline/cabin-material.png`、`cabin.png`、`cabin-decor.png`。
- 状态：已关闭（近景）；木屋仍偏“模型感”，列入 P1 待用户审美确认。

## D-08 信封折痕过锐、纸纤维不足

- 严重程度：P1
- 复现：信封正面折痕像硬线，纸面像 UI 卡片。
- 根因：`stationery.css` 折痕为窄线，纤维 opacity 0.38，缺少底边与微高光。
- 修改：`src/ui/stationery/stationery.css` 折痕改为 6–9px 柔和渐变、纤维 0.38→0.5、增加底边和微高光。
- 证据：`shots/v9.3/stationery/desktop-100-envelope.png`、`mobile-800-envelope.png`。
- 状态：待验证；需要 100% 尺寸特写与用户审美确认。

## D-09 信纸正文硬编码，无法审查不同长度

- 严重程度：P1（审查阻塞）
- 复现：替换信件内容需要改源码，无法覆盖 100/300/800/1500 字。
- 根因：`Letter.js` 直接读 `config.letter`，`enabled/applyTheme/fillContent` 没有统一内容引用。
- 修改：`src/ui/Letter.js` 新增 `this.content = config.letter`，相关方法改读 `this.content`。
- 证据：`reports/v9.3-stationery.json` 7 个场景。
- 状态：已关闭（功能）；视觉时序见 D-10。

## D-10 1500 字信纸顶部出现半透明信封叠纸

- 严重程度：P1（证据质量）
- 复现：`desktop-1500-top.png` 在点开后 1.8 秒拍摄，信封仍在 0.7 秒淡出中，出现叠影。
- 根因：审查脚本等待不足，不是页面最终状态错误。
- 修改：`tmp/v93-letter-audit.mjs` 非序列等待 1800ms→3000ms。
- 证据：旧图 `shots/v9.3/stationery/desktop-1500-top.png`。
- 状态：待验证；尚未重跑。

## D-11 桌面照片查看器真实点击步骤失败

- 严重程度：P1（证据缺失）
- 复现：`tmp/v93-photos.mjs` 在真实点击 viewer 的 next 步骤失败，只生成相纸近景。
- 根因：脚本对查看器按钮定位/动画时序不稳定；不是查看器功能本身失败，E2E 已在手机端通过。
- 修改：脚本已修正为先真实点星再真实点击照片；`focus=3`，next 05/06/07 正常。
- 证据：`shots/v9.3/photos/desktop-viewer-first.png`；`reports/v9.3-photos.json`。
- 状态：已关闭。

## D-12 性能报告与 150 帧灯光证据缺失

- 严重程度：P1（交付阻塞）
- 复现：首次 30 秒性能测试脚本因闭包 `i` 未定义崩溃；重跑后设备掉线。
- 根因：`tmp/v93-perf.mjs` 在 `page.evaluate` 内引用 Node 侧变量；长时间 Chromium 运行导致工作站连接不稳定。
- 修改：脚本改为传入 `t` 参数；报告最终落盘 `reports/v9.3-performance.json`，150 帧在 `shots/v9.3/lighting/frames/`。
- 证据：报告 generatedAt 2026-12-13T16:24:18Z，150 帧。
- 状态：已关闭（数据产物）；逐帧人工审查待完成，工作站稳定性待复测。

## D-13 独立版/离线版未以 V9.3 产物统一构建

- 严重程度：P0（交付）
- 复现：审查中途 `dist/` 与 `dist-standalone/` 曾未与 V9.3 最终版本、文档、MANIFEST 对齐。
- 根因：设备掉线导致构建中断。
- 修改：已执行最终 `npm run build` 与 `npm run build:standalone`；独立版 13.84 MB、45 个媒体内联，`test:standalone` 11/11。
- 证据：`dist/`、`dist-standalone/`、`offline-standalone.html`、`MANIFEST.sha256` 874 files verified。
- 状态：已关闭。

## D-14 V9.3 未部署，公开地址不存在

- 严重程度：P0（发布）
- 复现：V9.2 公网 200；V9.3 路径未创建。
- 根因：设备掉线导致部署中断。
- 修改：已创建并推送 `gh-pages-v7/v9.3/`，部署 commit `1505bd6`。
- 证据：首页/lite/stationery/diag 200；standalone HEAD 200、14,513,072 bytes；`reports/v9.3-public.json`。
- 状态：已关闭（预览部署）。

## D-15 真实手机、微信与真实内容缺失

- 严重程度：P0（外部阻塞）
- 复现：环境无 adb、无连接设备；所有手机结论为 Chromium 仿真；照片为占位素材。
- 根因：外部输入未提供，不是代码缺陷。
- 修改：需要用户提供目标手机、微信测试条件、真实照片与信件，并明确公开授权。
- 证据：`reports/v9-mobile-matrix.json` 标注 Chromium；`src/config.js` 占位素材注释。
- 状态：外部阻塞 / 需用户确认。

## 回归风险

- `Decor/PostFX/V5Environment` 灯光参数改动可能让部分角度偏暗；需要 360° 旋转与真机亮度复核。
- `Ribbon` 改为 Basic 材质后，照片不再受树影影响，但可能与背景光感脱节；需要夜景近景对照。
- `CameraRig` 手机 baseRadius 20.5 更近，可能在某些超长屏幕上裁掉树顶或礼物；需要 360/390/430 与横屏复核。
- 照片月份排序改动影响旧配置；需要确认 12 条占位数据与未来真实数据都不丢字段。
- `Letter.js` 的 `this.content` 引用若被外部代码直接改 `config.letter`，需要同步刷新；当前审查脚本只在启动前替换。

## 2026-12-14 状态更新

- D-10：已关闭。等待 3000ms 后 7 个信笺场景全部通过，`desktop-1500-top.png` 无叠影。证据 `reports/v9.3-stationery.json`、`shots/v9.3/stationery/desktop-1500-top.png`。
- D-11：已关闭。`tmp/v93-photos-v2.mjs` 先真实点星进入 `open`，再真实点击照片；focus=3，counter `十二月 · 04 / 12`，next 05/06/07 正常。证据 `reports/v9.3-photos.json`、`shots/v9.3/photos/desktop-viewer-first.png`。
- D-14：已关闭（预览部署）。V9.3 部署 commit `1505bd6`；首页/lite/stationery/diag 200；standalone HEAD 200、14,513,072 bytes。证据 `reports/v9.3-public.json`。
- D-16（新增，P1）：桌面公网冷加载 `READY_DEGRADED_3D`，`fir-alt-a`、`fir-alt-b` 纹理在 7.5s 超时后使用兜底，森林仍可见但层次下降；手机公网冷加载为 `READY_3D`。根因是首次冷缓存下 500–608KB 森林纹理下载超过桌面超时阈值。修改方向：降低森林 alt 纹理体积、提高桌面超时到 12s 并保持可见降级、或预加载优先队列。当前状态：未修复，正式发布前需决定。
