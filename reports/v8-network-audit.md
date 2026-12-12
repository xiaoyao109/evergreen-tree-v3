# V8 网络访问与部署审计

测试时间：2026-12-12（北京时间）
测试机器：当前 Windows 开发机，网络为本地网络
测试对象：V7 GitHub Pages 与 V8 部署路径

## 一、结论先说

1. 本机访问 `https://xiaoyao109.github.io/evergreen-tree-v6/v7/` 返回 HTTP 200，DNS 解析到 GitHub Pages 的四个 IPv4 地址，TLS 握手正常，TTFB 约 0.54 秒。
2. 这只能证明“本机网络可以访问”，不能证明用户手机所在的国内移动网络可以访问。
3. 用户系统浏览器显示“网站暂无响应”，从现象看发生在 HTML 返回之前，属于连接或站点层；前端 WebGL 降级、压缩资源和静态海报都不能直接修复这一层。
4. 当前没有 Cloudflare Pages、Vercel、Netlify、国内对象存储或 CDN 的账号授权，无法创建正式备用入口。没有虚构国内访问成功率。
5. 当前唯一可用的公开入口仍是 GitHub Pages。V8 已部署在独立 `/v8/` 子路径，不覆盖 V7。

## 一·补：V8 实际部署结果（2026-12-12）

- 部署分支：`gh-pages`
- 部署提交：`96633b8`
- V8 页面：https://xiaoyao109.github.io/evergreen-tree-v6/v8/
- V8 诊断：https://xiaoyao109.github.io/evergreen-tree-v6/v8/diag.html
- V7 页面：https://xiaoyao109.github.io/evergreen-tree-v6/v7/（未改动）
- 根路径：https://xiaoyao109.github.io/evergreen-tree-v6/（未改动）

部署后实测：

```text
/v8/                                200   10,937 字节
/v8/assets/index-C2EwzWRu.js        200  859,072 字节（gzip 后 234,361 字节）
/v8/assets/style-B0P2i0ZC.css       200   54,419 字节
/v8/diag.html                       200   14,459 字节
/v8/loading-poster-mobile.webp      200  214,660 字节
/v7/                                200
/                                   200
```

`git diff HEAD~1 -- v7` 为空，V7 目录没有被改动。

curl 实测（本机网络）：

```text
HTML  TTFB 0.53 s / total 1.06 s
JS    TTFB 0.32 到 0.90 s / total 0.98 到 2.84 s（热缓存）
CSS   TTFB 0.48 s / total 0.69 s
海报  TTFB 0.69 s / total 1.55 s
```

其中一次 JS 冷请求出现 17.93 秒，说明 GitHub Pages 在当前网络下存在明显的长尾。这个长尾足以造成手机端“像没有响应”，因此仍必须做真机测试。

使用 Honor Magic6 Pro 尺寸和浏览器 UA 的 headless 公网测试：

```text
Honor Chrome UA：ready 12.31 s，errors 0，failed 0
Honor 微信 UA：  ready 9.79 s，errors 0，failed 0
12 张照片，9 个森林对象，Draw Calls 131，DPR 2
Canvas CSS 390×844，buffer 780×1688
```

这只是公网 headless 数据，不是 Honor 真机、微信真机或国内移动网络结果。


## 二、DNS 与 HTTPS 实测

`xiaoyao109.github.io` 的 A 记录：

```text
185.199.108.153
185.199.109.153
185.199.110.153
185.199.111.153
```

V7 首页请求：

```text
HTTP 200
DNS: 0.170 s
TCP connect: 0.114 s
TLS: 0.222 s
TTFB: 0.540 s
total: 0.541 s
remote IP: 185.199.108.153
```

响应头关键字段：

```text
Server: GitHub.com
Content-Type: text/html; charset=utf-8
Strict-Transport-Security: max-age=31556952
Cache-Control: max-age=600
```

这说明在本机网络下，HTML 文档本身可以正常返回，证书没有报错，不是 GitHub Pages 全局宕机。

## 三、故障层级判断

### 3.1 连接层

用户系统浏览器的“网站暂无响应”最可能发生在这一层。需要用户手机补充：

- 当时是 Wi-Fi 还是移动数据
- 同一个链接换浏览器是否一样
- 换网络是否一样
- 是否能打开 V7
- 系统浏览器是否显示具体错误码
- 是否能打开其他 GitHub Pages 站点

没有这些信息，无法判断是 DNS、TCP、TLS、运营商拦截、浏览器安全策略还是 GitHub Pages 在特定网络下不可达。

### 3.2 页面启动层

如果 HTML 能返回但页面白屏，才检查：

