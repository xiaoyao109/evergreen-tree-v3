# 修复清单

初始版本：v28，2026-12-08  
本轮验收反馈：v29，2026-12-10

状态说明：

- 已修复：代码已修改，构建通过，并有截图或审计证据。
- 已回退：尝试过，但视觉或稳定性不达标，恢复原方案。
- 仍存在：属于素材、设备或外部环境限制，不是本轮必须清除的缺陷。

## 阻塞性缺陷

### P0-01 首屏 loading 遮罩拦截所有点击

- 现象：loading 视觉上消失，但 `elementFromPoint` 仍返回 `#loading`；照片、星星、声音全部点不到。
- 根因：`.loading.is-done` 未设置 `pointer-events: none`。
- 修复：CSS 增加 `.loading.is-done { pointer-events: none; }`，并加入浏览器回归断言。
- 状态：已修复。
- 文件：`src/styles.css`、`tools/audit-tests.mjs`。
- 证据：`shots/audit-focus-first-snow.png`、`shots/audit-egg-from-star.png`。

## 严重问题

### S-01 树顶星被裁切

- 现象：基线桌面画面顶部的星只剩光晕；移动端树顶与标题/树底冲突。
- 修复：四套相机参数；桌面 baseRadius 17.2 / fov 40 / target 5.05，平板 16.3 / 46 / 4.8，移动 16.6 / 50 / 4.4，横屏 16.4 / 44 / 4.7。
- 状态：已修复。
- 文件：`src/core/CameraRig.js`。

### S-02 移动端树底被裁

- 现象：390 × 844 下树基跑出画面，底部 hint 与 footer 重叠。
- 修复：移动端独立 target 和 fov，引入 320 宽和横屏布局断言。
- 状态：已修复。
- 文件：`src/core/CameraRig.js`、`src/styles.css`、`tools/audit-tests.mjs`。

### S-03 照片背面是白板

- 现象：照片转到背面时显示纯白平面，像漂浮标签而不是相册。
- 修复：程序化背板纹理、酒红 band、金边、中央金线、金属相框；背面自动收缩。
- 状态：已修复。
- 文件：`src/world/Ribbon.js`、`src/utils/textures.js`。
- 证据：`shots/v20-desktop-idle.png`、`shots/v25-desktop-idle.png`。

### S-04 雪过密、地面偏青、树像细线

- 现象：基线雪像噪点，地面有青绿色大圆，树针叶是稀疏细线。
- 修复：主雪 1250 加近景 26，尺寸/透明度收敛；地面去青、半径 62、渐隐；树改为完整小枝纹理和 Standard 材质，三螺旋灯带。
- 状态：已修复；短针密枝的写实化尝试已回退。
- 文件：`src/world/Snow.js`、`src/world/Ground.js`、`src/world/Tree.js`、`src/utils/textures.js`。

### S-05 焦点模式背景没有景深，侧卡变成黑矩形

- 现象：照片放大后树体仍全清晰，非目标卡片是暗黑矩形，干扰构图。
- 修复：24-tap Vogel disc bokeh、卡片四角投影矩形蒙版、`dimTarget` 0.02、`group.visible` 低于 0.055 时隐藏、拾取检查父级可见性。
- 状态：已修复。
- 文件：`src/core/PostFX.js`、`src/App.js`、`src/world/Ribbon.js`。
- 证据：`shots/v23-desktop-focus.jpg`、`shots/v25-mobile-focus.jpg`。

### S-06 星环桌面裁切、移动端重叠/出屏

- 现象：桌面星环照片落到树冠外；移动端 8 张卡互相叠压，最外侧出屏。
- 修复：桌面 ring 5.7 / tilt 0.4 / camera 24；移动 ring 3.62 / tilt 0.64 / camera 19.4；横屏独立 egg camera、ring x 拉伸 1.55；按 compact 重新设置 ring rotation、scale 和 beads；移动卡片 egg 缩放从 0.22 降到 0.10；横屏 egg 文案面板左下、树与星环右移。
- 状态：已修复。
- 文件：`src/world/Ribbon.js`、`src/world/EasterEgg.js`。
- 证据：`shots/v24-mobile-egg.jpg`、`shots/v25-mobile-egg.jpg`、`shots/audit-mobile-landscape-egg.png`。

### S-07 桌面星环树基贴底

- 现象：egg 相机 target 偏高，树基贴住画布底边，看起来像被截断。
- 修复：桌面 egg target 5.0，camera z 24；移动 target 4.5，camera y 9.2；保留地面和 caption 距离。
- 状态：已修复。
- 文件：`src/world/EasterEgg.js`。
- 证据：`shots/v25-desktop-egg.jpg`。

### S-08 横屏 focus caption 遮住照片

- 现象：844 × 390 下 caption 占左半屏，焦点照片在右侧只露一条，右侧大量空白。
- 修复：横屏 bottom bar 的 flex caption；隐藏 index/date；焦点距离 4.8；相机 base 16.4；`advance` 增加实际宽高比较，解决 resize 事件延迟。
- 状态：已修复。
- 文件：`src/styles.css`、`src/App.js`、`src/core/CameraRig.js`、`src/world/EasterEgg.js`。
- 证据：`shots/audit-mobile-landscape-focus.png`。

