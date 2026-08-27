# MiniMax Token Tracker

两个自用小工具，把 **MiniMax(MiniMax)** 订阅额度摆到最顺手的位置,无需打开终端:

1. **uTools 插件** — Vue 3 + Vite,preload 跑在 Node.js。
2. **浏览器扩展** — Chrome / Edge Manifest V3,原生 JS。

两者共享同一份数据源代码(`shared/quota-client.js` + `shared/theme.css`),共用一套「REST 拉取 → 宽松解析 → 阈值着色 → 自动刷新」流水线。

---

## 主要特性

- **余量可视化**:每张面板同时显示「5 小时窗口」与「本周」两条额度,直观看出短期/长期消耗。
- **多模型卡片**:通用 / 视频 / 图像 / 语音 / 音乐 / Embedding 等模型各一张子卡,主卡大图、其他模型 mini 卡。
- **红色预警**:剩余 < 20% 自动判为「告急」、< 50% 为「偏低」、≥ 50% 为「充足」,进度条 + 图例文字同步变色。
- **两种视图**:设置里可切换「条形进度条 / 半圆仪表盘」,主面板与其它模型卡片同步换皮。
- **数据源自动回退**:uTools 端 REST 失败时自动跑 `mmx quota --api-key <key>`,输出原文兜底;浏览器扩展因沙箱限制只能走 REST。
- **窗口期内自动刷新**:在面板打开期间按 N 分钟定时拉取,跨页面缓存最近一次结果,再次打开直接看到上次数据。

---

## 项目结构

```
.
├── shared/                       # 数据源 & 设计 token:uTools + 扩展共用
│   ├── quota-client.js           # REST 拉取 / 解析 / 时间格式化 / SVG 仪表盘 / 阈值判定(UMD)
│   ├── theme.css                 # 设计 token(CSS 变量),两端共用同一套色板
│   └── package.json              # {"type":"commonjs"} —— preload 的 require 走这里
├── src/                          # uTools 插件的 Vue 3 源码
│   ├── App.vue                   # provide('mmxSetRoute') 切换 Quota / Settings 两个视图
│   ├── Quota/index.vue           # 额度面板(主卡 + 其它模型 mini 卡 + 原始响应折叠)
│   ├── Settings/index.vue        # 设置页(API Key / 区域 / 刷新间隔 / 视图风格)
│   ├── main.css / main.js
│   └── ...
├── public/                       # 原样拷贝到 dist/ 的静态资源
│   ├── plugin.json               # uTools 插件清单(只有一个 feature:'quota')
│   ├── preload/services.js       # uTools preload:window.services + window.mmx
│   ├── logo.png                  # uTools 插件管理列表图标
│   └── minimax-logo.png          # 插件窗口左上角图标(plugin.json 里指向这个)
├── extension/                    # 浏览器扩展(无需构建)
│   ├── manifest.json             # MV3:permissions=[storage,alarms],host_permissions 含两个域名
│   ├── background.js             # Service Worker:chrome.alarms 周期刷新 + onMessage 响应
│   ├── popup.{html,js,css}       # 点击工具栏图标:内置 Quota / Settings 双视图
│   ├── options.{html,js,css}     # 选项页(完整设置表单,与 popup 内置表单共用 settings-form.js)
│   ├── lib/
│   │   ├── quota-client.js       # = shared/quota-client.js 副本(npm run sync:ext 同步)
│   │   ├── settings-form.js      # 共享设置表单组件,popup / options 共用
│   │   └── theme.css             # = shared/theme.css 副本
│   └── icons/icon{16,48,128}.png
├── scripts/                      # 构建 / 同步 / 校验脚本
│   ├── sync-extension.mjs        # shared/{quota-client.js,theme.css} → extension/lib/
│   ├── pack-upx.mjs              # dist/ 压缩成 <name>-<version>.upx
│   ├── compare-features.mjs      # plugin.json 的 cmds 与代码侧常量核对
│   ├── validate-features.mjs     # 校验 plugin.json features.cmds 唯一 / 非空
│   └── verify-upx.mjs            # 打包前自检(解压比对 dist/ 内容)
├── docs/                         # 开发文档(踩坑沉淀)
│   ├── README.md                 # 文档索引
│   ├── utools-plugin-dev.md      # uTools 插件完整开发流程
│   └── vue3-template-gotcha.md   # Vue 3 模板把 `window` 当 setup 绑定的坑
├── vite.config.js                # 含 copyShared() 插件
└── package.json
```

