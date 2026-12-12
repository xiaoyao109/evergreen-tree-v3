# V9.1 信笺设计系统 / Stationery Design System

项目：Evergreen Nocturne《长夜常青》
方向：British Heritage Christmas Stationery
最终主题：`evergreen`（方案 A — The Evergreen Letter）
版本：V9.1 · 2026-12-12

本文件是后续修改信笺时的单一设计依据。新增组件、替换信件内容或调整动画，应先核对这里的色彩、字体、结构、材质与状态机，再动 CSS。

---

## 1. 方向选择

三套完整方向都可在 `stationery.html` 查看，并通过 `?letter=evergreen|midnight|keepsake` 在真实信件中切换。

| 方向 | 信封 | 金属 | 封蜡 | 纸张 | 判断 |
| --- | --- | --- | --- | --- | --- |
| A The Evergreen Letter | 深森林绿 | 古金 | 酒红 | 暖象牙 | **最终采用**：与冬夜森林、暖金灯光、酒红装饰同源，情绪最完整 |
| B The Midnight Christmas Letter | 午夜蓝 | 香槟金 | 古金/酒红 | 奶油白 | 更安静，但和现有场景的暖金树灯光略脱节 |
| C A Christmas Keepsake | 暖象牙 | 古金细线 | 深酒红 | 暖象牙 | 文学感强，但深绿信封的“礼物感”更符合首次打开体验 |

最终理由：A 在桌面和手机上都能维持深绿/古金/酒红的三色关系；字标在深绿上对比最好；封蜡与树上的酒红装饰形成呼应；不需要改变现有场景的灯光体系。

## 2. 色彩 Tokens

### A · Evergreen（正式）

- 信封亮面：`#174636`
- 信封中间：`#123d31`
- 信封暗部：`#0a2a21`
- 古金：`#c8a15c`
- 古金高光：`#efd8a1`
- 古金暗部：`#8c6738`
- 酒红封蜡：`#6e202b`
- 封蜡暗部：`#421019`
- 信纸亮面：`#fbf2df`
- 信纸中间：`#f3e9d2`
- 信纸暗面：`#e5d5b5`
- 正文墨色：`#362b21`
- 正文次级：`rgba(54,43,33,.66)`
- 细线：`rgba(122,91,50,.24)`

### B · Midnight

- 信封：`#101c33` → `#081225`
- 金属：`#d8c08c` / `#f4e5bd`
- 封蜡：`#8c6738`
- 信纸：`#f1e6cf` → `#e2d2b4`

### C · Keepsake

- 信封：`#eadcc2` → `#cdb894`
- 金属：`#a98045` / `#d8b777`
- 封蜡：`#64272a`
- 信纸：`#f7efdf` → `#e9dac0`

> 金色只用于小面积：字标、细线、压印、封蜡边缘。禁止大面积金色渐变、外发光或镜面反射。

## 3. 字体系统

### 英文字标与书法

| 用途 | 字体 | 许可 | 文件 |
| --- | --- | --- | --- |
| 主字标 / 封面 / 落款 | Pinyon Script | SIL OFL 1.1 | `PinyonScript-Regular.woff2` / `PinyonScript-OFL.txt` |
| 候选 B / 装饰性字标 | Great Vibes | SIL OFL 1.1 | `GreatVibes-Regular.woff2` / `GreatVibes-OFL.txt` |
| 英文题签 / 日期 / 小字 | Cormorant Garamond | SIL OFL 1.1 | `CormorantGaramond.woff2`、`CormorantGaramond-Italic.woff2` |
| 英文辅助 | EB Garamond | SIL OFL 1.1 | `EBGaramond.woff2` |

- 运行时字体均从 `public/assets/fonts/` 本地托管，WOFF2 拉丁子集；不请求 Google Fonts。
- 最终主字标是独立 SVG 轮廓，**不依赖运行时字体**，因此首屏字标不会因字体加载闪烁。
- `font-display: swap` 只用于正文辅助英文字体；字标 SVG 不受影响。

### 中文正文

- 回退链：`"Songti SC", "Noto Serif SC", "Source Han Serif SC", "SimSun", serif`
- 不打包中文字体：避免 10MB+ 字体阻塞首屏；系统宋体覆盖完整，用户换正文不会缺字。
- 中文标题与正文均不使用花体；花体只用于英文题签和落款。

## 4. 字标系统

### 最终字标

