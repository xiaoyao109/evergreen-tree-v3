# 测试报告

初始版本：2026-12-08  
v29 最终回归：2026-12-10

被测对象：`evergreen-tree` v29，最终构建为 `dist/index.html` + `dist/assets/index-DOahlx6X.js` + `dist/assets/style-BLGTOUHI.css`（文件名以 `dist/` 实际清单为准）。

## 一、结论

- 单元测试 12 项通过，0 失败。
- 真实浏览器交互与部署审计 56 项通过，0 失败（新增“首帧照片丝带已可见”回归）。
- 稳定性与资源释放 8 项通过，0 失败。
- 单文件 `file://` 与 HTTP 8 项通过，0 失败。
- 生产构建、子路径部署、320 小屏、390 × 844 竖屏、844 × 390 横屏、1920 × 1080 桌面均有实际截图。
- 最终统计：122 draw calls、78,183 triangles、3,411 points、64 geometries、37 textures、58 programs；20 轮焦点/彩蛋循环和 4 种尺寸 resize 后资源数不增长。
- 当前无阻塞性缺陷，无严重问题；剩余限制见 `LIMITATIONS.md`。

## 二、环境与方法

### 2.1 运行环境

- Windows 11，本地 PowerShell 7.6.4。
- Node v22.23.2，npm 10.9.8。
- Chrome 路径：`C:\Users\Lenovo\AppData\Local\Google\Chrome\Application\chrome.exe`。
- 无头 Chrome 使用 SwiftShader：

```text
--enable-unsafe-swiftshader
--use-gl=angle
--use-angle=swiftshader
--ignore-gpu-blocklist
--disable-gpu-watchdog
```

SwiftShader 可以真实执行 WebGL、shader、纹理和点击命中，但它的 FPS、发热和显存不代表真实 GPU，因此本报告不把无头 FPS 当作性能结论。

### 2.2 确定性截图

所有截图先冻结世界，再停止 RAF 循环，再用固定 1/60 秒步长推进动画：

```js
window.__evergreen.freeze();
window.__evergreen.app.stopLoop();
window.__evergreen.advance(3.2);
```

截图前完成正在进行的 CSS transition，避免“停止 RAF 后 CSS 过渡不推进”的假透明状态。这个处理只用于测试，不改变产品运行逻辑。

### 2.3 截图矩阵

- 桌面：1920 × 1080，DPR 1。
- 移动竖屏：390 × 844，DPR 2，触控开启。
- 移动横屏：844 × 390，DPR 1，先竖屏再旋转。
- 小屏：320 × 568。
- 部署子路径：`/forest/index.html`。
- 单文件：`file://` 与 HTTP。

## 三、自动化测试结果

### 3.1 单元测试

命令：

```powershell
npm test
```

结果：12 tests、12 pass、0 fail。覆盖相机数学、配置字段、照片排序和主题常量。

### 3.2 浏览器交互与部署审计

命令：

```powershell
npm run e2e
```

最终结果：56 checks、56 pass、0 fail（2026-12-10）。

覆盖：

- 首屏 loading 结束后点击不再被遮罩拦截。
- 首帧至少 4 张照片在视口内可见；照片丝带不再等到点击树顶星后才出现。
- 3D 树顶星点击、透明星键、键盘星键均能进入 egg。
- egg 的 `aria-hidden`、`inert`、close 焦点和 Escape 关闭。
- 照片点击进入焦点、焦点之间连续切换、caption 字段和关闭。
- 拖动旋转、滚轮缩放、移动端 pointer 拖拽、双指 pinch。
- 焦点卡片位于视口内、caption 在桌面和横屏都不出屏。
- 移动端 390 宽、320 宽、横屏 844 × 390 的标题、footer、hint、caption 边界。
- 横屏 egg 的 8 张照片全部在视口内。
- Tab 顺序、关闭面板不进入 Tab、键盘焦点返回。
- 隐藏 UI 不响应拾取、3D 星与透明星键不冲突。
- 子路径部署加载全部资源、没有失败请求。
- 强制 fallback 模式可见、loading 被移除。
- 6 轮焦点/egg 循环几何体、纹理、program 计数稳定。

注意：这个长审计在早期曾因为 SwiftShader 渲染进程资源耗尽，在最后的子路径 `page.goto` 处被 Chrome 关闭。测试工具已改为在部署检查前关闭旧的浏览器、重新启动一个干净浏览器，产品代码没有因此改变。最终 56 项通过是在这个隔离版本上得到的。

### 3.3 稳定性与资源释放

命令：

```powershell
npm run stability
```

结果：8 checks passed、0 failed。

覆盖：

