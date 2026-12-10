# 长夜常青 · Evergreen Nocturne V3

一棵可以走近看的圣诞树：真实的冷杉针叶、树顶的立体五角星、沿三维螺旋丝带逐张亮起的回忆照片，以及一段从冬夜到告白的四幕叙事。

- 线上预览：https://xiaoyao109.github.io/evergreen-tree-v3/
- 源码仓库：https://github.com/xiaoyao109/evergreen-tree-v3
- 本地单文件：`standalone/evergreen-tree-v3.html`（双击即可离线打开）
- 基线版本：`evergreen-tree`（v29），未改动
- 对照版本：`vA-christmas-memory-tree`（版本 A 源码），未改动

## 这是什么

V3 以版本 B（v29 的 `evergreen-tree`）为主基线，吸收版本 A 的针叶建模、装饰细节、真五角星、四幕揭晓、光波粒子、多比例照片、工程规范与 GitHub Pages 部署，做成一个独立的预览版本。它没有覆盖 v29 的线上产物，也没有改动版本 A 的仓库。

体验分四幕：

1. 初见：只有树、丝带、装饰球、星和冬夜，照片全部隐藏。
2. 点亮：轻触树顶的星，星芒亮起，金色光流沿树体下行。
3. 揭晓：八张照片从丝带底部开始，一张一张显形，形成螺旋长廊；最后出现片尾文案。
4. 回忆：轻触任意照片进入焦点模式，查看标题、日期与一句话；再点树顶的星收起回忆。

## 快速开始

```bash
npm install
npm run dev
```

打开终端提示的本地地址。需要 WebGL2 的现代浏览器。

构建网页版：

```bash
npm run build
```

产物在 `dist/`，`base` 为 `./`，可以放在任意子路径。

构建离线单文件：

```bash
npm run single
```

会先以 `INLINE_PHOTOS=1` 构建，把八张照片内联进 JS，再由 `tools/build-standalone.mjs` 把 CSS 与 JS 全部塞进一个 HTML，输出 `dist/standalone.html`。注意：这一步会覆盖 `dist/` 的网页版产物；要恢复网页版，重新执行 `npm run build`。

## 目录

```text
src/
  App.js                 场景接线、四幕状态、焦点与相机接管
  config.js              树、星、丝带、灯光、雾、相机参数
  content/photos.js      八张回忆的标题、日期、文案与图片映射
  core/                  CameraRig、PostFX、Renderer、shared、循环
  effects/MagicFlow.js   点星爆发、金色光流、扩散光环
  ui/UI.js               标题、提示、片尾、照片说明、无障碍
  utils/                 数学、纹理、DOM
  world/
    needleTree.js        骨架 + InstancedMesh 针叶 + 内层暗枝叶 + 光波 shader
    Star.js              挤出五角星、金属 PBR、halo/core/flare、点光
    Ribbon.js            螺旋丝带、照片卡、逐张 reveal、焦点
    ribbonLayout.js      螺旋布局纯函数与三套视口预设
    EasterEgg.js         四幕时间线
    WinterScene.js       雪原、松林、木屋、路灯、礼物、接触阴影
    Decor.js             四类装饰球与灯串
    Tree.js              树的装配与兼容层
tools/
  v3-audit.mjs           17 项真实浏览器验收
  final-shots.mjs        终版桌面 / 移动截图与性能采样
  record-v3.mjs          关键动画录屏
  compare-shots.mjs      A / B / V3 同视口截图
  standalone-check.mjs   离线单文件验收
docs/                    融合报告、参考拆解、工程评估、测试报告、回滚方案
```

## 验证

```bash
node tools/v3-audit.mjs        # 四幕交互验收，输出 shots/v3-audit.json
node tools/final-shots.mjs     # 终版截图与性能数据
node tools/standalone-check.mjs
node tools/preview-check.mjs   # 线上预览连通性
```

终版结果：17 / 17 通过，无运行时错误；桌面 1440 × 900 空闲 95 draw calls、27.5 万三角形、9 万针叶、60 fps；移动端 390 × 844 揭晓态 142 draw calls、18.4 万三角形、5.4 万针叶、56 fps。

## 部署

仓库内的 `.github/workflows/deploy.yml` 在 `main` 分支更新时执行：

1. `npm ci`
2. `npm run build`
3. 上传 `dist/` 为 Pages artifact
4. 部署到 GitHub Pages

GitHub Pages 的 Source 设为 GitHub Actions。首次部署需要先在仓库 Settings → Pages 中启用。

## 文档

- `docs/V3-FUSION-REPORT.md`：这次融合做了什么、为什么、结果如何
- `docs/VISUAL-REFERENCE-ANALYSIS.md`：R01–R09 逐张拆解与 Three.js 转化
- `docs/TECH-EVALUATION.md`：版本 A 的 TypeScript 工程取舍
- `docs/TEST-REPORT.md`：验收、性能、兼容性与已知限制
- `docs/ROLLBACK.md`：回滚到 v29 的完整步骤

`docs/AUDIT-REPORT.md`、`docs/FIX-LIST.md`、`docs/LIMITATIONS.md` 是 v29 时期的历史记录，保留作对照；其中“首屏必须展示照片”等结论已被 V3 的“点星揭晓”覆盖，不再作为 V3 的验收标准。
