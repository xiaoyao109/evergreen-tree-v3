# Evergreen Nocturne V9 · Release Checklist

最后更新：2026-12-12
版本：9.0.0
基线：V8《长夜常青》，V8 线上目录与源码标签保持不变。

## 一句话结论

V9 的工程、自动化测试、独立轻量版和公网预览已经可用；真实 Honor Magic6 Pro 与最新版微信尚未实际打开验证，因此现在只能标记为“技术预览已发布”，不能标记为“正式礼物已验收”。

## 已完成并验证

- V9 独立分支与独立目录，未覆盖 V8。V8 源码仍在 `v8` 分支，V8 线上仍为 `/v8/`。
- `rawDelta` / `simulationDelta` 已拆分：FPS、逐帧耗时、长帧和自动画质使用真实墙钟；动画使用限制步长。
- `FpsMonitor` 提供平均 FPS、逐帧 p50/p95/p99、长帧数、严重卡顿数和恢复跳变排除。
- 首屏严格状态机：`CORE_ASSET_LOADING → SHADER_PREPARING → RENDER_VALIDATING → READY_3D / READY_DEGRADED_3D / READY_LITE / FAILED_*`。
- 首帧校验会检查主树冠对象、树冠纹理或兜底、森林纹理状态、真实 draw calls / triangles、画布尺寸和 WebGL 上下文。
- 森林三张纹理纳入 AssetManager；全部森林纹理失败时仍生成可辨认的程序化森林，不再只剩空雪地。
- 独立 `lite.html` 不导入 Three.js、`App.js` 或 EffectComposer；初始隐藏照片和信件，点星后才揭晓。
- lite 的点击热区已按背景中金色树顶星的实际位置对齐（约 55.5% / 28%），直接点看到的星即可触发；展开后不再重复显示同一句提示。
- 主 JS 404、解析错误、下载超时、WebGL 不可用都会显示海报、`lite.html` 入口和诊断入口。
- 静态贺卡的相册/信件按钮初始隐藏，点星后才出现；此前“直接打开相册和信件”的 P1 已修复。
- 移动低画质使用直接渲染路径，绕过 EffectComposer；实测 390×844 下 358,172 triangles、129 draw calls、DPR 2、buffer 780×1688。
- `npm test` 31/31；`npm run test:e2e` 23/23；`npm run test:faults` 8/8；`npm run test:mobile` 5/5。
- `npm run build` 产出 `dist/index.html`、`dist/lite.html`、诊断页；`npm run build:standalone` 产出 13.01 MB 离线单文件。
- `npm run verify:delivery` 在干净临时目录完成 `npm ci`、单测、生产构建和离线单文件构建，全部返回 0。
- V9 已发布到 `/v9/`；V8 `/v8/`、V7 `/v7/` 和根路径仍返回 200。
- 公网 Honor/微信 UA 模拟可进入 `READY_3D`，但冷启动约 16–22 秒；这是桌面模拟，不是真机结论。

## 已完成但待真机验证

- Honor Magic6 Pro 自带浏览器打开 V9 首屏。
- 最新版微信内置浏览器打开 V9 首屏、点星、音乐、照片和信件。
- 真实 4G/5G、冷缓存、弱网和连续十分钟运行。
- 真实手机上的森林可见性、树冠清晰度、灯光照亮枝叶的效果。
- 真实手机上的星星点击区域、底部按钮、照片丝带和信件滚动。
- 切后台、锁屏、来电、恢复后的音乐与渲染状态。
- `lite.html` 在真实微信内的首次加载、点星惊喜和十二张照片连续浏览。
- 自动低性能转兼容提示是否会在真实设备上出现，以及用户是否理解该提示。

## 尚未完成或明确不足

- 移动低画质仍是约 35.8 万三角形、129 次 Draw Call，未达到任务书中 15–25 万 / 低于 80–100 的建议目标。当前选择是优先保留完整树冠、森林、灯饰和照片，不通过删除场景元素换指标。
- 树冠局部暖光仍然主要基于树体位置和周期角度近似，尚未实现“实际灯泡坐标驱动的离线照明权重或低分辨率光照场”。
- 木屋、雪地、礼盒和信纸仍以 V8 成果为主，尚未完成本轮要求的最终材质精修。
- 魔法流光仍是 V8 五幕结构，尚未完成最后一轮连续性和移动端重塑。
- `?shaderfail=1` 是注入“跳过编译并抛出错误”的测试，不是对真实 GPU 驱动着色器编译失败的完整复现。
- 当前十二张照片仍是项目占位素材；真实合照、收件人称呼、正文、署名和日期尚未替换。
- GitHub Pages 的国内网络长尾仍未解决；没有创建 Cloudflare/Vercel/Netlify 或国内对象存储，也没有自定义域名和备案。
- 公开静态站点上的隐藏星星彩蛋不是访问权限保护。真实私人照片和信件公开前必须由用户明确授权。

## 正式分享阻塞项

1. Honor Magic6 Pro 系统浏览器和最新版微信至少各完成一次真实打开与点星流程。
2. 用户确认照片与信件是否允许公开部署，或改为私密链接/离线单文件交付。
3. 用户确认 GitHub Pages 的冷启动等待是否可以接受；若不可接受，需要提供第三方托管账号、域名或备案条件。
4. 真实照片、信件正文和署名替换完成，并重新执行十二张照片与长文滚动回归。

## 关键入口

- V9 预览：https://xiaoyao109.github.io/evergreen-tree-v6/v9/
- V9 轻量版：https://xiaoyao109.github.io/evergreen-tree-v6/v9/lite.html
- V9 诊断：https://xiaoyao109.github.io/evergreen-tree-v6/v9/diag.html
- V8 原入口：https://xiaoyao109.github.io/evergreen-tree-v6/v8/
- 源码分支：`v9`
- 部署提交：`599754e`（`gh-pages` 的 V9 目录；包含最终 lite 星星点击目标修复）

## 验收记录位置

- `reports/v9-e2e.json`
- `reports/v9-faults.json`
- `reports/v9-mobile-matrix.json`
- `reports/v9-clean-rebuild.json`
- `reports/v9-public-smoke.json`
- `shots/v9/` 下的真实交互、故障、构图和公网截图

