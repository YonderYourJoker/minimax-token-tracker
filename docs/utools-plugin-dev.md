# uTools 插件开发流程（自用速查）

> 以本仓库（Vue 3 + Vite）为蓝本。流程对 Chrome / Edge 扩展那一半也基本适用，差异在文末说明。

---

## 1. 目录约定（uTools 官方 + Vite 友好）

uTools 插件以一个目录 + `plugin.json` 描述。最简结构：

```
plugin-root/
├── plugin.json                # 必需：插件清单
├── logo.png                   # 图标
├── index.html                 # main：插件窗口的入口（Vue 挂载点）
├── preload/
│   ├── services.js            # 预加载：暴露 window.mmx、window.services 等
│   └── package.json           # {"type":"commonjs"} —— 让 preload 用 require()
├── shared/
│   ├── quota-client.js        # 与浏览器扩展共用的纯逻辑（UMD）
│   └── package.json           # {"type":"commonjs"}
└── assets/                    # Vite 构建产物
    ├── index-xxxxxx.js
    └── index-xxxxxx.css
```

> **关键约束**：uTools 把 `preload/`、`shared/` 里的脚本当 CommonJS 跑（`require`），但 `index.html` 加载的 `assets/*.js` 是浏览器 ES module。两套环境互不干扰，所以 `quota-client.js` 必须用 UMD 写法兼容两边：

```js
(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  if (typeof root !== 'undefined') root.quota = api   // 浏览器侧挂到 window.quota
})(typeof window !== 'undefined' ? window : self, function () {
  // ... 实现 ...
  return { REGIONS, fetchQuota, parseQuota, ... }
})
```

---

## 2. `plugin.json` 模板

```json
{
  "pluginName": "你的插件名",
  "description": "一句话描述",
  "version": "0.1.0",
  "logo": "logo.png",
  "main": "index.html",
  "preload": "preload/services.js",
  "platform": ["win32", "darwin", "linux"],
  "features": [
    {
      "code": "quota",                       // 内部代号，传给 onPluginEnter(action)
      "explain": "打开主面板",
      "cmds": ["minimax", "minimax 额度"]    // 主输入框里敲这些关键词触发
    },
    {
      "code": "settings",
      "explain": "设置页",
      "cmds": ["minimax 设置"]
    }
  ]
}
```

`platform` 在 Windows / macOS / Linux 都填上，避免发布时丢失平台。

---

## 3. 调试模式（推荐：免打包）

uTools 开发者工具 → 「uTools 开发者工具」 → 「新建项目」 → 选**工程的 `public/`** 或 **`dist/`** 目录：

- **指向 `public/`**：Vite 用 HMR，改一行 Vue 代码自动热更新，最快。
- **指向 `dist/`**：和最终用户装的 `.upx` 完全等价，适合验证构建产物。

> **坑**：如果同时改了 `public/plugin.json` 的 `features` / `cmds`，uTools 不会自动重载，需要在插件管理里「**重载插件**」或「重新载入开发者项目」。

---

## 4. 生产构建与打包

### 4.1 Vite 配置

`vite.config.js` 两个要点：

```js
export default defineConfig({
  plugins: [vue(), copyShared()],
  base: './'                    // 关键：相对路径，否则打包后 assets 404
})
```

`copyShared()` 是自定义插件，把 `shared/` 镜像到 `dist/shared/`，否则 preload 的 `require('../shared/quota-client.js')` 找不到：

```js
function copyShared () {
  return {
    name: 'copy-shared-to-dist',
    closeBundle () {
      const src = resolve(__dirname, 'shared')
      const dst = resolve(__dirname, 'dist/shared')
      mkdirSync(dst, { recursive: true })
      copyFileSync(resolve(src, 'quota-client.js'), resolve(dst, 'quota-client.js'))
      copyFileSync(resolve(src, 'package.json'),   resolve(dst, 'package.json'))
    }
  }
}
```

> **不要** 把 `preload/` 也用 Vite 处理 —— preload 是 CommonJS，必须原样保留。`preload/` 一般直接放在 `public/preload/` 或自己手动同步到 `dist/preload/`。

### 4.2 打包 `.upx`（其实就是 zip）

`scripts/pack-upx.mjs`：

```js
import { createWriteStream, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import archiver from 'archiver'

const distDir = resolve(__dirname, '..', 'dist')
const pkg = JSON.parse(readFileSync(resolve(__dirname, '..', 'package.json'), 'utf8'))
const outFile = resolve(__dirname, '..', `${pkg.name}-${pkg.version}.upx`)

const archive = archiver('zip', { zlib: { level: 9 } })
archive.pipe(createWriteStream(outFile))

function walk (dir) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name)
    const st = statSync(abs)
    if (st.isDirectory()) { walk(abs); continue }
    const rel = relative(distDir, abs).split(sep).join('/')   // ZIP 必须用 '/'
    archive.file(abs, { name: rel })
  }
}
walk(distDir)
archive.finalize()
```

`package.json` scripts：

```json
"scripts": {
  "dev": "vite",
  "build": "vite build",
  "pack": "node scripts/pack-upx.mjs",
  "pack:build": "npm run build && npm run pack"
}
```

### 4.3 安装

- 双击 `.upx`，或
- 拖入 uTools 主输入框。

---

## 5. preload 与 Vue 之间的「桥」

uTools 的 preload 跑在 Node 上下文，但能往 `window` 挂东西 —— 这些东西会被 index.html 里的 Vue 看到。

