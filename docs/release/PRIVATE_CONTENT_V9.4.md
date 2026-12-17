# 长夜常青 V9.4 · 私密照片与信件方案

V9.4 在 V9.3 的公开场景外壳上增加了一层“加密内容包”。真实照片、标题配文、地点、日期和信件正文不再直接放进 `src/assets/photos` 或公开源码，而是先在本地打包成 AES-256-GCM 密文，再随站点一起部署。收礼人打开页面时只看到解锁门，输入暗号后由浏览器在本机解密，未输入正确暗号前页面不会创建礼物实例，也不会显示任何私密文字。

## 保护的是什么

- 照片原图、缩略图全部加密，文件名替换为随机的 `p-xxxx.enc` / `t-xxxx.enc`。
- 清单里的标题、月份、地点、日期、配文和合并后的信件一起加密进 `manifest.enc`。
- 密钥由暗号通过 PBKDF2-SHA256 25 万次迭代派生，每个密文使用独立随机 IV；AES-GCM 同时校验完整性，暗号错误或密文被改动都会失败。
- 打包时会按 EXIF 方向自动转正，并重编码为不带元数据的 JPEG，避免定位信息随原图泄露。
- 浏览器端按需解密：缩略图在解锁后一次性解密；原图等到打开查看器或 3D 丝带真正需要时才下载并解密。
- 解锁门同样处理了键盘焦点圈禁、错误暗号提示、网络失败提示，并支持主站与独立 `lite.html` 两种入口。

## 不保护的是什么

- 这不是 DRM。收礼人解锁后仍然可以截图、保存或转发画面，无法阻止已经拿到暗号的人。
- 页面壳、3D 场景、加密包的盐与迭代次数是公开的。拥有密文文件的人可以进行离线暴力尝试，因此暗号必须足够强，不要用生日、姓名或短数字。
- 链接本身不是访问控制。即使页面不写标题、加了 `noindex` 或链接不公开，密文文件仍可能被公开访问；真正的保护来自强暗号和加密，而不是隐藏链接。
- 网络层仍能看出请求了几个加密文件、文件大概多大，但看不到照片内容、标题和配文。
- 离线单文件 `dist/standalone.html` 不启用私密包，也不能作为私密版的离线备份；请始终使用部署出去的私密版网页入口。

## 第一次准备

1. 进入项目目录，安装依赖（已经安装可跳过）。

```bash
npm ci
```

2. 把真实照片放到 `private/photos/` 目录。这个目录已经被 `.gitignore` 忽略，不会进入公开仓库。建议给照片起容易辨认的文件名，例如 `2026-01-05-snow.jpg`。

3. 复制模板配置：

```bash
cp examples/private/gift.example.json private/gift.json
```

Windows PowerShell 可用：

```powershell
Copy-Item examples\private\gift.example.json private\gift.json
```

4. 编辑 `private/gift.json`。每张照片至少需要 `file`，其余字段按需要填写：

- `file`：相对 `private/gift.json` 的照片路径，例如 `photos/2026-01-05-snow.jpg`；也可以写绝对路径。
- `month`：1 到 12 的月份，用来按月分组；不写会尝试从 `date` 或文件名推断。
- `order`：同一个月内的顺序，不写则按配置数组顺序。
- `id`：可选，内部标识；不写则按文件名生成。
- `title`、`date`、`place`、`note`：会一起加密的标题、日期、地点和配文。

5. 填写信件的 `letter` 字段。`paragraphs` 必须是数组；没有写的字段会沿用默认模板，但正式交付时建议把标题、称呼、正文、署名和日期都明确写进自己的私密配置。主题可选 `evergreen`、`midnight`、`keepsake`。

## 生成暗号并打包

### 方式一：让工具生成强随机暗号（推荐）

```bash
npm run pack:private -- --new-passphrase
```

首次使用也可以直接运行 `npm run pack:private`，工具会自动生成一个类似 `EVERGREEN-XXXX-XXXX-XXXX` 的暗号，并保存到 `private/passphrase.txt`。再次打包会复用这个文件里的暗号。

### 方式二：使用自己记得住的强口令

直接编辑 `private/passphrase.txt`，写入至少 8 个字符的暗号，然后运行：

```bash
npm run pack:private
```

也可以临时指定：

```bash
npm run pack:private -- --passphrase "your long passphrase here"
```

不建议把暗号写在命令历史或公开脚本里；长期使用请放在 `private/passphrase.txt` 并备份。

暗号至少 8 个字符，建议使用 4 个以上不相关的词，或直接使用工具生成的随机暗号。忘记暗号无法找回，只能重新打包并更换为新的暗号。

### 打包产物

命令会生成 `public/private/`：

