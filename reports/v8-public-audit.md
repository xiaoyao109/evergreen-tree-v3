# V8 公网部署与 Honor 配置测试报告

测试时间：2026-12-12（北京时间）
测试对象：https://xiaoyao109.github.io/evergreen-tree-v6/v8/
部署提交：`96633b8`

## 一、部署结果

V8 已部署到 GitHub Pages 的独立 `/v8/` 子路径，V7 的 `/v7/` 和仓库根路径没有被覆盖。

| 地址 | 状态 | 大小 |
| --- | --- | --- |
| `/v8/` | 200 | 10,937 字节 |
| `/v8/assets/index-C2EwzWRu.js` | 200 | 859,072 字节，gzip 后 234,361 字节 |
| `/v8/assets/style-B0P2i0ZC.css` | 200 | 54,419 字节 |
| `/v8/diag.html` | 200 | 14,459 字节 |
| `/v8/loading-poster-mobile.webp` | 200 | 214,660 字节 |
| `/v7/` | 200 | 未改动 |
| `/` | 200 | 未改动 |

部署后 `git diff HEAD~1 -- v7` 为空。

## 二、网络测量

本机 curl：

```text
HTML  TTFB 0.53 s / total 1.06 s
JS    TTFB 0.32 到 0.90 s / total 0.98 到 2.84 s（热缓存）
CSS   TTFB 0.48 s / total 0.69 s
海报  TTFB 0.69 s / total 1.55 s
```

一次 JS 冷请求出现 17.93 秒长尾。GitHub Pages 当前边缘节点为 `japaneast`，`Cache-Control` 只有 600 秒，静态资源不是长期强缓存。这个长尾可能是手机端“像没有响应”的原因之一，但仍需真机证据。

## 三、Honor Magic6 Pro 配置的 headless 测试

使用 Honor Magic6 Pro 尺寸和 UA，不代表真机：

```text
视口：390×844，DPR 3
Canvas buffer：780×1688
Honor Chrome UA：ready 12.31 s，errors 0，failed 0
Honor 微信 UA： ready 9.79 s，errors 0，failed 0
照片 12 张
森林对象 9 个
Draw Calls 131
三角形 473,964
DPR 2
```

最慢的资源是树冠 PNG：`fir-alt-b` 约 2.6 秒、`fir-alt-a` 约 2.2 秒、`fir-full-photo` 约 1.5 秒。首屏会先显示海报，三维场景约 10 到 12 秒后就绪；真实手机可能更快，也可能更慢。

截图：

- `shots/v8/public/honor-chrome.png`
- `shots/v8/public/honor-wechat.png`
- `reports/v8-public-audit.json`

## 四、结论

- 公网 HTML、JS、CSS、诊断页和海报均可访问。
- Honor 配置的 headless 页面可以正常完成三维场景启动。
- 不能把 9.79 秒或 12.31 秒写成 Honor 真机首屏时间。
- 不能宣布“网站暂无响应”已解决，必须让用户在 Honor Magic6 Pro 的系统浏览器和最新版微信里实际打开。
- 如果真机仍然出现“网站暂无响应”，优先判断是 DNS/TCP/TLS/HTML 返回前失败，还是 HTML 已返回但 JS/资源下载失败；`/v8/diag.html` 用于区分后者。
