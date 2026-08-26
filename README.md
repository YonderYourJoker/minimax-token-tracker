# MiniMax Token Tracker

Two small, personal-use artifacts that surface your **MiniMax** subscription quota without opening a terminal:

1. **uTools 插件** — Vue 3 + Vite, preload scripts in Node.js.
2. **浏览器扩展** — Chrome / Edge Manifest V3, vanilla JS.

Both call the same REST endpoint (`GET /v1/token_plan/remains`) with a Bearer token. The uTools plugin additionally falls back to the `mmx quota` CLI when the REST call fails (browser extensions can't spawn processes).

## 项目结构

```
.
├── shared/quota-client.js     # 单一数据源：REST 拉取 + 响应解析（uTools + 扩展共用）
├── src/                       # uTools 插件的 Vue 源代码
│   ├── App.vue                # 路由
│   ├── Quota/index.vue        # 额度面板
│   ├── Settings/index.vue     # 设置页
│   └── ...
├── public/                    # 静态资源，会被 Vite 原样拷贝到 dist/
│   ├── plugin.json            # uTools 插件清单
│   ├── preload/services.js    # uTools 预加载脚本（暴露 window.mmx）
│   └── logo.png
├── extension/                 # 浏览器扩展（无需构建）
│   ├── manifest.json
│   ├── background.js
│   ├── popup.html / popup.js / popup.css
│   ├── options.html / options.js / options.css
│   ├── lib/quota-client.js    # = shared/quota-client.js 的副本
│   └── icons/icon16.png icon48.png icon128.png
├── vite.config.js             # 含 copy-shared-to-dist 插件
└── package.json
```

---

## uTools 插件 — 本地打包与安装

### 准备

```bash
cd "minimax token tracker"
npm install
```

如未安装 mmx CLI，可顺带：

```bash
npm install -g mmx-cli
mmx auth login --api-key sk-xxxxx
```

### 调试模式（开发热更新）

```bash
npm run dev
```

启动后 uTools 的「uTools 开发者工具」中加载 `public/` 目录即可热更新。

### 生产构建

```bash
npm run build
```

输出在 `dist/`。`dist/` 内结构：

```
dist/
├── index.html
├── assets/index-xxxxxx.js
├── assets/index-xxxxxx.css
├── plugin.json
├── preload/services.js
├── preload/package.json     # {"type":"commonjs"}
├── shared/quota-client.js   # 由 vite 插件拷贝
├── shared/package.json      # 由 vite 插件拷贝
└── logo.png
```

### 打包成 .upx

```bash
npm run pack:build   # = npm run build && npm run pack
# 或已经构建过 dist/ 时：
npm run pack
```

脚本读取顶层 `package.json` 的 `name`/`version`，将 `dist/` 压缩成 `<name>-<version>.upx`
（默认 `minimax-token-tracker-0.1.0.upx`），输出在项目根目录。

### 安装

双击 `.upx` 文件，或拖入 uTools 主窗口即可安装。
首次打开插件会要求配置 API Key（设置页或输入 `minimax 设置`）。

### 使用

- 在 uTools 主窗口输入 **`minimax`** 或 **`minimax 额度`** → 打开额度面板。
- 输入 **`minimax 设置`** → 打开设置页填 API Key / 区域 / 刷新间隔。
- 面板打开期间每 N 分钟自动刷新一次。

---

## 浏览器扩展 — Chrome / Edge

无需构建步骤，整个 `extension/` 目录就是可加载的扩展。

1. 打开 `chrome://extensions/`（Edge 用 `edge://extensions/`）。
2. 开启右上角「开发者模式」。
3. 点击「加载已解压的扩展程序」→ 选择 `extension/` 目录。
4. 安装后右键扩展图标 → 「选项」填 API Key / 区域 / 刷新间隔。
5. 工具栏图标随时点开看余量。Service Worker 每 N 分钟自动刷新一次。

---

## 数据源说明

**默认**：直接调用官方 REST 接口，干净 JSON：

```
GET https://www.minimaxi.com/v1/token_plan/remains
Authorization: Bearer <API Key>
```

切换 Global 账号时改用 `https://api.minimax.io/v1/token_plan/remains`。

**回退（仅 uTools 插件）**：当 REST 调用失败（代理、CORS、临时 5xx 等），会自动执行 `mmx quota --api-key <key>` 并把 stdout 原文展示。CLI 输出是表格文本，**不会解析**。要解析需要等官方 CLI 暴露 `--json` 参数。

`shared/quota-client.js#parseQuota()` 是宽松实现：兼容 `total_remains`/`total`/`plan_total_tokens` 等多种命名，同时支持 `data` 嵌套或顶层字段。

---

## 开发注意事项

- `shared/quota-client.js` 是 UMD 风格：CommonJS 下 `module.exports` 生效，浏览器下挂在 `window.quota`，service worker 下挂在 `self.quota`。
- 浏览器扩展走纯静态路径，**没有 npm 依赖**，修改后直接刷新扩展即可。
- 修改 `shared/quota-client.js` 后：uTools 端需 `npm run build`；浏览器端需手动 `cp shared/quota-client.js extension/lib/quota-client.js`。

---

## 已知限制

- 仅支持个人使用，未走 uTools / Chrome Web Store 上架流程。
- 浏览器扩展无法调起本地 CLI（只能 REST）。
- 若 mmx 官方未来提供 `--json` 参数，可在 `preload/services.js` 的 `runMmxCli` 里读取并复用 `parseQuota()`。

---

## License

Personal project — use as you wish.