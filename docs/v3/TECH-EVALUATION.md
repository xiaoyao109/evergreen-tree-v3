# 版本 A 的 TypeScript 工程评估

## 一、版本 A 的工程结构

版本 A 在 `vA-christmas-memory-tree`，技术栈是 TypeScript + Vite + Three.js。核心模块：

- `src/core/App.ts`：应用装配、渲染循环、事件入口。
- `src/scene/ChristmasTree.ts`：树体骨架与针叶。
- `src/shaders/foliage.ts`：针叶的顶点与片元 shader。
- `src/scene/Star.ts`：树顶星。
- `src/effects/MagicParticles.ts`：点星粒子。
- `src/features/ribbonLayout.ts`：丝带布局的纯函数。
- `src/features/MemoryRibbon.ts`：照片卡与交互。
- `src/scene/TreeDecor.ts`：装饰球与灯串。
- `src/config/rendering.ts`：渲染参数。

这套结构最值得学的不是“用了 TypeScript”，而是它把“布局计算”和“场景对象”分开了。`ribbonLayout.ts` 只接收照片数量、比例、视口预设，返回每张卡的位置、朝向、尺寸；`MemoryRibbon.ts` 只负责把返回的数据变成 Three.js 对象。这样布局可以单独测试，也可以在不碰渲染的情况下换算法。

## 二、V3 吸收了什么

### 1. 布局纯函数

V3 的 `src/world/ribbonLayout.js` 直接沿用这个思路：输入照片数量、比例、预设，输出位置、角度、宽高、reveal 顺序。它不引用 Three.js，不引用 DOM，可以在 Node 里单独跑。

这不是形式上的“函数拆分”，它带来两个实际好处：

- 调螺旋参数时不用改场景代码，改 `tStart`、`tEnd`、`turns`、`radiusPad` 就能看到结果。
- 测试可以断言“第 i 张的 t 是否递增”“卡片是否在树轮廓外”，不需要起浏览器。

### 2. 针叶的 InstancedMesh 与 shader

A 的 `ChristmasTree.ts` 用 `InstancedMesh` 铺针叶，`foliage.ts` 用 shader 做风、光、遮蔽。V3 的 `needleTree.js` 保留这个方向，但把参数按 B 的树形重算：

- 90,000 片针叶，15 层，树高 8.85，底半径 3.22。
- 每片针叶是窄长平面，随机长度、宽度、朝向、下垂角。
- shader 里做半球遮蔽、暖光、光波推进。
- 内层再加 2,700 簇暗枝叶，填满树芯。

A 的针叶更细、更密，适合近景；B 的树更高、更宽，需要更大的针叶和更强的内层填充。V3 取的是两者的中间值。

### 3. 配置集中

A 把渲染参数放在 `config/rendering.ts`，V3 放在 `src/config.js`：树、星、丝带、灯光、雾、相机、质量档都在一处。调视觉时不用满项目搜数字。

### 4. 部署

A 的 `.github/workflows/deploy.yml` 是 GitHub Pages 的标准做法。V3 重写了一份更小的 workflow：`npm ci`、`npm run build`、`upload-pages-artifact`、`deploy-pages`。没有照搬 A 的构建缓存与矩阵，因为 V3 只有一个目标。

## 三、V3 没有吸收什么

### 1. 没有整体迁移到 TypeScript

V3 仍是原生 JavaScript + JSDoc。原因不是 TypeScript 不好，而是这次的任务是视觉与叙事重构，不是工程迁移。整体迁移会带来：

- 所有 `.js` 改名 `.ts`，Vite、ESLint、测试脚本、Playwright 工具都要跟着改。
- Three.js 的类型与控制流类型经常需要断言，迁移期会出现大量 `as`。
- 视觉迭代会被类型错误打断，降低这次最需要的试错速度。

所以 V3 选择“保留 JS，但在关键模块写清楚 JSDoc 契约”：`ribbonLayout.js` 的输入输出、`Ribbon.js` 的 item 结构、`App.js` 的 stats 返回，都有注释。这样至少让后来接手的人知道边界在哪。

### 2. 没有沿用 A 的照片数据与 UI

A 的照片、文案、说明面板是它自己的叙事；V3 用 B 的八张冬夜记忆与新的片尾文案。A 的 `MemoryRibbon.ts` 更偏“照片墙”，V3 需要“沿丝带逐张揭晓”，交互模型不同，直接复用会打架。

### 3. 没有沿用 A 的相机

A 的相机更近、更仰，适合看单株树；V3 需要看到雪原、木屋、路灯、礼物，还要在焦点模式里贴近照片。两套相机的基准半径、phi、目标点都不同，V3 在 B 的 `CameraRig` 上重写了焦点接管。

### 4. 没有沿用 A 的 shader 噪声

A 的针叶噪声更细，适合它的针叶尺寸；V3 的针叶更大，直接套会让整棵树看起来像砂纸。V3 重写了噪声频率与遮蔽曲线。

## 四、TypeScript 的实际收益与成本

收益：

- 编译期能抓到“字段名写错”“参数顺序反了”“可空没处理”这类错误。V3 这次遇到的 `smoothstep` 单参/三参问题，如果有类型签名，第一次调用就会报错。
- 配置对象有类型，改参数时能看到哪些字段是必填。
- 重构 `Ribbon` 的 item 结构时，编译器会列出所有引用点。

成本：

- 迁移工作量大约是所有源码文件加一遍类型，再修一轮 `any` 与断言。
- Three.js 的 `Object3D`、`Material`、`BufferGeometry` 类型层次深，很多地方需要泛型或断言，迁移不等于“免费的安全”。
- 这次的时间预算优先给视觉迭代与真实浏览器验收，类型迁移会挤占这部分。

结论：TypeScript 值得做，但不该在这次融合里做。正确的顺序是先把视觉与叙事定下来，再做类型化，否则会把大量时间花在“给一个还会改的结构写类型”上。

## 五、如果继续演进，建议的迁移路径

1. 先在 CI 里加 `tsc --noEmit --allowJs --checkJs`，用 JSDoc 做渐进检查，不要求改名。
2. 把 `ribbonLayout.js`、`utils/math.js`、`config.js` 三个纯模块改成 `.ts`，它们没有 Three.js 类型包袱，收益最高。
3. 再迁移 `Ribbon.js` 与 `Star.js`，给 item、uniforms、材质参数写接口。
4. 最后迁移 `App.js` 与 `WinterScene.js`，这两个依赖最多，放在最后。
5. CI 增加两步：`npm run build` 与 `node tools/v3-audit.mjs`。类型检查与真实浏览器验收分开，前者快，后者慢。

## 六、V3 当前的工程边界

- 无框架，原生 ES Modules，Vite 7 + Three.js 0.187。
- 源码 20 个左右的模块，按 `core / world / effects / ui / utils / content` 分层。
- 布局、数学、照片数据是纯模块，可以在 Node 里测。
- 场景对象不直接读 DOM；UI 通过 `UI.js` 的接口更新。
- 四幕时间线只在 `EasterEgg.js`，App 只做接线。
- 构建有两条：网页版（照片外链）与离线单文件（照片内联）。

这套边界不是 TypeScript 带来的，是模块拆分带来的。TypeScript 会让边界更硬，但边界本身已经在了。

## 七、一句话总结

版本 A 值得学的是“把布局做成纯函数、把针叶做成实例化、把参数收进配置”，不是“必须用 TypeScript”。V3 吸收了前三点，把 TypeScript 留作下一步；这次先把树、星、丝带和四幕叙事做对。