```js
// preload/services.js
const path = require('node:path')
const quota = require(path.join(__dirname, '..', 'shared', 'quota-client.js'))

window.services = { readFile: (f) => fs.readFileSync(f, 'utf-8') }
window.mmx = {
  getConfig: () => ({
    apiKey:    window.utools.dbStorage.getItem('mmx.apiKey')    || '',
    region:    window.utools.dbStorage.getItem('mmx.region')    || 'cn',
    interval:  Number(window.utools.dbStorage.getItem('mmx.intervalMinutes')) || 5
  }),
  setConfig: (cfg) => { /* dbStorage.setItem ... */ },
  fetchQuota: async () => { /* ... */ }
}
```

在 Vue 里：

```vue
<script setup>
import { onMounted, ref } from 'vue'
const apiKey = ref('')

onMounted(() => {
  // ✅ onMounted 里访问 window.utools / window.mmx 都安全
  window.utools.onPluginEnter((action) => { /* 切换 route */ })
  apiKey.value = window.mmx.getConfig().apiKey
})
</script>

<template>
  <!-- ❌ 千万别在模板里直接写 window.xxx，详见 vue3-template-gotcha.md -->
  <div>{{ apiKey }}</div>
</template>
```

`utools` 自带能力：
- `utools.dbStorage.getItem / setItem` —— 持久化 KV（推荐存配置）
- `utools.onPluginEnter(cb)` / `utools.onPluginOut(cb)` —— 插件窗口生命周期
- `utools.showMainWindow / hideMainWindow / ubrowser` —— 主窗口 / 内嵌浏览器
- `utools.getPath('downloads' | 'desktop' | 'home' | ...)` —— 系统目录
- `utools.shellShowItemInFolder / shellOpenPath` —— 唤起资源管理器 / 打开文件
- `utools.fetch` / `utools.fetchUserPayToken` —— 网络 / 用户支付

---

## 6. 路由用 `route === 'xxx'` 就够

uTools 用 `action.code` 区分 feature。直接用一个 ref 切换顶层组件，别引 vue-router（小项目过度工程化）。

```vue
<!-- App.vue -->
<script setup>
import { ref, onMounted } from 'vue'
import QuotaView from './Quota/index.vue'
import SettingsView from './Settings/index.vue'

const route = ref('quota')
onMounted(() => {
  window.utools.onPluginEnter((action) => {
    route.value = (action && action.code === 'settings') ? 'settings' : 'quota'
  })
  window.utools.onPluginOut(() => { route.value = 'quota' })
})
</script>

<template>
  <QuotaView v-if="route === 'quota'" />
  <SettingsView v-else-if="route === 'settings'" />
  <div v-else class="loading">加载中...</div>
</template>
```

---

## 7. 持久化只走 `utools.dbStorage`

不要用 `localStorage`：uTools 用 `utools.dbStorage`（基于 LevelDB），关了窗口也不丢，且会自动清理卸载插件的数据。Key 加前缀避免和别的插件撞：

```js
const KEY = 'mmx.apiKey'
window.utools.dbStorage.getItem(KEY)
window.utools.dbStorage.setItem(KEY, value)
window.utools.dbStorage.removeItem(KEY)
```

---

## 8. 常见报错与定位

| 现象 | 可能原因 | 定位方式 |
| --- | --- | --- |
| 主面板完全空白 | preload 没执行 / preload 抛错 / Vue 模板渲染抛错被吞 | uTools 控制台（开发模式下 Ctrl+Shift+I 打开） |
| `Cannot read properties of undefined (reading 'quota')` | **Vue 模板里直接写 `window.quota.xxx`** 被编译器变成 `_ctx.window.quota.xxx` | 见 [vue3-template-gotcha.md](./vue3-template-gotcha.md) |
| `fetch` 报 CORS | 官方 REST 没启用 CORS 头 | 走 `utools.fetch`（没有 CORS 限制） |
| `.upx` 安装后图标是 uTools 默认 | `plugin.json` 里 `logo` 路径写错，或 `logo.png` 没进 dist | 检查 dist 根目录有没有 logo.png |
| 开发模式 HMR 不生效 | 指向的是 `dist/` 而不是 `public/` | 把工程目录改成 `public/`（前提：自己写 Vite 配置把 public/ 同步进去） |

> **小技巧**：用 Chrome headless 加载 `dist/index.html` 模拟渲染，**先在 `index.html` 前面塞一段 mock preload**（`window.utools / window.mmx / window.quota` 全 stub），就能在不打开 uTools 的情况下复现并调试模板报错：
>
> ```bash
> cd dist && python -m http.server 8765
> "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new \
>   --enable-logging=stderr --log-level=0 --dump-dom \
>   http://localhost:8765/verify.html
> ```
> stderr 里 `CONSOLE:13 "...TypeError..."` 就是 Vue 把渲染错误打到 console 的位置。

---

## 9. 浏览器扩展那一半（参考）

`extension/` 目录无需构建：

```
extension/
├── manifest.json           # MV3
├── background.js           # service worker
├── popup.{html,js,css}     # 点击工具栏图标
├── options.{html,js,css}   # 选项页
├── lib/quota-client.js     # ← 这里手动 cp shared/quota-client.js
└── icons/icon{16,48,128}.png
```

`manifest.json` 关键字段：

```json
{
  "manifest_version": 3,
  "action": { "default_popup": "popup.html" },
  "background": { "service_worker": "background.js" },
  "options_page": "options.html",
  "host_permissions": ["https://www.minimaxi.com/*", "https://api.minimax.io/*"],
  "icons": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" }
}
```

注意：**浏览器扩展里 fetch 需要 host_permissions**，uTools 端用 `utools.fetch` 是没限制的（它走主进程，不受 web 沙箱管）。