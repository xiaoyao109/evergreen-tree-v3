# V9.3 公网冒烟记录

采集时间：2026-12-14
脚本：`tmp/v93-public-smoke.mjs`
数据：`reports/v9.3-public.json`

## 入口

- 首页：`https://xiaoyao109.github.io/evergreen-tree-v6/v9.3/` — 200，14,444 bytes。
- lite：`.../v9.3/lite.html` — 200，8,858 bytes。
- stationery：`.../v9.3/stationery.html` — 200，14,375 bytes。
- diag：`.../v9.3/diag.html` — 200，14,459 bytes。
- standalone：`.../v9.3/standalone.html` — HEAD 200，14,513,072 bytes。

## 桌面

- `READY_DEGRADED_3D`。
- 首帧 13,830ms；ready 23,968ms。
- avg 93.7 FPS；p95 12.7ms；long 3；severe 1（796ms）。
- 12 张照片加载；主树纹理 ready；`fir-alt-a`、`fir-alt-b` 纹理 7.5s 超时后 fallback。
- 无失败请求、无页面错误。
- 截图：`shots/v9.3/public/desktop-v9.3-public.png`。

## 手机 390×844

- `READY_3D`。
- 首帧 16,232ms；ready 23,665ms。
- avg 60 FPS；p95 14.1ms；long 3；severe 2（1230ms）。
- 12 张照片加载；森林纹理全部 ready。
- 无失败请求、无页面错误。
- 截图：`shots/v9.3/public/mobile-v9.3-public.png`。

## lite

- 标题“长夜常青 · 轻量礼物”。
- 无失败请求、无页面错误。
- 截图：`shots/v9.3/public/mobile-v9.3-lite.png`。

## 结论

V9.3 公开预览可访问，手机仿真为完整 3D，桌面冷加载为可见但降级的 3D。桌面森林纹理 fallback 已登记为 D-16，正式发布前需处理；真实手机/微信仍未验证。
