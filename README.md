# 长夜常青 · Evergreen Nocturne V8

一份可以发给特定对象的私人数字圣诞礼物。V8 以 V7 为基线，优先修真实手机访问、微信内卡顿和模糊、移动端森林消失、首屏白屏风险，再升级树冠彩灯照明、私人信笺、木屋与环境质感。


## V9.4 私密内容包

真实照片、标题配文与信件现在可以先在本地用暗号加密，再部署为带解锁门的私密版；公开构建默认不启用。完整流程见 [docs/release/PRIVATE_CONTENT_V9.4.md](docs/release/PRIVATE_CONTENT_V9.4.md)。常用命令：`npm run pack:private -- --new-passphrase`、`npm run build:private`、`npm run verify:private`、`npm run test:private`。

## 当前版本

- 当前开发分支：`v8`
- 开发基线：`v7-preview` / `1acef18`
- V7 线上预览：https://xiaoyao109.github.io/evergreen-tree-v6/v7/
- V8 公开预览：https://xiaoyao109.github.io/evergreen-tree-v6/v8/
- V8 独立诊断页：https://xiaoyao109.github.io/evergreen-tree-v6/v8/diag.html
- 源码仓库：https://github.com/xiaoyao109/evergreen-tree-v6
- 本地项目目录：`C:\Users\Lenovo\Doubao\chats\2026-12-08\new-chat\evergreen-tree-v3`
- 开发环境：Node.js 20+，Chrome / Edge / Safari，支持 WebGL2 与 Web Audio

V8 使用独立 `/v8/` 子路径部署，不覆盖 V7 的 `/v7/`，也不覆盖仓库根目录。V7 与更早版本仍可回滚。

## 先看这里

这不是“功能更多”的一版，而是“真正能在手机上打开并看完”的一版。当前已完成桌面真实浏览器和移动视口仿真下的构建、运行、视觉与回归验证；真实手机和微信内置浏览器仍需用户用 V8 预览链接复测。

没有取得真实手机证据前，不能宣称“系统浏览器无法访问”和“微信卡顿”已经在真机上解决。项目里已经准备好独立诊断页和 `?diag=1` 面板，用来把真机问题定位到连接、静态资源、JavaScript 或 WebGL 层级。

## V8 的关键改动

### P0：访问、首屏和移动端可靠性

- 加载页与 Three.js 主程序解耦：HTML 和关键 CSS 先展示独立品牌、海报、进度和失败提示；主程序失败时仍保留可读的静态入口。
- 新增三张干净场景海报：桌面横版、手机竖版、手机横版。海报来自当前 V8 场景，不是旧版模糊截图。
- 新增两层程序化森林景片。即使实例森林的纹理或材质在微信里异常，背景仍保留可见的积雪冷杉，不再直接露出空旷雪地。
- 移动端不再原样继承桌面约 20 盏点光：默认只保留 9 盏点光，标准材质不再为无关灯光逐像素循环。
- 启动 Shader 编译改为整场核心场景一次编译：先等树冠纹理就绪，再在正确的线性 RenderTarget 下编译，最后预热纹理。移动端 headless 首帧从约 11 秒降到约 2 到 6 秒，实际数值随缓存与机器变化。
- 合并木屋和礼物中不动的静态网格：移动端 Draw Calls 从约 207 降到 131，桌面从约 210 降到 144；同时保留树冠、森林、木屋、礼物和全部照片。
- 移动端树冠恢复密度，不再通过删针叶或缩短树裙换性能：补充中冠小叶簇，针叶保留比例回到 84%，树枝保留 84%，移动端三角形约 45 万到 47 万，仍低于 V7 的约 62 万。
- 移动端默认 DPR 2.0，渲染缓冲与 CSS 尺寸一一对应，不再把低分辨率 Canvas 放大；只有持续低帧率才谨慎降 DPR，最低 1.5。
- 新增 `?diag=1` 应用内诊断面板和完全不依赖 Three.js 的 `/v8/diag.html`，可一键复制或下载脱敏报告。

### P1：灯光、信笺、木屋和魔法

- 树冠新增真实局部点光、Shader 暖光、树芯回光和地面暖光池；`?bulblights=0` 可以关闭全部局部灯，用于同机位对照。
- 树灯颜色从高饱和橙色调整为更柔和的香槟金，降低“整棵树泛黄”和树底像干草的问题。
- 私人信笺重做为三阶段体验：收到信封、拆开火漆、阅读信纸。支持 `ivory`、`midnight`、`memoir` 三套主题，手机端不横向滚动，回忆 BGM 连续播放。
- 木屋保留原木墙、山墙、屋顶厚雪、冰凌、暖窗、门廊、雪径、花环和炊烟，并把静态构件合并为更少 draw call。
- 魔法动画保留 V7 五幕叙事，光流、灯泡、树冠暖光、装饰球和雪地响应联动；兼容贺卡保留独立的轻量魔法和完整照片、音乐、信件。

## 四种体验模式

| 模式 | 入口 | 适用场景 | 保留内容 |
| --- | --- | --- | --- |
| 电影级完整版 | `?quality=high` | 桌面、高性能手机 | 高精度树冠、完整森林、木屋、飘雪、五幕魔法、照片丝带、双 BGM、信件 |
| 移动端优化 3D | 默认或 `?quality=low` | 大多数普通手机 | 完整树冠、森林、木屋、灯饰、雪地、12 张照片、魔法、音乐、信件 |
| 高品质兼容贺卡 | 设置中的“兼容贺卡”或 `?fallback=1` | 无法稳定运行 3D 的浏览器 | 高质量场景海报、轻雪、星星入口、双 BGM、12 张照片、完整信件 |
| 基础兜底 | WebGL 不可用或主程序失败 | 极低性能或异常环境 | 可读贺卡、静态入口、照片与信件入口（以实际可用能力为准） |

