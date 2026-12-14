# V9.3 移动端设备矩阵

## 结论

本轮没有连接任何真实 Android 或 iPhone，也没有微信内置浏览器真机数据。以下所有“手机”结果均为 Chromium headless 设备仿真，不能当作真机验收。目标手机型号与网络环境尚未获得用户确认。

## 一、仿真设备

### 桌面基准

- 视口：1440×900。
- 浏览器：Chromium headless。
- DPR：1.25。
- Canvas：1800×1125。
- 画质：cinema（level 1）。
- 结果：`READY_3D`；30 秒 60 FPS；p95 16.7ms；长帧 0；Draw Calls 218；三角形 1,162,479；纹理 83。

### 360×640 小屏

- 视口：360×640。
- DPR：按仿真设备像素比。
- 画质：自动/低档。
- 结果：`READY_3D`；无横向溢出；点星可进入 `open`。
- 证据：`reports/v9-mobile-matrix.json`。

### 390×844 主力手机

- 视口：390×844。
- DPR：2。
- Canvas：780×1688。
- 画质：light（level 3，手动 low）。
- 结果：`READY_3D`；30 秒 60 FPS；p95 16.7ms；长帧 0；Draw Calls 203；三角形 487,048；纹理 71。
- 构图：树冠占比提升；木屋、两盏路灯、礼盒同框；上方近景森林仍偏暗。
- 证据：`shots/v9.3/baseline/mobile-full.png`、`reports/v9.3-performance.json`。

### 430×932 大屏手机

- 视口：430×932。
- 结果：`READY_3D`；无横向溢出；点星可进入 `open`。
- 证据：`reports/v9-mobile-matrix.json`。

### 844×390 横屏

- 视口：844×390。
- 结果：`READY_3D`；无横向溢出；信件 800 字阅读通过，可视区 340px、滚动高度 1384px。
- 构图：树与木屋同框；垂直空间紧，底部操作区偏挤。
- 证据：`shots/v9.3/baseline/landscape-full.png`、`reports/v9.3-stationery.json`。

### 微信 UA 仿真

- 视口：390×844。
- User-Agent：微信内置浏览器 UA 字符串。
- 结果：信封、火漆触控目标、字体、阅读、无横向溢出，`test:stationery` 37/37。
- 证据：`reports/v9.1-stationery-audit.json`。
- 注意：这只是 UA 仿真，不是微信 X5/WKWebView 真机。

## 二、真实设备

- Android 真机：未连接。环境无 `adb`，没有设备序列号。
- iPhone 真机：未连接。没有 Safari/WebKit 实测。
- 微信内置浏览器：未在真机打开。
- 目标手机型号：未确认。用户资料中出现过 Honor Magic6 Pro，但没有本轮连接证据，不能当作已验收设备。
- 目标网络：未确认。未做 Wi-Fi、4G、5G、弱网、冷缓存、热缓存实测。

## 三、真机待测项

1. 冷缓存首次打开：首屏时间、树叶是否完整、是否假 ready。
2. 热缓存重复打开：资源缓存命中、首屏时间。
3. 微信内打开：是否被拦截、是否白屏、是否模糊、是否卡顿。
4. 触屏点星：点击区域、拖拽与点击冲突。
5. 照片丝带：横向拖拽、点击打开、连续 next。
6. 信件：火漆触控目标、长文滚动、返回。
7. 横竖屏切换：相机、UI、Canvas 尺寸。
8. 切后台再恢复：音乐、动画、WebGL 上下文。
9. 真实帧时间：平均 FPS、P95、严重长帧、10 分钟稳定性。
10. 网络失败：图片失败、音频失败、主 JS 失败、WebGL 失败。

## 四、当前可下的结论

- Chromium 仿真下，移动端布局、触控路径、信件阅读和低画质性能均通过。
- 不能下“目标手机流畅”“微信可用”“iPhone 清晰”的结论。
- 正式发布前必须补一条真实设备记录，至少覆盖目标用户实际使用的手机与微信。

## 五、2026-12-14 公网复核

- 手机 390×844 公网：`READY_3D`，12 张照片加载，森林纹理全部 ready，无失败请求、无页面错误；截图 `shots/v9.3/public/mobile-v9.3-public.png`。
- 桌面 1440×900 公网：`READY_DEGRADED_3D`，两张森林 alt 纹理 fallback；截图 `shots/v9.3/public/desktop-v9.3-public.png`。
- lite 公网：标题“长夜常青 · 轻量礼物”，无失败请求、无页面错误。
- 仍未连接真实 Android/iPhone/微信；以上仍是 Chromium 仿真。