> 顶层 `package.json` 的 `name` / `version` / `license` 字段是「打包源真相」:`npm run pack` 会读它们生成 `minimax-token-tracker-0.1.0.upx`。

---

## uTools 插件 — 本地打包与安装

### 准备

```bash
cd "minimax token tracker"
npm install
```

可选(只有想要 CLI 兜底时才需要):

```bash
npm install -g mmx-cli
mmx auth login --api-key sk-xxxxx
```

### 调试模式(开发热更新)

```bash
npm run dev
```

启动后,uTools 的「uTools 开发者工具」里新建项目,目录指向 **`public/`**(HMR 立刻生效)。
Vite 会把所有源文件原样吐出,preload 也是 CommonJS 直接跑,所见即所得。

> **坑**:`plugin.json` 里改了 `features` / `cmds`,uTools 不会自动重载,需要回到插件管理里点「重载插件」。

### 生产构建

```bash
npm run build
```

`build` 实际是 `sync:ext && vite build`:先把共享文件镜像到扩展,然后跑 Vite。`dist/` 内容:

```
dist/
├── index.html
├── assets/index-xxxxxx.{js,css}
├── plugin.json
├── preload/
│   ├── services.js
│   └── package.json     # {"type":"commonjs"}
├── shared/
│   ├── quota-client.js  # 由 vite 插件 copyShared() 拷贝
│   └── package.json     # {"type":"commonjs"}
├── logo.png
└── minimax-logo.png
```

### 打包成 `.upx`

```bash
npm run pack:build   # = npm run build && npm run pack
# 已经构建过 dist/ 时:
npm run pack
```

`scripts/pack-upx.mjs` 读顶层 `package.json` 的 `name`/`version`,把 `dist/` 压成 `<name>-<version>.upx`
(默认 `minimax-token-tracker-0.1.0.upx`),输出在项目根目录。`scripts/verify-upx.mjs` 可在打包前自检一遍。

### 安装

双击 `.upx`,或拖入 uTools 主输入框。首次打开会要求填 API Key,主面板右上角点「**设置**」进入。

### 使用

- 在 uTools 主输入框敲 **`minimax`** / **`minimax 额度`** / **`minimax 余额`** / **`MiniMax`** → 打开主面板。
- 设置入口在主面板内右上角「**设置**」按钮(单入口路由,`App.vue` 用 `provide`/`inject` 切换 `Quota` / `Settings` 两个视图,不引 vue-router)。
- 主面板打开期间按设置的分钟数自动刷新;打开时还会先还原上次结果(`mmx.getLastResult()`),再发一次新请求。

---

## 浏览器扩展 — Chrome / Edge

整个 `extension/` 目录就是可加载的扩展,无需构建。

1. 打开 `chrome://extensions/`(Edge 用 `edge://extensions/`)。
2. 开启右上角「开发者模式」。
3. 点「加载已解压的扩展程序」→ 选 `extension/` 目录。
4. 工具栏图标右键 → 「选项」打开完整设置;也可以点图标直接弹出 popup(内置 Quota / Settings 双视图,共用 `lib/settings-form.js`)。
5. Service Worker 用 `chrome.alarms` 按设置的分钟数自动拉新;popup 打开时直接读 `chrome.storage.local` 里的最近一次结果秒出。

> MV3 注意事项:`alarms` 需要在 `manifest.json` 的 `permissions` 里声明;`storage` 用于缓存最近一次结果 / 设置。

---

## 数据源说明

**主路径**:官方 REST 接口,干净 JSON:

```
GET https://www.minimaxi.com/v1/token_plan/remains       # China 区
GET https://api.minimax.io/v1/token_plan/remains          # Global 区
Authorization: Bearer <API Key>
```

**回退**(仅 uTools 插件):当 REST 失败(代理、CORS、临时 5xx),会自动 `execFile('mmx', ['quota', '--api-key', apiKey])` 并把 stdout 原文展示。CLI 输出是表格文本,**不解析** — 等官方 CLI 暴露 `--json` 后可在 `preload/services.js#runMmxCli` 里复用 `parseQuota()`。

### 响应解析

`shared/quota-client.js#parseQuota()` 兼容两种结构:

**`model_remains` 形**(实际 MiniMax 接口形状,2026-08 验证):

