# V8 性能优化报告

## 一、测试条件

- 机器：当前 Windows 开发机
- 浏览器：Playwright Chromium 1.65.2 + 本机 Chrome
- 图形后端：ANGLE D3D11，NVIDIA RTX 5060 Laptop（headless）
- 桌面：1440×900，DPR 1，高画质
- 移动：390×844，DPR 2，低画质，移动 UA
- 网络：本地静态服务，未加真实移动网络节流
- 电源：AC，未降频

重要：以下都是 headless 回归数据，不是真实手机、微信或国内移动网络性能。不能把 177 FPS 写成手机帧率。

## 二、V7 与 V8 同机位对比

| 指标 | V7 移动低画质 | V8 移动低画质 | 变化 |
| --- | --- | --- | --- |
| Draw Calls | 161 | 131 到 141 | 下降约 12% 到 19% |
| 三角形 | 620,954 | 454,392 到 469,824 | 下降约 24% 到 27% |
| 森林对象 | 0（旧 stats 未统计） | 9 个可见 | 可观测 |
| 首屏 ready | 9.94 秒（冷缓存 headless） | 4.03 秒（同轮对比） | 约减半 |

说明：

- V7 的 `stats()` 没有 `forest` 数组，表中 0 不代表画面没有森林。
- V8 的 131 是单次截图稳定值，141 是性能审计包含延迟编译后的值；差异来自统计时机。
- 首屏时间受缓存、机器负载和 Shader 编译影响，单次数字不能当作真机承诺。

桌面：

| 指标 | V7 桌面低画质 | V8 桌面低画质 | V8 桌面高画质 |
| --- | --- | --- | --- |
| Draw Calls | 156 | 131 | 158 |
| 三角形 | 619,982 | 558,800 | 848,993 |

V7 高画质约 832,025 三角形、约 183 Draw Calls（V7 交付记录）。V8 高画质约 849k 三角形、158 Draw Calls；三角形略高来自中冠补密，Draw Calls 仍低于 V7 高画质。

## 三、最终性能审计

### 桌面高画质

```text
ready: 5.31 s
DPR: 1.25
Canvas CSS: 1440×900
Buffer: 1800×1125
Draw Calls: 158
Triangles: 848,993
Programs: 92
Point lights: 20
Textures: 75
Heap: 约 95 MB
```

### 移动低画质

```text
ready: 2.25 s（热缓存）
DPR: 2.0
Canvas CSS: 390×844
Buffer: 780×1688
Draw Calls: 141
Triangles: 469,824
Programs: 84
Point lights: 9
Textures: 64
Heap: 约 52 MB
```

启动阶段：

```text
移动 shader-compiled core-scene: 约 0.57 到 0.81 s / 36 programs
移动 textures-warmed: 35 张 / 约 0.07 s
移动 first-frame: 约 2.0 到 3.9 s
```

冷缓存下移动首帧曾达到约 6 秒，热缓存约 2 到 4 秒。真实手机通常更慢，必须用真机诊断报告确认。

## 四、做了什么

### 1. 点光预算

移动端从约 20 盏点光降到 9 盏：

- `App.setupLights()` 只保留 treeGlow 和 rimLight
- `Decor.js` 只建 3 盏采样灯和 1 盏 groundWarm
- `innerEmber`、`waveLight` 不加入移动场景
- 木屋 facade fill 和路径灯在移动端跳过

这减少了每个标准材质逐像素计算灯光的次数，是微信卡顿的主要修复之一。

### 2. Shader 编译

原流程在 `startLoop()` 后逐组编译，浏览器首帧又整场编译一次。V8 改为：

1. 等待树冠纹理 `tree.ready`
2. 临时摘下 ribbon 和 magic 组
3. 切到 `post.composer.renderTarget1` 的线性颜色空间
4. `renderer.compileAsync(scene, camera)` 一次编译核心场景
5. `warmGroupTextures()` 提前上传纹理
6. 恢复 ribbon 和 magic，再启动循环

移动端核心编译从约 9.3 秒降到约 0.6 到 0.8 秒（headless）。

### 3. 静态网格合并

新增 `src/world/mergeStatic.js`：

- 木屋的墙、雪、窗、门、冰凌等静态构件按材质合并
- 礼物的盒身、盒盖、缎带按纸张和丝带材质合并
- 不合并 Sprite、InstancedMesh、骨骼和 morph
- 合并失败时保留原对象，不会因为属性不匹配丢模型

结果：

- 移动 Draw Calls 从 207 降到 131
- 桌面 Draw Calls 从 210 降到 144
- 视觉无可见退化

### 4. 树冠密度

V8 一度把移动针叶保留比例降到 62%，虽然三角形下降，但树冠变稀，违反“不能靠删树冠换性能”。最终调整为：

- 针叶保留 84%
- 树枝保留 84%
- 新增 1,800 组中冠小叶簇，补上育层之间的空隙
- 移动三角形约 45 万到 47 万，仍比 V7 的约 62 万低

### 5. 森林兜底

新增两层程序化森林景片，移动 2048×512，桌面 4096×1024。它们不依赖实例森林纹理，资源异常时仍保留背景森林。代价是每层 1 个 draw call，换来微信内不再直接露出空旷雪地。

### 6. 首屏海报

三张干净海报：

- `loading-poster.webp` 1600×900，约 249 KB
- `loading-poster-mobile.webp` 780×1688，约 215 KB
- `loading-poster-landscape.webp` 1688×780，约 238 KB

海报在 Three.js 主程序之前显示，避免白屏和“裸露树干”中间帧。

## 五、没有做什么

- 没有为了性能删除森林
- 没有把移动端分辨率降到 1x 再放大
- 没有强制所有手机进入静态模式
- 没有为了降低三角形让树冠重新变稀
- 没有引入未经真机验证的 Draco、KTX2 或 Meshopt 兼容风险
- 没有把 headless FPS 写成手机 FPS

## 六、仍需真机验证

- 真实普通 Android 的持续 10 分钟帧率
- 微信内置浏览器的 P50 / P10 帧耗时
- 首次打开和冷缓存首屏
- 4G / 5G 下的资源下载时间
- 多次开关彩蛋后的内存和上下文状态
- 页面切后台再恢复
- 横竖屏切换

这些数据需要用户在 `?diag=1` 面板复制报告后才能补齐。