### S-09 焦点照片朝向/遮挡/变形

- 现象：部分卡片被树体挡住，焦点后比例失衡，切换焦点会瞬移。
- 修复：billboard 权重随 focus/egg 插值；焦点沿法线前移 0.42、抬高 0.12；焦点缩放 compact 0.26 / desktop 0.14；相机 glide 保留。
- 状态：已修复。
- 文件：`src/world/Ribbon.js`、`src/App.js`、`src/core/CameraRig.js`。
- 证据：`shots/audit-focus-switched.png`。

### S-10 星环退出后金环残留

- 现象：退出 egg 后 ring、ringGlow、beads 仍短暂显示，和树灯混杂。
- 修复：`ringMaterial.opacity` 由 maxEgg 驱动，退出时归零并 `visible=false`；`exitEgg` 清理 camera override；回归断言检查。
- 状态：已修复。
- 文件：`src/world/Ribbon.js`、`src/world/EasterEgg.js`、`src/App.js`。

### S-11 UI 过渡与状态不同步

- 现象：冻结 RAF 截图时 caption/egg 透明，但 DOM 状态已打开；真实场景也可能出现视觉和输入状态短暂不一致。
- 修复：UI 的 `is-open` / `inert` / `aria-hidden` 统一由 `UI` 管理；所有截图前完成 CSSTransition；`setFocusModeUI` 统一 masthead/hint/foot 的可见性。
- 状态：已修复（含测试伪缺陷）。
- 文件：`src/ui/UI.js`、`src/App.js`、`tools/*`。

### S-12 星环打开时照片与星、caption 争夺空间

- 现象：移动端星环顶部照片压住星，底部文字压住树基；桌面星环顶部越出画面。
- 修复：按 compact / landscape 分开 egg camera；ring tilt 增加；顶部安全边距和底部 caption 区域一起调；桌面 target 5.0。
- 状态：已修复。
- 文件：`src/world/EasterEgg.js`、`src/world/Ribbon.js`、`src/styles.css`。

### S-13 桌面星环文案与树基争空间

- 现象：桌面 egg 的三行文案居中在树基上，左侧大量空置；树基被文字压住。
- 修复：1180 px 以上、宽高比 1.5–2.0 的桌面画幅采用左下编辑式文案，标题左对齐、横向引导线、局部径向暗角；树与星环保持居中；竖屏和横屏规则不变。
- 状态：已修复。
- 文件：`src/styles.css`。
- 证据：`shots/v28-desktop-egg.png`、`docs/assets/comparison-desktop-egg.jpg`。

## 一般问题

### G-01 renderer.info 被 composer 重置

- 修复：`renderer.info.autoReset = false`；每帧 reset 后渲染，再 `captureInfo`。
- 状态：已修复。
- 文件：`src/App.js`。

### G-02 THREE.Clock 弃用警告

- 修复：移除 Clock，改用 `performance.now()` 和固定 dt。
- 状态：已修复。
- 文件：`src/App.js`。

### G-03 favicon 404

- 修复：`index.html` 内联 data SVG 星形图标。
- 状态：已修复。
- 文件：`index.html`。

### G-04 声音自动播放失败

- 修复：首次点击声音按钮时才创建 AudioContext；页面启动不创建。
- 状态：已修复。
- 文件：`src/audio/Chimes.js`、`src/ui/UI.js`。

### G-05 隐藏 UI 仍可 Tab 到达

- 修复：caption/egg 关闭时设置 `inert` 和 `aria-hidden`；打开时移除；焦点返回来源按钮。
- 状态：已修复。
- 文件：`src/ui/UI.js`、`tools/audit-tests.mjs`。

### G-06 320 × 568 布局

- 修复：小屏 masthead 单列，hint 宽度 88vw，footer 居中，字体收敛。
- 状态：已修复。
- 文件：`src/styles.css`。
- 证据：`shots/audit-mobile-320.png`。

### G-07 横屏标题和 footer

- 修复：`@media (max-height: 560px) and (orientation: landscape)` 下 masthead 左上，隐藏 lede/hint，foot 右下。
- 状态：已修复。
- 文件：`src/styles.css`。

### G-08 子路径部署

- 修复：Vite `base: './'`；审计把 dist 挂到 `/subpath/` 实际加载并截图。
- 状态：已修复。
- 文件：`vite.config.js`、`tools/audit-tests.mjs`。

### G-09 资源释放不完整

- 修复：Ribbon / Tree / Decor / Star / Snow / Sky / Ground / Environment / PostFX / UI / Chimes 全部 dispose；renderer 加 `forceContextLoss()`。
- 状态：已修复。
- 文件：`src/App.js` 及各模块 dispose。

### G-10 照片加载失败无兜底