```jsonc
{
  "model_remains": [
    {
      "model_name": "general",
      "current_interval_total_count": ...,  "current_interval_usage_count": ...,
      "current_interval_remaining_percent": 65,  "current_interval_status": 1,
      "start_time": ...,  "end_time": ...,  "remains_time": 12345678,   // ms-remaining
      "current_weekly_total_count": ...,   "current_weekly_usage_count": ...,
      "current_weekly_remaining_percent": 80,  "current_weekly_status": 1,
      "weekly_start_time": ...,  "weekly_end_time": ...,  "weekly_remains_time": ...,
      "weekly_boost_permille": 25000                                  // 周奖励千分比
    }
  ],
  "base_resp": { "status_code": 0, "status_msg": "success" }
}
```

面板把 `general`(或第一个模型)渲染为主卡,其余进「其它模型」mini 卡片区。

**Flat 形**(旧 / 替代端点):直接解 `{ total_remains, used_remains, reset_time, ... }`,字段命名宽松(`total_remains` / `total` / `plan_total_tokens` 都接受),也支持 `data` 嵌套或顶层字段。

### 阈值着色

`shared/quota-client.js#quotaState(remainingPercent)` 把 0-100 映射到三档状态,**两端共用同一套色板**:

| 剩余 | 状态     | CSS 类          | 颜色 token      |
| ---- | -------- | --------------- | --------------- |
| < 20 | 告急 🔴 | `is-critical`   | `--meter-critical` |
| < 50 | 偏低 🟡 | `is-warning`    | `--meter-warning`  |
| ≥ 50 | 充足 🟢 | `is-good`       | `--meter-good`     |

进度条、图例文字、状态徽章都用同一状态着色;条形 / 仪表盘两种视图共享 stroke、字号规范。

### 视图风格

设置页的「进度展示」开关在「条形进度条」与「半圆仪表盘」之间切换:

- **条形**:横向 `.track`(高度统一 6px)+ 填充条。
- **仪表盘**:`gaugeSVG()` 输出 SVG 半圆弧,主卡 ~180px(按窗口自适应)、其它模型 mini 88px,stroke 宽度按尺寸统一公式。

`gaugeSVG()` 同时被 Vue(`v-html`)和扩展 popup(`innerHTML`)使用,所以条形 / 仪表盘的视觉规范两边自动一致。

---

## 设计与代码共享

- **`shared/quota-client.js`**(UMD):CommonJS 下 `module.exports`,浏览器下挂 `window.quota`,Service Worker 下挂 `self.quota`。两端不写第二份。
- **`shared/theme.css`**(新增):CSS 变量统一管理 `--brand` / `--meter-good` / `--meter-warning` / `--meter-critical` / `--text-primary` 等,uTools 主面板和扩展 popup / options 都引入同一份。
- **`shared/package.json`**:`{"type":"commonjs"}`,让 uTools preload 的 `require('../shared/quota-client.js')` 能正确解析。
- 任何修改 → uTools 端跑 `npm run build`(自动 `sync:ext` + `vite build`),扩展端无需手动操作(sync 已包含)。

---

## 开发流程

```bash
# 1. 开发(改 Vue / preload / shared 立刻热更新)
npm run dev

# 2. 单独同步扩展的共享文件(可选,build 会自动跑)
npm run sync:ext

# 3. 生产构建 + 打包 .upx
npm run pack:build

# 4. 打包前自检(.upx 解压对照 dist/)
node scripts/verify-upx.mjs
```

详细的「uTools 插件开发流程」、「Vue 3 模板 `window` 坑」都已沉淀到 [docs/](docs/README.md),后续遇到同类问题直接照抄:

- [docs/utools-plugin-dev.md](docs/utools-plugin-dev.md) — 目录约定、`plugin.json` 模板、调试模式、Vite 配置、`.upx` 打包、preload 与 Vue 的桥、headless 复现模板报错的小技巧。
- [docs/vue3-template-gotcha.md](docs/vue3-template-gotcha.md) — Vue 3.5 模板编译器把 `window` / `document` / `globalThis` 改写成 `_ctx.window` 导致 `Cannot read properties of undefined` 的完整复现 / 修复 / 防御套路。

---

## 已知限制 / 设计取舍

- **个人自用项目**:未走 uTools 插件商店 / Chrome Web Store 上架流程,直接装 `.upx` / 加载未打包扩展。
- **浏览器扩展不能 spawn 进程**:CLI 回退只存在于 uTools 端。
- **CLI 输出未解析**:`mmx quota` 是 ANSI 文本表格,要等官方 CLI 提供 `--json`。在 `preload/services.js#runMmxCli` 接 stdout 后丢给 `parseQuota()` 即可。
- **阈值是写死的**:`quotaState()` 用 `< 20%` / `< 50%` 硬切,后续如要做成「设置项」也可,目前没必要。

---

## License

MIT — 见 [LICENSE](LICENSE)。