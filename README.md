# 长夜常青 · Evergreen Nocturne V6

一份私人的圣诞礼物：一棵可以走近、点亮、并沿着三维丝带阅读两个人回忆的圣诞树。V6 保留 V5 已经认可的冬夜森林、木屋、雪地、礼物、灯饰和交互架构，把重点放在双场景音乐、双人合照适配、连续照片浏览、隐藏信件和最终交付品质。

- V6 公开预览：https://xiaoyao109.github.io/evergreen-tree-v6/
- V6 源码：https://github.com/xiaoyao109/evergreen-tree-v6 （`main`）
- V5 基线：`3e682ba`，标签 `v5-preview`
- V5 预览：https://xiaoyao109.github.io/evergreen-tree-v5/
- V6 本地分支：`v6`；交付标签：`v6-preview`
- 开发环境：Node.js 20+，现代 Chrome / Edge / Safari，支持 WebGL2 与 Web Audio

## V6 做了什么

- 新增 `src/audio/MusicManager.js` 和 `src/config/audio.js`：两首 BGM 的无缝循环、独立音量、2.4 秒等功率交叉淡化、自动播放失败恢复、后台压低、静音后按当前场景恢复。
- 圣诞场景播放八音盒、钢琴、轻雪橇铃和弦乐；点击树顶星星后切到温暖钢琴与轻弦乐的回忆曲。点击星星、触屏和无障碍入口共用同一套状态逻辑。
- 照片从“文件名排序 + 数组下标匹配文案”改为 `file / id` 映射；照片为空时至少 12 张占位；启动时读取真实宽高比，不拉伸。
- 焦点照片从三维卡片改为“三维背景 + DOM 高清照片层”：轻薄金色相框、`object-fit: contain`、横竖方形自适应、不裁人物头部；支持上一张、下一张、方向键、移动端横向滑动、序号和返回丝带。
- 新增隐藏信件层，入口低调，正文、称呼、日期和落款全部集中在 `src/config.js`，可以一键关闭。
- 对灯线垂度、灯点异步闪烁、森林疏密、木屋接触阴影与炊烟、星星边缘高光、礼物蝴蝶结做了局部精修。树冠轮廓保持 V5；曾尝试的叶簇 UV 旋转因收窄树冠已回退，没有删除 V5 成熟元素。
- 新增照片批量导入脚本，默认去除 EXIF/GPS，生成长边 1800px 主图和 480px 缩略图。
- 增加真实 GPU 冒烟、全流程审计、24 张照片压力测试、真实声音录屏、V5/V6 同机位对比和独立静态部署。

## 快速开始

```bash
npm install
npm run dev
```

打开 `http://127.0.0.1:5173/`。如果浏览器阻止有声自动播放，右下角会出现“开启声音，聆听这个圣诞夜”，点击一次即可；不开启声音也不影响星星和照片。

生产构建：

```bash
npm run build
```

产物在 `dist/`。`base` 为 `./`，可以部署在域名根目录或任意子路径。

离线单文件：

```bash
npm run single
```

生成 `dist/standalone.html`，照片、缩略图和两首 BGM 全部内联，可直接双击用浏览器打开。最终交付副本保存在 `delivery/standalone.html`。

当前最终构建：

- JS：`index-8qSr2ylU.js`，800.54 kB，gzip 214.20 kB
- CSS：`style-TOiobV5u.css`，24.41 kB，gzip 6.03 kB
- 离线单文件：12,128,061 字节
- 公开预览：GitHub Pages HTTP 200，已在真实 Chrome 中走通点星、照片和信件

## 个性化配置

所有用户可改的文字和开关集中在 `src/config.js`：

- 网站标题、眉题、副标题、收件人称呼、祝福、页脚、纪念日期。
- 照片数组：`file`、`id`、`order`、`aspect`、`title`、`date`、`place`、`note`。
- 星星提示、彩蛋文案。
- 信件开关、入口文字、称呼、正文段落、落款和日期。
- 主题色、雪量、画质上限。
- 声音默认开关与音量。

音乐路径、曲名、作者、许可、音量、淡入淡出和场景映射集中在 `src/config/audio.js`。

照片文案使用 `file` 匹配，不再依赖数组下标。即使照片文件顺序改变，文案也不会错位。