- 主横版：`public/assets/typography/merry-christmas.svg`
- 竖版：`public/assets/typography/merry-christmas-stacked.svg`
- 生成器：`tools/build-wordmarks.mjs`（opentype.js 1.3.4，已写入 devDependencies）
- 轮廓来源：Pinyon Script（OFL）合法转换；字距、首字母比例、行间关系在生成器中调整。
- 视觉：古金线性渐变 + 极轻压印暗边；没有外发光、没有位图。
- 可访问性：SVG 保留 `<title>` / `<desc>`；HTML `<img>` 有 `alt="Merry Christmas"`。

### 三个候选

| 候选 | 文件 | 特征 | 结论 |
| --- | --- | --- | --- |
| A Copperplate | `merry-christmas.svg` / `-stacked.svg` | 最接近 English Roundhand，粗细对比清晰，首字母克制 | **正式采用** |
| B Decorative | `merry-christmas-decorative.svg` / `-horizontal.svg` | 首尾延伸更浪漫，适合大字号封面 | 作为午夜主题备选 |
| C Modern Classical | `merry-christmas-modern.svg` / `-stacked.svg` | 更紧凑、手机可读性最好 | 作为 keepsake 主题备选 |

### 主题联动

`Letter.applyWordmark(theme)` 会同步替换：

- `.env-wordmark`
- `.paper-wordmark`
- `.env-peek-wordmark`

映射：evergreen → A；midnight → B 横版；keepsake → C。

## 5. 信封结构

从后到前：

1. `.env-back`：完整后片 + 纸纤维 + 底部阴影 + `.env-liner` 植物内衬 + `.env-back-crest`
2. `.env-peek-window`：裁剪窗口，`overflow:hidden`，保证预览信纸只能从信封上沿抽出，不会从上方溢出
3. `.env-letter-peek`：预览信纸，`left/right: 6.5%`、`top: 0`、`height: 100%`，是一整张从封内抽出的信纸，不是贴在封面的小卡片；含酒红小纹章、字标、`写在这个圣诞夜`、细线、两段摘要和底部星饰；初始 `translateY(-103%)`，打开时回到 0。手机端摘要限高并渐隐，保留底部署名星饰。
4. `.env-front`：完整绿色纸面，`clip-path:none`，不再用 V 形挖空；只保留两侧极淡折痕、顶部压暗、底部金线。
5. `.env-flap`：45% 高的三角翻盖，内含 `.env-flap-front`（绿色正面）、`.env-flap-liner`（植物内衬）和 `.env-flap-edge`（纸边）；层级为 front 2 / peek-window 3 / flap 4。
6. `.env-seal`：封蜡按钮，压住翻盖尖端；点击热区覆盖整张信封。

### 正面构图

- 题签：左上 8%，top 9%，最大宽度 34%，`EVERGREEN · NOCTURNE`
- 封蜡：水平居中，top 33%；桌面 76–108px，手机 76px，≤380px 70px
- 字标：左 8%，top 48%，宽 66%（手机 70%）
- 收件人：左 8%，bottom 13.5%
- 备注：左 8%，bottom 6.8%，最大宽度 62%
- 小纹章：右 7.5%，bottom 7.2%
- 底部 1px 金线：前片 `::after`

### 翻盖与内衬

- 翻盖高 45%，`transform-origin: top center`，打开到 `rotateX(-138deg)`，停在信封上方而不是向下扣回正面。
- `.env-flap-front` 与 `.env-flap-liner` 共用同一平面；打开时正面在 0.28–0.66s 淡出，植物内衬在 0.42–0.82s 淡入，保证深绿纸背过渡到金色线稿内衬，而不是突然消失。
- `.env-flap-edge` 只保留一圈 1px 暖金边，表现纸边厚度；不再让整块翻盖在 90° 后直接消失。
- 信封后片 `overflow:hidden`，内衬不会越过纸边；预览信纸由独立的 `.env-peek-window` 裁剪。
- 旧 V7 `.env-letter-peek span` 的装饰横线规则已移除，避免新版纹章、星饰被渲染成 1px 色条；`.env-front` 的旧 V 形 `clip-path` 也已在 stationery.css 中显式覆盖为 `none`。

## 6. 封蜡

- 文件：`wax-seal.svg`（酒红）、`wax-seal-gold.svg`（古金）
- 结构：不规则外轮廓 + 边缘高光 + 内部暗部 + 松枝星纹 + 蜡质颗粒（clip 到外轮廓内）
- 尺寸：桌面 76–108px；手机 76px；≤380px 70px；点击热区至少 44×44 CSS px（实际按钮大于视觉）
- 交互：hover/focus 放大 1.045；打开时 `translate(-50%,-66%) scale(.82) rotate(-4deg)` 并淡出
- 声音：`StationerySound.wax()`，WebAudio 低通噪声 + 高频碎屑，音量约 0.02–0.045