- `vault.json`：只有版本、PBKDF2 参数、盐和清单文件名，没有任何照片元数据。
- `manifest.enc`：加密后的标题、月份、日期、地点、配文与整封信。
- `photos/p-xxxx.enc`：加密后的原图。
- `photos/t-xxxx.enc`：加密后的缩略图。

`private/` 和 `public/private/` 都已在 `.gitignore` 中忽略，不会被提交到公开仓库。请另外备份 `private/` 原始照片、配置和 `private/passphrase.txt`；一旦丢失原图或暗号，只能从密文重新打包也无法解密旧包。

## 构建、检查与本地预览

```bash
npm run build:private
npm run verify:private
npm run preview
```

`build:private` 会先打包加密包再执行 Vite 构建；检测到 `public/private/vault.json` 后，主站和 `lite.html` 会自动启用解锁门。构建完成后必须确认 `dist/private/` 已存在。

`verify:private` 会检查：

- 加密包结构、数量是否等于源照片数量的两倍（原图 + 缩略图）。
- 按源文件哈希扫描整个 `dist/`，确认没有原图字节被直接复制。
- 从 `private/gift.json` 收集私密明文标记，扫描 `dist/` 中除 `dist/private/` 外的所有文件，确认标题、配文、信件没有残留。
- 检查 `private/` 没有被 git 跟踪，并提醒 `.gitignore` 状态。

本地预览打开 `http://127.0.0.1:4173/` 和 `http://127.0.0.1:4173/lite.html`。WebCrypto 需要 HTTPS 或 localhost；直接双击本地文件或使用普通 HTTP 局域网地址会无法解密。

## 部署与发送

1. 先把 `private/` 与 `private/passphrase.txt` 备份到安全的位置，不要上传到公开网盘或 Git 仓库。
2. 把整个 `dist/` 目录部署到静态托管位置。以 GitHub Pages 为例，建议使用新的子路径，例如 `/v9.4/`，不要覆盖 V9.3 的 `/v9.3/`。部署内容必须包含 `dist/private/`；该目录里只有密文，不含源照片。
3. 把网页链接和暗号分开告诉收礼人。例如链接发微信，暗号当面说、短信或另一条渠道发；不要把两者写在同一条公开消息里。
4. 收礼人打开后会先看到“长夜常青”解锁门，输入暗号后才会出现照片、丝带和信件。暗号错误会停留在解锁门并给出提示，不会请求任何照片密文。

如果想要重新打包到另一个目录（例如同时生成测试包），可以用：

```bash
node tools/pack-private.mjs --config private/gift.json --out public/private
```

注意：只要 `public/private/vault.json` 存在，后续 `npm run build` 也会启用私密门；如果只想构建公开占位版，请先把 `public/private/` 移走或删除，再执行普通构建。

## 测试与验收

```bash
npm test
npm run test:private
```

`test:private` 会临时生成 3 张合成照片和带唯一标记的标题/配文/信件，完整走一遍打包、构建、明文泄露检查、Lite 与主站解锁、错误暗号、照片查看和信件阅读，结束后自动清理测试包并重建普通公开 `dist`。如果 `public/private/` 已经存在（例如放了真实私密包），脚本会主动拒绝运行，避免覆盖真实素材。

上线前还需要在真实设备上补一轮验收：iPhone Safari、安卓 Chrome 和微信内置浏览器里的冷启动、解锁门键盘输入、Tab 焦点、音频首次播放、照片原图加载、弱网下首图与首段声音等待时间、拆信动画与弹窗遮挡。当前自动审计只证明桌面 Chromium 仿真环境下的功能与密文隔离，不等同于真机验收。

## 常见问题

- **忘记暗号怎么办**：无法恢复，只能重新运行 `npm run pack:private -- --new-passphrase` 或修改 `private/passphrase.txt` 后重打包，并重新部署 `dist/`。
- **如何更换暗号**：修改 `private/passphrase.txt` 或使用 `--new-passphrase`，重新执行 `npm run build:private`。旧链接仍可用旧暗号打开，直到你替换部署文件。
- **为什么解锁前看不到照片**：这是设计目标。构建时的 `__PRIVATE_VAULT__` 只有在 `public/private/vault.json` 存在时才为真，解锁前不会创建 App/Lite 实例，也不会把清单或照片放进 DOM。
- **能不能用隐藏链接或 `noindex` 保护**：不能把它当作访问控制。`noindex` 只影响搜索引擎抓取，不能阻止知道 URL 的人下载文件；请依靠加密和强暗号。
- **私密版和离线单文件的关系**：`dist/standalone.html` 是公开离线演示包，始终不包含私密解密门。不要把它当作私密版发给收礼人，也不要把真实照片打进公开单文件。
