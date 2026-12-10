# 第三方源码与素材许可

## 运行时

### Three.js

- 版本：`0.187.0`
- 许可：MIT
- 用途：WebGLRenderer、PerspectiveCamera、BufferGeometry、材质、后处理基础对象、数学结构。
- 许可全文：`public/THIRD-PARTY.txt`，构建后会出现在 `dist/THIRD-PARTY.txt`。
- 上游：https://threejs.org

### 项目自有代码

`src/` 下的场景、shader 程序化纹理、UI、音频合成、照片丝带、星环、相机和测试代码，除 Three.js API 调用外，均为本项目编写。

## 开发期工具

- Vite：MIT，构建与开发服务器，不进入运行时。
- Playwright Core：Apache-2.0，仅用于本地真实浏览器测试，不进入运行时分发。
- Node.js：Node.js 项目许可，运行测试和构建脚本，不进入浏览器包。

这些工具不会被打包进 `dist/assets` 的运行时 JS，也不会随单文件版本一起分发。

## 图像

- 12 张照片由图像生成工具制作，作为本项目的占位记忆素材；01–08 沿用 V3，09–12 为 V4 新增。
- 照片文件保存在 `src/assets/photos/`，原图长边 1500，缩略图在 `thumbs/`。
- 运行时没有使用第三方图库、外部字体、HDR、GLTF 模型或音效文件；候选 GLB 仅用于对比，不进入构建。
- 用户替换照片时，需要自行确认照片的著作权、肖像权和场景授权。
- 树体枝叶纹理由 AI 生成冷杉枝照片经 MediaKit 去背后合成，保存在 `src/assets/v4/`；未采用的原始枝叶文件在 `docs/assets-source/v4/`。
- 雪、天空、背景树线、相框、照片背板、金环纹理都是程序化生成，不依赖外部贴图。
- C 方案候选 `Grand festive fir` GLB 为 CC0 1.0，仅存于 `docs/candidates/`，不进入运行时。

## 字体

页面使用系统中可用的宋体/衬线字体和本地无衬线字体栈，未下载或嵌入第三方字体文件。不同操作系统会看到不同的实际字形，这是设计取舍，不是资源缺失。

## 分发建议

如果继续公开部署：

- 保留 `THIRD-PARTY.txt` 或同等 NOTICE。
- 如果替换成用户照片，不要把没有授权的照片放进公开仓库。
- 如果未来引入新的库、字体或素材，在本文件和 `public/THIRD-PARTY.txt` 中追加来源、版本、许可和用途。