模式选择会尽量保留当前音乐、照片位置和已解锁状态。兼容贺卡不是“浏览器不支持”的告示牌，仍然可以完成点星、看照片、听音乐和拆信。

## 本地运行

```bash
npm install
npm run dev
```

打开 `http://127.0.0.1:5173/`。

生产构建：

```bash
npm run build
```

构建产物在 `dist/`。`base` 为 `./`，可部署在域名根目录或任意子路径。

离线单文件：

```bash
npm run single
```

生成 `dist/standalone.html`，照片、缩略图、海报、两首 BGM 和信件样式全部内联。单文件不依赖网络，适合直接发给对方离线打开，但文件较大。

## 质量入口

- `?quality=high`：电影级完整版
- `?quality=low`：移动端优化 3D
- `?quality=medium`：中间档
- `?quality=compat`：映射到轻量 3D 档
- `?adaptive=0`：关闭自动画质切换，便于复测
- `?fallback=1`：静态兼容贺卡
- `?diag=1`：应用内诊断面板
- `/diag.html`：独立诊断页，不依赖 Three.js
- `?bulblights=0`：关闭树冠局部灯，用于开灯前后对照
- `?letter=ivory|midnight|memoir`：切换信笺主题

## 目录

```text
src/
  App.js                 场景启动、灯光预算、编译、魔法、照片与信件入口
  config.js              标题、照片、信件、音乐和功能开关
  core/                  相机、画质、资源、启动、后期、渲染健康
  world/                 树、森林、木屋、雪地、礼物、装饰、星星、丝带
  effects/               魔法光流与彩蛋状态机
  audio/                 双场景 BGM 与音效
  ui/                    照片层、信笺、诊断、静态贺卡
public/
  loading-poster*.webp   三套干净首屏海报
  fallback-scene.webp    兼容贺卡场景图
  diag.html              独立诊断页
tools/                   海报、单文件、性能、发布审计和截图脚本
reports/                 性能、发布审计、网络与验收报告
docs/                    参考分析、替换教程、复测指南、回滚与许可记录
```

## 个性化

所有用户可改的文字和开关集中在 `src/config.js`：

- 网站标题、眉题、副标题、收件人称呼、祝福、页脚、纪念日期
- 照片数组：`file`、`id`、`order`、`aspect`、`title`、`date`、`place`、`note`
- 信件：称呼、标题、英文题签、正文、署名、日期、主题、是否启用
- 音乐：开关、音量、曲目
- 功能：照片、信件、星星彩蛋、诊断入口

替换步骤见：

- `docs/tutorials/照片和音乐替换教程.md`
- `docs/tutorials/私人信件编辑教程.md`

## 测试与报告

```bash
npm test
node tools/v8-release-audit.mjs
node tools/v8-perf-audit.mjs
```

- `npm test`：单元测试
- `reports/v8-performance.json`：桌面与移动视口的 headless 性能基线
- `reports/v8-release-audit.json`：发布回归结果与截图路径
- `reports/v8-network-audit.md`：域名、DNS、TLS、GitHub Pages 与备用镜像实测
- `reports/v8-mobile-compat.md`：移动端与微信兼容整改记录
- `reports/v8-acceptance.md`：验收结论、证据与未验证项
- `docs/tutorials/手机复测指南.md`：用户用手机复测的完整步骤

headless 数值只用于回归比较，不是真实手机或微信性能。真实设备证据必须由用户手机上的诊断报告补齐。

## 部署

V8 的部署目标是 GitHub Pages 仓库 `evergreen-tree-v6` 的 `gh-pages` 分支下的独立 `v8/` 子路径。

```bash
npm run build
# 将 dist/ 内容复制到 gh-pages worktree 的 v8/
# 提交并推送 gh-pages 分支
```

部署后检查：

```text
https://xiaoyao109.github.io/evergreen-tree-v6/v8/
https://xiaoyao109.github.io/evergreen-tree-v6/v8/diag.html
https://xiaoyao109.github.io/evergreen-tree-v6/v8/assets/index-*.js
```

不要覆盖 `v7/` 或根目录。正式分享入口与备用入口的评估见 `reports/v8-network-audit.md`。

## 已知限制

- 已确认目标手机为 Honor Magic6 Pro、微信为最新版；系统浏览器具体版本、运营商和 Wi-Fi/移动网络仍需在真机上记录。
- 没有第三方托管账号或授权，Cloudflare Pages、Vercel、Netlify 和国内对象存储/CDN 尚未部署；GitHub Pages 是当前唯一公开入口。
- 静态兼容贺卡目前是“场景海报 + 轻雪 + CSS 魔法”，不是严格意义上的多层 2.5D 独立森林和木屋层。
- 项目中的照片是占位图，信件是占位文案；真实双人合照和最终信件需要用户自行替换。
- 公开静态网站没有真正的访问权限保护。正式上传私人照片和信件前，请确认公开访问风险。

## 许可

第三方素材、字体、音乐和设计参考的许可记录见 `docs/第三方素材与音乐许可记录.md`。未确认许可的参考图只用于设计分析，不进入公开构建。