- JS 和 CSS 是否 404
- MIME 类型是否正确
- `index-*.js` 是否能下载
- 是否是旧缓存
- 是否有 JS 异常

V8 已提供 `/v8/diag.html`，它不依赖 Three.js 主程序，可以直接检查静态资源状态和页面错误。

### 3.3 图形层

只有确认 HTML 和基础脚本成功加载后，才检查 WebGL、GPU、Shader、纹理解码和上下文丢失。V8 的 `?diag=1` 面板会记录这些信息。

## 四、备用镜像实测

本轮复测了常见 GitHub 静态镜像，结果如下：

| 方案 | 结果 | 说明 |
| --- | --- | --- |
| GitHub Pages 原站 | 200 | 本机可访问，国内手机未验证 |
| cdn.statically.io | 超时 | 12 秒无响应 |
| fastly.jsdelivr.net | 200，但 `text/plain` | HTML 被当纯文本，不能直接渲染页面 |
| rawcdn.githack.com | 超时 | 12 秒无响应 |
| raw.githack.com | 超时 | 12 秒无响应 |
| gh-proxy.com | 404 | 不支持该页面路径 |
| ghproxy.net | 403 | 拒绝访问 |
| ghfast.top | 403 | 拒绝访问 |

这些结果说明：不能把“找一个 GitHub 镜像”当作正式分享方案。镜像要么返回错误 MIME，要么超时，要么直接拒绝。

## 五、托管平台评估

| 平台 | 大陆实际访问 | 微信内体验 | HTTPS | 自定义域名 | 备案 | 当前可否部署 |
| --- | --- | --- | --- | --- | --- | --- |
| GitHub Pages | 本机 200，国内手机未知 | 用户 V7 微信可打开但慢 | 支持 | 支持 | 不需要 | 已部署 |
| Cloudflare Pages | 未实测 | 未实测 | 支持 | 支持 | 通常不需要 | 无账号授权 |
| Vercel | 未实测 | 未实测 | 支持 | 支持 | 通常不需要 | 无账号授权 |
| Netlify | 未实测 | 未实测 | 支持 | 支持 | 通常不需要 | 无账号授权 |
| 国内对象存储 + CDN | 未实测 | 未实测 | 支持 | 支持 | 通常需要 | 无账号、无备案 |
| 国内静态托管 | 未实测 | 未实测 | 支持 | 视平台 | 通常需要 | 无账号、无备案 |

不能凭印象声称 Cloudflare、Vercel 或 Netlify 在中国大陆一定稳定。它们的实际可达性会随网络、地区、时间和域名策略变化，必须用目标手机和目标网络实测。

## 六、正式分享建议

### 当前可用方案

先用 GitHub Pages 的 V8 预览链接做真机复测：

```text
https://xiaoyao109.github.io/evergreen-tree-v6/v8/
```

同时把独立诊断页发给测试者：

```text
https://xiaoyao109.github.io/evergreen-tree-v6/v8/diag.html
```

### 如果系统浏览器仍然打不开

优先考虑国内合规的静态托管或对象存储 + CDN，并使用已备案域名。需要用户提供或授权：

- 托管平台账号
- 域名
- 备案信息
- 必要的实名认证

没有这些条件，不能伪造一个“国内稳定入口”。

### 如果微信内仍然卡顿

先让用户在微信里打开 `?diag=1`，复制报告。重点看：

- `dpr`
- Canvas CSS 与 buffer 尺寸
- 当前画质档位
- 平均 FPS 和 P10
- Draw Calls 和三角形
- 森林对象是否 visible
- 树叶纹理是否 fallback
- Shader 错误
- WebGL 上下文丢失
- 音频状态

如果报告显示持续低于 20 FPS，再考虑兼容贺卡；不要因为 UA 是微信就强制关闭 3D。

## 七、部署检查清单

每次部署后必须检查：

1. `/v8/` 返回 200
2. `/v8/diag.html` 返回 200
3. `/v8/assets/index-*.js` 返回 200，MIME 为 JavaScript
4. `/v8/loading-poster-mobile.webp` 返回 200，MIME 为 image/webp
5. `/v7/` 仍然返回 200
6. 根路径没有被覆盖
7. 页面标题是 V8
8. 点星、照片、信件、音乐在本地预览可用

## 八、未验证项

- 用户手机系统浏览器的具体错误层
- 用户手机微信内的真实 FPS
- 国内移动网络下的 DNS、TCP、TLS 和 TTFB
- Cloudflare Pages、Vercel、Netlify、国内对象存储的实际可达性
- 自定义域名和备案

在这些项目取得真实证据前，V8 只能声明“已完成代码层和本机网络层整改”，不能声明“国内真机访问问题已解决”。
