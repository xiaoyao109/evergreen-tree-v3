# 长夜常青 V5｜冬夜圣诞场景重建预览

V5 是从 V4 `ee5a343` 独立分出的预览版本，重点不是再加功能，而是按上一轮七项美术反馈重做树冠、森林、木屋、雪地、灯饰、圣诞元素和礼物。

## 先看什么

- 默认全场景：`screenshots/v5-final-full.png`
- 点星后的照片丝带：`screenshots/v5-open-final.png`
- 单张焦点：`screenshots/v5-focus-final.png`
- 手机竖屏：`screenshots/v5-mobile-high.png`
- 木屋近景：`screenshots/v5-cabin-final.png`
- 树冠装饰近景：`screenshots/v5-decor-final.png`
- 礼物近景：`screenshots/v5-gift-final.png`

演示视频：`screenshots/v5-demo.mp4`。

说明：这段 MP4 是用最终渲染截图合成的关键画面演示，不是浏览器连续录屏。SwiftShader 软件渲染下 CDP 录屏和逐帧截图会严重掉帧或超时，所以没有把合成视频冒充屏幕录制。

## 本地运行

```text
npm install
npm run dev
```

生产构建：

```text
npm run build
```

构建产物在 `dist/`。

## 在线预览

`https://xiaoyao109.github.io/evergreen-tree-v5/`

V4 预览保持可访问：`https://xiaoyao109.github.io/evergreen-tree-v4/`。

## 这一版改了什么

1. 背景从“被删空的树线”改为四层照片冷杉森林，三套树形、朝向抖动和镜像。
2. 树冠从 V4 的水平枝盘改为 27 层轮生主枝、四向冷杉叶簇和二级枝。
3. 灯串改为 4 条螺旋灯带、372 个三层光点、连续金色电线。
4. 雪地改为 150 × 150 米位移网格，带雪脊、雪包、雪堆和浅雪径。
5. 飘雪保留三层，近景雪跟随相机。
6. 新增暖光木屋、屋顶雪舌、冰凌、门、花环、三盏灯笼。
7. 重建 68 个装饰球、36 个松果、18 个铃铛、12 个蝴蝶结和礼物盒。

## 回归

- `npm test` 16 / 16。
- `npm run e2e` 13 / 13。
- 12 张照片、12 张焦点、手机 12 张、24 张压力测试通过。
- draw calls 239，低于 260 上限。

详细记录：

- `docs/V5-视觉整改报告.md`
- `docs/V5-测试与性能报告.md`
- `docs/V5-资产许可与来源.md`
- `docs/V5-已知不足与回滚.md`

## 已知不足

树冠近景仍有叶簇贴图的重复和卡片感；背景只有三套树形；雪面近看仍偏平滑；木屋暖光仍偏橙；松果和铃铛在默认视角偏小；没有真实 GPU / 真机帧率；1440 × 900 近景在软件渲染下可能超时。

这些不影响 V5 作为独立预览，但不能称为完全电影级。

## 回滚

- V4 源码：`v4` 分支，`ee5a343`，标签 `v4-preview`。
- V3 源码：`6d6f68a`，标签 `v3-final`。
- V4 线上：`https://xiaoyao109.github.io/evergreen-tree-v4/`。
- V3 线上：`https://xiaoyao109.github.io/evergreen-tree-v3/`。

V5 使用独立静态仓库和独立预览路径，不覆盖 V4。
