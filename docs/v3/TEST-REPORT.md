# V3 测试报告

## 一、结论

最终代码在真实 Chromium（硬件 GPU）下完成完整验收：17 项端到端检查全部通过，0 运行时错误；12 项单元测试全部通过；离线单文件 8 张照片全部加载，0 错误；线上预览 HTTP 200，点星后 8 张照片、0 错误。

测试时间：2026-12-10，本地 Windows 11，Chrome（Playwright 驱动），Node v22.23.2。

## 二、测试环境

- 操作系统：Windows 11
- 处理器与显卡：RTX 5060 Laptop，硬件加速可用
- 浏览器：Chrome，Playwright `playwright-core` 1.55
- 桌面视口：1440 × 900，DPR 1
- 移动视口：390 × 844，DPR 2（设备模拟），实际画布 585 × 1266
- 构建：Vite 7，Three.js 0.187
- 服务：本地静态服务，端口 4427

说明：此前有一轮测试跑在 SwiftShader 软件渲染上，CSS transition 会被饿死，片尾文案在截图时不可见。后来确认是截图时机问题，不是产品 bug；最终验收全部改用硬件 GPU，并把每个状态的等待时间提高到 3.8 秒。

## 三、端到端验收：17 / 17

命令：`node tools/v3-audit.mjs`

输出：`shots/v3-audit.json`，`startedAt 2026-12-10T09:50:34.303Z`，`finishedAt 2026-12-10T09:57:35.370Z`，`summary { total: 17, passed: 17, failed: 0 }`，`errors []`。

逐项结果：

1. 第一幕：初始无照片。通过。`visible=0, act=sealed`。
2. 第一幕：8 张缩略图已就绪。通过。`loaded=8`。
3. 第一幕：无运行时错误。通过。错误列表为空。
4. 第二幕：点星后进入点亮态。通过。`act=igniting`。
5. 第二幕：照片开始逐张出现。通过。等待 1.3 秒时 `visible=2`，说明不是一次性全出。
6. 第三幕：全部照片揭晓。通过。`visible=8, act=open`。
7. 第三幕：片尾文案已出现。通过。`aria-hidden=false`。
8. 第三幕：存在可点击的正面照片。通过。第 0 张正面，中心约 (835, 827)，宽 1.05，高 1.3125。
9. 第四幕：点击照片进入焦点模式。通过。`mode=focus, index=0`。
10. 第四幕：说明文字展开。通过。`aria-hidden=false`。
11. 第四幕：可从焦点返回树前。通过。`mode=egg, act=open`。
12. 第四幕：再次点星可收起回忆。通过。`act=sealed, visible=0`。
13. 实验：星环模式可运行。通过。`act=open, halo=true`。
14. 对照：`?tree=card` 可切回卡片树。通过。`scheme=card`。
15. 移动端：点星后照片全部揭晓。通过。`visible=8, act=open`。
16. 移动端：无横向溢出。通过。`overflow=0`。
17. 移动端：可进入照片焦点。通过。`mode=focus, index=0`。

17 项覆盖了“初始无照片 → 点星 → 逐张出现 → 全部揭晓 → 焦点 → 返回 → 收起”的完整闭环，也覆盖了移动端与两个实验开关。

## 四、单元测试：12 / 12

命令：`npm test`，即 `node --test tests/unit/*.test.js`。

结果：12 项通过，0 失败，耗时约 383 ms。

覆盖的内容：

- 缓动与插值函数。
- 时间轴推进与完成判定。
- 动画器按标签取消，不会误删其他 tween。
- 序号格式化为两位。
- 其他纯函数边界。

这些测试不依赖浏览器，跑得快，适合每次改完布局或时间轴先跑一遍。

## 五、离线单文件

命令：`node tools/standalone-check.mjs`

结果：

- `act: open`
- `visiblePhotos: 8`
- `loaded: 8`
- `errors: []`
- `runtimeErrors: []`
- `drawCalls: 151`
- `triangles: 278393`

文件：`standalone/evergreen-tree-v3.html`，1,798,122 字节（约 1.71 MB），照片以 base64 内联，断网也能打开。

验证方式：本地静态服务打开单文件，等待场景就绪，点星，等待 8 张照片全部出现，读取 `window.__tree.stats()`。没有外链图片请求，没有 404。

## 六、线上预览

命令：`node tools/preview-check.mjs`

地址：https://xiaoyao109.github.io/evergreen-tree-v3/

结果：HTTP 200；初始 `act=sealed`；点星后 `act=open`，8 张照片；0 运行时错误。

截图：`shots/v3-preview-live.png`。

注意：线上预览由 GitHub Pages 的 Actions 构建 `dist/` 后部署，构建的是外链照片版本，不是离线单文件。两者内容一致，资源加载方式不同。

## 七、性能

数据来源：`shots/v3-final-stats.json`，硬件 GPU，1440 × 900 桌面与 390 × 844 移动。

桌面：