- 修复：保留背板和默认标题；加载失败时 item 仍可用；不出现空白破图。
- 状态：已修复。
- 文件：`src/world/Ribbon.js`、`src/content/photos.js`。

### G-11 resize 事件延迟导致相机 aspect 过期

- 修复：`needsResize()` 比较 stage 实际宽高，`renderTick` 和 `advance` 都调用；`advance` 启动前重算 renderer、camera aspect、post 尺寸。
- 状态：已修复。
- 文件：`src/App.js`。

## 用户验收反馈（v29）

### R-01 照片丝带只在点星后才明显出现

- 现象：实际打开 standalone 时，首屏只看到树，照片和丝带缩在树冠里；点击树顶星进入星环后才完整看到照片。
- 根因：`App.setupWorld` 调用 `Ribbon.setViewport(stage.clientWidth)` 时只传宽度，`height` 默认 1，初始化被误判为 `landscape / compact`，卡片径向距离从 0.92 压到 0.55，照片嵌进枝叶。
- 修复：传入真实宽高；`START_ANGLE` 与相机 theta 对齐到正面；`TURNS` 1.45→1.38；`BAND_PAD` 0.62→0.8，让酒红带和金线在枝叶外可见；`photoScreenPosition` 的 `visible` 同时检查父级可见与缩放；审计新增首帧至少 4 张照片可见。
- 状态：已修复。
- 文件：`src/App.js`、`src/world/Ribbon.js`、`tools/audit-tests.mjs`。
- 证据：`shots/audit-idle-first-frame.png`、`shots/v29-final-desktop-idle.png`、`shots/v29-final-mobile-idle.png`。

### R-02 背景空场，缺少圣诞元素和雪天环境

- 现象：v28 只有深色天空、树、雪和一块近黑地面，没有近中景与圣诞叙事。
- 修复：新增 `WinterScene.js`：26 棵远景松、暖窗木屋、雪顶烟囱、花环蝴蝶结、屋檐暖灯、窗光雪地光晕、接触阴影、路灯、四件礼物、34 个远景暖光；地面改为雪原 clearing，天空补可见月亮，场景加 `FogExp2` 拉开纵深。
- 状态：已修复。
- 文件：`src/world/WinterScene.js`、`src/world/Ground.js`、`src/world/Sky.js`、`src/App.js`。
- 证据：`shots/v29-final-desktop-idle.png`、`shots/v29-final-mobile-idle.png`、`docs/assets/comparison-v28-v29-desktop.jpg`。

### R-03 雪堆与远景松树的取舍

- 雪堆球形实例在截图里像融雪水洼，已删除；雪面由 ground shader 承担。
- 远景松树尝试过白色锥形雪帽和两圈雪裙，分别像“白色帽子”和“分层蛋糕”，已回退为深色剪影。
- 状态：已回退，保留更安静的深色林线。

### R-04 单文件测试超时

- `standalone-test.mjs` 把 `waitForFunction` 的 options 误放在第二个参数，实际仍使用 Playwright 默认 30 秒；截图也未指定超时。改为 `waitForFunction(fn, null, { timeout: 60000 })` 和 90 秒截图超时。
- 状态：已修复；只影响测试工具，不影响产品。
- 文件：`tools/standalone-test.mjs`。

## 可选优化

### O-01 照片分辨率

- 当前 800 × 1000 q82，移动焦点约 200 CSS px，2x 屏够用但偏软。
- 提升到 900–1000 px 可更锐利；bundle 会增加约 300–400 KB。
- 状态：仍存在，取舍已记录。

### O-02 单文件版本

- 已实现 `dist/standalone.html`，1.61 MB，CSS/JS/照片全部内联。
- `file://` 与 HTTP 均通过，8 张照片全部解码。
- 状态：已实现。

### O-03 写实针叶

- 尝试过短针密枝纹理，结果树变稀、像苔藓/乱草，已回退。
- 当前选择更饱满的风格化枝片；近看仍有几何边缘。
- 状态：已回退，保留折中方案。

### O-04 真实设备 FPS

- 无头 SwiftShader 无法代表真实 GPU；当前只证明无错误、无资源增长。
- 需要现场在目标手机和桌面 GPU 上测 FPS、温度和内存。
- 状态：仍然存在。

### O-05 焦点 caption 留白

- 桌面 caption 到照片的左边缘仍有较大留白，画面略偏右。
- 可选把 caption 宽从 340 调到 300 或跟随卡片左边缘；会牺牲长文案的可读性。
- 状态：可选。

### O-06 星环外缘安全边距

- 390 宽下移动星环最外侧卡片只剩约 10 px 边距，320 宽可能更紧。
- 可选再缩小 ring 或卡片 5%；会让照片更小。

### O-07 远景松林精度

- v29 的远景松是低细节分层圆锥，在雪原与雾里作为剪影成立，但镜头拉近或大屏 4K 下能辨认轮廓。
- 可选换成带雪枝的程序化低模或 alpha 卡；代价是 draw call、内存和新的素材/纹理。
- 状态：取舍保留，本轮不继续加。
- 状态：可选。