## 7. 纸张与内衬

### 信封纸

- 高克重棉纸：`linear-gradient` 纸面 + `paper-fibre.svg` 固定种子纤维，`soft-light`，opacity 0.3
- 纸厚：`box-shadow` 0 2px / 0 5px 的窄亮边与暗边；不依赖大面积模糊
- 折线：前片左右 5.1% 各一道极淡竖向折痕；不再是 31° 的大 V 对角线
- 边缘：1px 半透明暖白内描边，避免“塑料卡片”

### 信纸

- 暖象牙：`#fbf5e8 → #f3ead7 → #e6d6bb`
- 纤维：`paper-fibre.svg`，390px tile，opacity 0.5，`multiply`
- 纸边：三层 inset 线（17px / 7px / 1px），不做撕裂
- 水印：中央 6° 旋转纹章，opacity 0.035
- 厚度：`0 2px 0`、`0 7px 0 -1px`、大范围柔和投影
- 信纸顶部：小纹章 → `A LETTER FOR YOU` → 字标 → 中文标题 → 称呼 → 细线

### 内衬

- `liner-botanical.svg`：松枝、松果、冬青、星点的原创线稿
- 深绿底 + 古金线，透明度低；打开后先看到内衬，再看到信纸
- 不直接使用第三方圣诞图标

## 8. 书信排版

| 元素 | 桌面 | 手机 |
| --- | --- | --- |
| 信纸宽度 | `min(770px, 94vw)` | 100% |
| 内边距 | `clamp(38px,5.5vw,76px)` 上下，`clamp(28px,5.2vw,78px)` 左右 | 32px 24px 42px |
| 中文标题 | `clamp(27px,3.6vw,40px)` | `clamp(24px,7vw,31px)` |
| 正文 | `clamp(15.5px,1.48vw,17px)` / 1.98 | 16px / 1.92 |
| 称呼 | 16–18px | 16.5px |
| 段距 | 16px | 14px |
| 首行缩进 | 2em（首段不缩进） | 同 |
| 落款 | 16px，右对齐 | 15px |
| 日期 | 10px，字距 0.18em | 同 |
| 拉丁签名 | Pinyon 24–34px，右对齐，-2° | 同 |

- 正文使用 `text-align: justify` + `inter-ideograph`，中文标点不悬挂到纸外。
- 短信用纸高度自动收缩（手机实测 31 字 → 610px 高），不强行撑满屏幕。
- 长信 `max-height: 100%` + `overflow-y:auto`，落款与日期可滚动到达；实测 804 字 → 826px 视口 / 2076px 内容。
- 关闭按钮 `position:sticky; top:0`，带纸色底和左右 padding 的小 chip，长信滚动时正文不会从按钮下方穿过；桌面和手机都保持可点击。

## 9. 动画状态机

`Letter` 状态：

- `closed`：不可见，`inert`
- `envelope`：信封居中，封蜡可聚焦
- `opening`：火漆松开 → 翻盖抬起到 `rotateX(-138deg)` → 绿色正面淡出、植物内衬淡入 → 预览信纸从裁剪窗口抽出
- `reading`：信封淡出，信纸接管；BGM 不重置
- `closed`（返回）：清计时器、移除 `is-opening` / `is-sealed-break`、焦点回到触发按钮

时序（正常 motion）：

- 点击后 0–550ms：封蜡缩放/旋转、淡出
- 0–1240ms：翻盖沿顶边折线抬起到 -138°
- 0.28–0.66s：翻盖绿色正面淡出；0.42–0.82s：植物内衬淡入
- 0.35–1.55s：预览信纸从信封内部上移到位
- 1700ms：切换到 `reading`；信封开始淡出
- 1700–1940ms：信纸 opacity 在 240ms 内完成；transform 550ms 完成

`prefers-reduced-motion: reduce`：所有 transition 降为 0.01ms，1700ms 缩短为 30ms，仍保留状态与可访问性。

首次打开：字体/纹理不阻塞圣诞树首屏；信件资源在用户进入回忆场景后再加载（浏览器按需请求）。SVG 字标本身不依赖字体加载。

## 10. 阅读环境

