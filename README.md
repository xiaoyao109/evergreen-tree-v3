# 长夜常青 · Evergreen Nocturne

一棵可旋转、可触摸、可点亮的 3D 圣诞树。树上挂着一条连续的照片丝带，树顶的星是一个隐藏的照片星环。丝带与照片从首屏起就在树上，不需要先点亮星星才会出现。

这是 `evergreen-tree` 的 v29 版本：在 v28 的树体和交互基础上，补齐了雪原、松林、暖窗木屋、路灯和树下礼物，并修正了首帧丝带卡片被误缩进树冠的问题。过程、修复记录和限制说明见 `docs/`。

## 效果

- 桌面端：雪原、远处松林、暖窗木屋、路灯与树下礼物；带呼吸节奏的灯光、首屏可见的悬浮照片丝带、星环彩蛋；宽屏星环采用左下编辑式文案，避免文字压住树基。
- 移动端：独立相机构图、触控旋转/双指缩放、底部照片说明、可收起的星环；横屏采用左侧文案和拉伸星环。
- 交互：拖动旋转、滚轮或双指缩放、点击照片进入焦点、点击树顶星开启彩蛋、键盘 Tab 访问照片列表、Esc 返回。

## 快速开始

```powershell
npm install
npm run dev
```

开发地址为 `http://127.0.0.1:5173`。

生产构建：

```powershell
npm run build
npm run preview
```

`dist/` 是可直接部署的静态站点。Vite 的 `base` 为 `./`，可以部署在域名根目录或任意子路径。

单文件版本：

```powershell
npm run single
```

会生成 `dist/standalone.html`，CSS、JS 和 8 张照片都在同一个 HTML 文件内，可以直接双击打开，也可以放到任意静态服务器。

## 替换照片

把 `jpg`、`jpeg`、`png` 或 `webp` 放进：

```text
src/assets/photos/
```

文件名以 `01-`、`02-` 开头，按名称排序后自动挂到丝带上。建议使用 4:5 竖图，至少 800 × 1000；图越大，焦点模式越清晰，但构建产物也会更大。

当前 8 张照片是使用图像生成工具制作的占位素材，保存为 800 × 1000、JPEG 质量 82，单张约 74–94 KB。替换时保持文件名与顺序即可，不需要修改代码。

照片的标题、日期和一句话在 `src/config.js` 的 `photos` 数组中按顺序配置。照片数量多于配置项时，多出的照片使用默认标题。

## 改文字和开关

`src/config.js` 集中管理：

- `title`、`eyebrow`、`subtitle`、`footer`、`year`
- 星环文案 `star.lines` 和 `star.signature`
- 主题色 `theme`
- 交互开关 `autoRotate`、`sound`、`snow`、`photoFocus`、`easterEgg`
- 性能上限 `maxPixelRatioDesktop`、`maxPixelRatioMobile`、`bloomScaleDesktop`、`bloomScaleMobile`、`targetFps`

## 项目结构

```text
src/
  App.js                 启动、渲染循环、状态机、焦点/彩蛋编排
  config.js              文案、主题、开关、性能上限
  styles.css             全屏画布与 UI 样式
  core/
    CameraRig.js         桌面/移动/横屏三套相机参数、拖拽与缩放
    PostFX.js            泛光、色调映射前的调色、焦点景深蒙版
    QualityManager.js    质量档位与自适应降级
    environment.js       环境贴图
    shared.js            shader 共享 uniform
  world/
    Tree.js              树体、枝层、灯带、装饰球
    Ribbon.js            连续酒红丝带、照片卡片、焦点姿态、星环
    Star.js              树顶星与光晕
    EasterEgg.js         星环彩蛋状态与镜头
    WinterScene.js       雪原、松林、木屋、路灯、礼物、远郊暖光
    Snow.js / Sky.js / Ground.js
    Decor.js
  ui/UI.js               无障碍照片列表、caption、星环面板、锁焦
  audio/Chimes.js        程序化合成音，首次交互后才创建 AudioContext
  utils/                 数学、程序化纹理
  content/photos.js      照片自动发现与占位回退
tools/
  shoot.mjs              多终端终态截图
  transition-seq.mjs     过渡序列截图
  audit-tests.mjs        真实浏览器交互/部署审计
  stability-tests.mjs    20 轮焦点/彩蛋循环与销毁检查
  standalone-test.mjs    单文件 file:// 与 HTTP 验证
  build-standalone.mjs   单文件构建
  make-previews.ps1      PNG 预览压缩
  make-comparisons.ps1   修复前后对比拼图
  static-server.mjs      无缓存本地静态服务器
tests/unit/              Node 原生单元测试
docs/                    审查报告、修复清单、测试报告、限制、第三方说明
shots/                   真实浏览器截图与 JSON 证据
```

## 测试

```powershell
npm test
npm run e2e
npm run stability
node tools/standalone-test.mjs
node tools/shoot.mjs --prefix=final
```

`npm run e2e` 需要 Chrome。默认读取：

```text
C:\Users\Lenovo\AppData\Local\Google\Chrome\Application\chrome.exe
```

也可以用环境变量 `CHROME_PATH` 指定。无头 Chrome 需要 SwiftShader 参数才能稳定创建 WebGL 上下文；脚本已经封装。

截图脚本使用项目的确定性调试接口 `window.__evergreen.advance(seconds)`，避免无头渲染帧率过低造成动画抽样偏差。

## 已知限制

- 树是风格化的常青树，不是写实针叶模型；近看能看到枝片层次的几何边缘。
- 背景松林是低细节剪影，目的是氛围和纵深，不是写实森林；拉近看能看出分层圆锥的轮廓。
- 照片是 AI 生成的占位素材，不是用户真实照片。
- 无头 SwiftShader 的帧率不能代表真实 GPU；真实设备上的 FPS、发热和内存占用仍需现场验证。
- 未在 Safari、Firefox 和真实低端手机上做逐项回归。
- WebGL 不可用时显示静态说明页，不提供降级到的 2D 动画。
- 单文件版本约 1.61 MB，首次打开需要下载完整 HTML；常规 `dist/` 版本把照片内联进 JS，gzip 后约 865 KB。

## 第三方与许可

运行时代码只有 Three.js。Three.js 以 MIT 许可使用，完整许可见 `THIRD-PARTY.txt` 和 `docs/THIRD-PARTY.md`。

Vite、Playwright 只用于开发和测试，不进入生产运行。照片为本项目使用图像生成工具产生的占位素材，替换为用户照片前请确认拥有相应使用权。

## 审查结论

阻塞性缺陷为零，严重问题为零，核心交互和部署路径已通过真实浏览器验证：

- 单元测试 12 / 12。
- 浏览器交互与部署审计 56 / 56。
- 稳定性与资源释放 8 / 8。
- 单文件 `file://` 与 HTTP 8 / 8。
- 最终场景稳定值：122 draw calls、78,183 triangles、3,411 points、64 geometries、37 textures、58 programs。

详细证据和剩余限制见：

- `docs/AUDIT-REPORT.md`
- `docs/FIX-LIST.md`
- `docs/TEST-REPORT.md`
- `docs/LIMITATIONS.md`
- `docs/THIRD-PARTY.md`
- `docs/assets/comparison-*.jpg`
- `docs/assets/comparison-v28-v29-desktop.jpg`
- `docs/assets/comparison-v28-v29-mobile.jpg`