## 替换照片

推荐使用批量导入脚本：

```bash
node tools/import-photos.mjs "C:\path\to\our-photos" --out src/assets/photos --clean
```

脚本会：

- 按文件名自然排序；
- 读取真实宽高比，按长边 1800px 输出 WebP；
- 生成 480px 缩略图；
- 默认去除 EXIF、GPS 和相机元数据；
- 输出 `photos.manifest.json` 与 `photos.config.example.js`，方便粘贴到 `src/config.js`。

详细步骤、构图建议、隐私边界和常见错误见 `docs/V6-照片替换教程.md`。

## 音乐

两首 BGM 都是 SeedMusic 生成的原创纯音乐，处理成 52–53 秒无缝循环，随静态构建一起部署，不依赖第三方在线播放接口。

- 圣诞场景：`src/assets/audio/christmas-nocturne.m4a`
- 回忆场景：`src/assets/audio/memory-nocturne.m4a`
- 原始生成文件：`docs/audio-source/`
- 来源、许可、循环处理和替换方法见 `docs/V6-音乐来源与许可.md`

## 测试

```bash
npm test
npm run build
npm run e2e:v6
```

`npm test` 覆盖照片映射、排序、真实宽高比、空照片占位和 12/24 张丝带布局。

先运行 `npm run dev`，另开一个终端运行 `npm run e2e:v6`。审计脚本会连接 `http://127.0.0.1:5173/`，跑桌面、移动端、自动播放受限、音频加载失败、信件、连续浏览和退出彩蛋流程；报告写入 `reports/v6-audit.json`。

24 张照片压力测试入口：

```bash
npm run build:24
npm run preview:24
```

然后打开 `http://127.0.0.1:4174/`；测试夹具在 `tests/fixtures/photos24/`。

真实录屏：

```bash
node tools/record-v6-demo.mjs
```

输出 `shots/demo/v6-egg-real-demo.mp4`。脚本录制真实 Chrome 页面，并从 `MusicManager` 的 WebAudio 总线取实际声音，不是静态截图拼接。

## 隐私边界

公开 GitHub Pages 不提供照片访问权限保护。星星彩蛋、信件入口和 `noindex` 只降低被发现和收录的概率，不是密码、不是登录、不是加密。

如果这棵树要放到公开互联网上，请只使用你愿意被陌生人看到的照片；如果需要真正的私密访问，应改用带服务端鉴权的托管方案。详细说明见 `docs/V6-照片替换教程.md`。

## 目录

- `src/audio/`：Chimes 音效与 MusicManager
- `src/config/`：音乐配置
- `src/content/`：照片模型与异步照片清单
- `src/ui/`：UI、照片焦点层、信件层
- `src/world/`：三维场景、树、灯饰、星星、彩蛋状态机
- `src/assets/photos/`：正式照片与缩略图
- `src/assets/audio/`：正式 BGM
- `docs/`：交付文档、来源说明、对比图、音频原始文件
- `tools/`：构建、导入、审计、录屏、对比图脚本
- `tests/`：单元测试与 24 张压力测试夹具

## 已知限制

- 当前 12 张照片仍是 V5 的 AI 场景占位图，不是用户真实双人合照；正式交付前必须替换。
- 当前音乐是 AI 原创纯音乐，适合私人礼物；若用于公开商业分发，请先按 SeedMusic 平台条款确认授权范围。
- 焦点层对竖版照片的显示面积受手机屏幕宽度限制；在不裁头的前提下，无法让 4:5 竖图占满 19.5:9 手机全屏。
- 真实设备测试覆盖本机 RTX 5060 Laptop 和 Chrome；未覆盖所有手机型号。
- 浏览器自动播放策略因浏览器、系统、省电模式和用户设置而异；代码会显示声音入口，但不保证首次进入一定能自动出声。

完整限制和回滚方案见 `docs/V6-已知限制与回滚.md`。

## 许可

Three.js 为 MIT。照片和树体枝叶纹理为 AI 生成占位素材。两首 BGM 为 SeedMusic 生成的原创纯音乐。第三方依赖和素材说明见 `public/THIRD-PARTY.txt` 与 `docs/V6-音乐来源与许可.md`。