- 20 轮 focus / egg 循环无 pageerror。
- 场景没有 render errors。
- 几何体从 idle 的 61，到星环峰值 64，随后保持 64；纹理 37、programs 58、draw calls 122 不增长。
- 4 种尺寸连续 resize 后相机 aspect 和 stage 一致。
- 最终回到 idle 模式。
- `app.destroy()` 标记 destroyed。
- destroy 和上下文丢失期间没有 pageerror。
- JS heap 在 16–28 MB 之间波动，没有单调增长。

最终稳定值：

- 122 draw calls
- 78,183 triangles
- 3,411 points
- 64 geometries
- 37 textures
- 58 programs

### 3.4 单文件测试

命令：

```powershell
npm run single
node tools/standalone-test.mjs
```

结果：8 checks passed、0 failed。

覆盖：

- `file://` 直接打开可运行。
- 8 张照片全部内联并可解码。
- standalone 不引用外部 CSS 或 JS。
- `file://` 没有运行时错误。
- HTTP 单文件可运行。
- HTTP 单文件自包含。
- HTTP 没有运行时错误。
- 单文件大小 1,612,008 bytes（约 1.61 MB）。

### 3.5 生产构建

命令：

```powershell
npm run build
```

最终产物：

- `dist/index.html` 3.88 kB。
- `dist/assets/style-BLGTOUHI.css` 12.54 kB，gzip 3.59 kB。
- `dist/assets/index-DOahlx6X.js` 1,595.68 kB，gzip 864.59 kB。
- `dist/standalone.html` 1,612,008 bytes。
- `dist/THIRD-PARTY.txt` 随构建复制。

JS 体积主要来自 Three.js、后处理链和 8 张内联照片。这个体积适合个人页、活动页和离线单文件，不是大流量公共站点的最优形态；部署侧应开启 gzip/brotli 和长缓存。

## 四、视觉审查证据

### 4.1 基线与 v29 的对比

- 桌面 idle：`docs/assets/comparison-desktop-idle.jpg`
- 桌面 focus：`docs/assets/comparison-desktop-focus.jpg`
- 桌面 egg：`docs/assets/comparison-desktop-egg.jpg`
- 移动 idle：`docs/assets/comparison-mobile-idle.jpg`
- 本轮反馈前后：`docs/assets/comparison-v28-v29-desktop.jpg`、`docs/assets/comparison-v28-v29-mobile.jpg`

基线的主要问题在对比图中可见：雪过密、照片背面是白板、树体偏暗、焦点照片偏右、星环卡片没有连续丝带关系。v29 对应修复为：稀疏分层雪、连续酒红丝带和金属相框、更饱满的树体、首屏可见的丝带、雪原/松林/木屋/路灯/礼物的冬夜环境、居中的焦点构图和完整星环。

### 4.2 最终截图

- `shots/v29-final-desktop-idle.png`
- `shots/v29-final-desktop-focus.png`
- `shots/v29-final-desktop-egg.png`
- `shots/v29-final-desktop-drag.png`
- `shots/v29-final-mobile-idle.png`
- `shots/v29-final-mobile-focus.png`
- `shots/v29-final-mobile-egg.png`
- `shots/audit-mobile-landscape.png`
- `shots/audit-mobile-landscape-focus.png`
- `shots/audit-mobile-landscape-egg.png`
- `shots/audit-mobile-320.png`
- `shots/audit-idle-first-frame.png`
- `shots/audit-subpath.png`
- `shots/audit-fallback.png`

## 五、审查结论与仍存在的限制

视觉评分采用十分制：

- 整体视觉：8.4 / 10。
- 树体与轮廓：7.0 / 10。
- 冬季环境：8.2 / 10。
- 星环惊喜感：8.4 / 10。
- 照片丝带空间感：8.4 / 10。
- 焦点体验：8.4 / 10。
- 移动端适配：8.1 / 10。
- 动画连续性：8.5 / 10。
- 工程与部署：8.7 / 10。

仍存在：

- 树是风格化大枝片，不是写实针叶；近看能看到几何边缘。
- 远景松林是低细节分层圆锥，在雾与雪原里作为剪影成立，拉近看不是写实森林。
- 8 张照片是 AI 占位素材，800 × 1000 q82，放大后偏软。
- 焦点模式的 bokeh 是屏幕空间近似，不是物理镜头景深。
- 桌面 focus 的 caption 与照片之间仍有留白。
- 移动端 390 宽星环最外侧卡片只剩很小安全边距；木屋和最左礼物有轻微裁边。
- 无头 SwiftShader 不能证明真实 GPU 的 FPS、发热和内存。
- 未覆盖 Safari、Firefox 和真实低端手机。
- `dist/index.html` 需要静态服务器；直接双击请用 `dist/standalone.html`。

这些限制不构成阻塞性缺陷；在视觉和交互上继续投入的边际收益已经降低，因此本轮审查到此结束。