- 初始：65.1 fps，95 draw calls，275,225 三角形，90,000 针叶，堆内存 34 MB。
- 点亮：61.4 fps，126 draw calls，276,811 三角形，4 张可见，堆内存 32 MB。
- 揭晓：61.1 fps，151 draw calls，278,393 三角形，8 张可见，堆内存 32 MB。
- 焦点：63.3 fps，71 draw calls，274,151 三角形，堆内存 30 MB。
- 收起：60 fps，95 draw calls，275,225 三角形，0 张可见，堆内存 30 MB。

移动：

- 初始：66.7 fps，86 draw calls，180,451 三角形，54,000 针叶，堆内存 25 MB。
- 揭晓：51 fps，142 draw calls，183,619 三角形，8 张可见，堆内存 28 MB。
- 焦点：56 fps，62 draw calls，179,217 三角形，堆内存 27 MB。

结论：桌面稳定在 60 fps 以上；移动揭晓态最低 51 fps，仍在可接受范围，没有明显卡顿。针叶是最大的三角形来源，质量档可以按 1 / 0.74 / 0.48 降量。

## 八、视觉与交互的人工检查

自动断言只能证明“元素在、状态对”，不能证明“好看”。以下项目是逐张看截图与录屏确认的：

- 初始态：树顶星是暖金金属五角星，能数出五个角；不是白球。丝带为空，照片 0 张。
- 点亮态：星闪但不过曝，五条边仍可辨；金色粒子从星顶向下流，树体没有被粒子吞掉。
- 揭晓态：照片从下往上一张一张出现，1.3 秒时 2–3 张，约 3 秒八张全亮；片尾文案在左下完整显示。
- 焦点态：桌面照片居中偏右但完整，左侧说明卡不挡照片；移动端照片更大，底部说明条不遮照片主体；低处照片的礼物盒不再挡左缘。
- 收起态：照片全部消失，回到初始构图，星恢复呼吸。
- 移动端：无横向滚动，按钮可点，焦点可进可出。

## 九、发现并修复的问题

1. `smoothstep` 只支持单参，JS 代码按 GLSL 传三参，导致针叶遮蔽恒为 0.169，整树压暗 83%。已改为兼容单参与三参。
2. 针叶法线朝下，整树发黑。已改为 `axisZ.crossVectors(direction, axisX)`。
3. 星星点亮峰值过曝成白盘。已下调 emissive、halo、core、flare 与点光增益，峰值仍是清晰五角星。
4. 丝带过红过粗。已调暗酒红、降低金边混合、收窄宽度并做尾端收窄。
5. 背景松树太近太规则。已把近环推到 16.4–20.5、远环 23–38，再加 72 棵远景剪影。
6. 树芯露出光滑圆锥。已把树芯收到轮廓 0.34 倍，加噪点贴图，再加 2,700 簇内层暗枝叶。
7. 焦点时树下礼物盒挡住照片左缘。已按 `lowCard` 抬高相机 0.55 米。
8. 焦点模式片尾面板挡住“回到树前”。已在焦点模式隐藏片尾面板。
9. 移动端焦点说明条太透明、照片偏小。已拉近距离、下移目标点、加模糊背景。

## 十、没有覆盖的部分

- Safari、Firefox、Edge 未实测；只在 Chrome 与 Chrome 设备模拟下验证。
- 低端手机（如 4 GB 内存安卓机）未实测；移动数据来自桌面 Chrome 的设备模拟，不是真机。
- 音频没有自动化验证。`声音开启` 按钮与音频代码保留，但浏览器自动播放策略会让首次点星前没有声音，这是预期行为。
- 录屏没有声音，只采集画面。
- 版本 A 的线上页在无头浏览器里加载慢，三方对比图中的 A 是它在该环境下的真实状态，不代表真机最佳表现。
- 旧 v29 的 `tools/audit-tests.mjs`、`tools/stability-tests.mjs` 仍保留，但它们断言“首帧至少 4 张照片”，与 V3 的“首帧 0 张”冲突，已从默认脚本移出，改名为 `e2e:v29-legacy` 与 `stability:v29-legacy`。V3 的验收入口是 `npm run e2e`。

## 十一、复现步骤

1. `cd evergreen-tree-v3`
2. `npm install`
3. `npm test`，应为 12 / 12。
4. `npm run build`，生成 `dist/`。
5. `npm run build:standalone`，生成 `standalone/evergreen-tree-v3.html`。
6. `node tools/v3-audit.mjs`，应为 17 / 17，输出 `shots/v3-audit.json`。
7. `node tools/standalone-check.mjs`，应输出 8 张、0 错误。
8. `node tools/final-shots.mjs`，重新生成桌面与移动截图、`shots/v3-final-stats.json`。

## 十二、证据文件

- `shots/v3-audit.json`：17 项验收结果。
- `shots/v3-final-stats.json`：桌面与移动性能。
- `shots/v3-act1-sealed.png`、`v3-act2-igniting.png`、`v3-act3-revealed.png`、`v3-act4-focus.png`、`v3-act1-returned.png`：桌面四幕。
- `shots/v3-mobile-sealed.png`、`v3-mobile-revealed.png`、`v3-mobile-focus.png`：移动端。
- `shots/v3-preview-live.png`：线上预览。
- `shots/v3-three-way-comparison.png`：A / v29 / V3 三方对比。
- `shots/v3-key-animation.mp4`：关键动画，23.8 秒。