- 背景：深绿冬夜 + 暖金径向光斑 + 少量雪花；不是纯黑蒙层
- `letter-backdrop` 在 `reading` 状态切换为更暖的琥珀光：中心暖光 + 底部木色反射，降低对比但保留纸张边缘
- 信封打开阶段阅读纸保持完全透明，只让预览纸出现；进入 `reading` 后阅读纸在 240ms 内显现，避免两张纸叠影
- 背景 3D 降频：由现有场景的可见性/质量策略负责；信件本身不启动 Three.js
- BGM 连续：`Letter` 不调用 `MusicManager.stop()`；音效是独立 WebAudio 短音，不替换 BGM
- 信纸是视觉中心：最大宽度 770px，暖象牙底，正文深褐，不用高饱和装饰

## 11. 组件与文件

```
src/ui/stationery/stationery.css   # 主站 + lite 共用信笺样式
src/ui/stationery/lab.css          # stationery.html 设计对照页
src/audio/StationerySound.js       # 封蜡/纸张 WebAudio 短音
src/ui/Letter.js                   # 状态机、内容填充、主题、字标联动
src/config.js                      # letter.* 私人内容
public/assets/fonts/               # WOFF2 + OFL
public/assets/typography/          # SVG 字标横/竖版
public/assets/stationery/          # 纹章、内衬、纤维、封蜡、松枝
tools/build-wordmarks.mjs          # 字标生成器
tools/build-stationery-svgs.mjs    # 纹章/内衬/纤维/封蜡生成器
stationery.html                    # 三方向对照原型
```

主站与 lite 都通过 `src/main.js` / `src/lite/main.js` 导入同一个 `stationery.css`；HTML 使用同一套 class；`Letter.js` 与 `config.js` 共享。没有第二套信件实现。

## 12. 内容配置

所有私人内容集中在 `src/config.js` 的 `letter`：

```js
letter: {
  enabled: true,
  theme: 'evergreen',
  kicker: 'A LETTER FOR YOU',
  envelopeKicker: 'EVERGREEN · NOCTURNE',
  title: '写在这个圣诞夜',
  recipientName: '亲爱的你',
  envelopeNote: '这一封信，想在圣诞夜交给你',
  envelopeHint: '轻触火漆 · 拆开这封信',
  salutation: '给亲爱的你：',
  paragraphs: ['...'],
  closing: '圣诞快乐。',
  signatureLatin: 'Ever yours',
  signature: '一直站在你身边的人',
  date: '2026 · 圣诞夜'
}
```

替换规则：

1. `paragraphs` 可放任意段数；每段是纯文本，不用 HTML。
2. 中文可任意替换，不需要重新生成字体子集（系统宋体回退）。
3. 英文签名 `signatureLatin` 可留空；留空会隐藏。
4. 不要填真实姓名、地址、纪念日，除非本人明确提供并同意公开。
5. `theme` 可改为 `midnight` / `keepsake`；字标与色板会自动切换。
6. 改完执行 `npm run build`，再在手机宽度检查短/中/长文。

## 13. 性能与资源

- 字体：5 个拉丁 WOFF2，合计约 273KB；不阻塞首屏（字标 SVG 不依赖字体）。
- 字标 SVG：约 14–21KB/个；页面只按主题加载一个信封字标 + 一个信纸字标（同一文件可能复用缓存）。
- 信笺 SVG：纹章 4.3KB、内衬 10KB、纤维 11KB、封蜡 6.5KB；总量小于 40KB。
- 无第三方图片、无视频、无 Canvas；信件动画全部 CSS/SVG，不启动 Three.js。
- 首屏：`index.html` 的封面字标是静态 SVG，`loading` 层不等待信件模块。
- 兼容版：`lite.html` 使用同一套 CSS/HTML 结构；不加载 Three.js。

## 14. 视觉审查结论

最终方案 A 通过以下检查：

- 字标在深绿信封和暖白信纸上都清晰；手机 390px 可读。
- 烫金是“压进纸里”的窄高光，不是外发光。
- 封蜡有真实不规则边缘与厚度，不是圆形按钮。
- 信封有前片/后片/翻盖/内衬/信纸五层；打开时信纸不穿过未开的翻盖。
- 信纸短/中/长文均不裁切落款；长文可滚动。
- 主站与 lite 使用同一套信件系统；没有第二份不一致的 CSS。
- 参考摄影未进入部署包；字体许可已随包提供。

已知限制：

- 真实 Honor Magic6 Pro / 最新版微信仍需人工真机复核；本文件的移动矩阵为 Chromium 设备仿真，不冒充真机。
- `paper-fibre.svg` 是二维纤维近似，不是真实纸张扫描；高倍放大可见线条，正常阅读距离干净。
- 中文使用系统宋体回退，不同 Windows/macOS/微信字体渲染会有细微差异；这是为了避免中文字体阻塞首屏。
