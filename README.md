# 长夜常青 · Evergreen Nocturne V4

一棵可以走近看的圣诞树：饱满的冷杉树冠、树顶的五角星、沿三维丝带逐张亮起的 12 张回忆照片，以及从冬夜到告白的四幕叙事。

- V4 预览：https://xiaoyao109.github.io/evergreen-tree-v4/
- V3 预览：https://xiaoyao109.github.io/evergreen-tree-v3/
- V3 仓库：https://github.com/xiaoyao109/evergreen-tree-v3
- V3 基线提交：`6d6f68a`，标签 `v3-final`
- V4 分支：`v4`

## V4 改了什么

- 树冠从“针叶贴骨架”改为“影像枝叶簇 + 多层体积 + 近景细枝”，正常视角不再稀疏。
- 删除规则圆锥森林、木屋和路灯，改为远景树线、指数雾和月光。
- 礼物改为圆角带盖礼盒、纸张纤维、缎带和接触阴影。
- 默认照片从 8 张增加到 12 张，全部不同。
- 丝带按照片数量自适应布局，12 张约 2.15 圈，24 张约 2.92 圈。
- 彩蛋结束时间动态计算，不再固定 2.95 秒。
- 手机竖屏独立相机、照片碰撞剔除和底部说明卡。
- Film Grain 默认降到极轻，支持 `?grain=0|light|original`。

## 快速开始

```bash
npm install
npm run dev
```

需要 WebGL2 的现代浏览器。构建：

```bash
npm run build
```

产物在 `dist/`，`base` 为 `./`，可以放在任意子路径。

## 测试

```bash
npm test
npm run e2e
```

`npm test` 覆盖 1/8/12/16/20/24 张布局和时间线。
`npm run e2e` 覆盖桌面 12 张、手机 12 张、逐张焦点和 24 张压力模式。

V3 的旧审计保留为 `npm run e2e:v3-legacy`。

## 替换照片

照片放在 `src/assets/photos/`，缩略图放在 `src/assets/photos/thumbs/`。
标题、日期、描述和宽高比在 `src/config.js` 的 `photos` 中维护。
支持 1、8、12、16、20、24 张；默认交付 12 张。

## 报告与截图

- `docs/V4-视觉整改报告.md`
- `docs/V4-测试与性能报告.md`
- `docs/V4-资产许可与来源.md`
- `docs/V4-整改对照.md`
- `docs/V4-回滚与部署.md`
- `docs/images/`：桌面、手机、画质、颗粒、数量压力和 V3 对比截图
- `docs/video/v4-key-animation.mp4`：关键动画录屏

## 许可

Three.js 为 MIT。照片和树体枝叶纹理为 AI 生成占位素材。详见 `docs/V4-资产许可与来源.md` 和 `public/THIRD-PARTY.txt`。
