# Vue 3 模板编译器：把 `window` 当 setup 绑定的坑

> 本次 uTools 插件开发中**真正卡住半天**的 bug。表现：主面板完全空白，DevTools 里只有一行 `TypeError: Cannot read properties of undefined (reading 'quota')`。文档沉淀下来，免得下次再踩。

---

## 1. 现象

- **主面板白屏**，连 `<h1>` 都不渲染。
- DevTools Console 报错：
  ```
  TypeError: Cannot read properties of undefined (reading 'quota')
      at index-xxxxxx.js:13   ← 永远在 Vue runtime core 行号附近
  ```
- **设置页能正常渲染**（所以 preload 是正常的，`window.mmx` / `window.quota` 都拿到了）。

差异在哪？**模板里是否直接出现 `window.xxx`**。额度面板模板里有 6 处 `{{ window.quota.formatResetTime(...) }}`，设置面板没有。

---

## 2. 根因：模板编译器把 `window` 当 setup 绑定

Vue 3.5.x 的 `@vue/compiler-sfc` 在编译模板时，会扫描表达式里的标识符，按下面的顺序判断**是不是组件上下文里的成员**：

1. setup 绑定的变量
2. `<script setup>` 顶层声明的常量
3. 组件 props / emits
4. **「疑似 setup 绑定」的标识符 → 加 `_ctx.` 前缀**

第 4 条对白名单之外的标识符都会这么做。包括 `window`、`document`、`globalThis` —— 它们**不在编译器白名单里**，所以会被改写成 `_ctx.window`、`_ctx.document`、`_ctx.globalThis`。

而组件上下文（`_ctx`）就是当前组件实例的 proxy，**上面根本没有 `window` 属性**，于是：

```vue
<!-- 你写的 -->
{{ window.quota.formatResetTime(ms) }}

<!-- 编译出来 -->
_toDisplayString(_ctx.window.quota.formatResetTime(ms))
                  ^^^^^^^^^ undefined
                  ↓
TypeError: Cannot read properties of undefined (reading 'quota')
```

> Vue 之所以这么处理，是为了能在 `<script setup>` 里自动暴露给模板。但它保守地把 `window` 也当成潜在绑定 —— 在 `<script setup>` 里你确实可以 `const window = ...`，所以编译器不知道你这次没声明，就一律加前缀。

Vue 的 `<script setup>` 里可以这么写：

```js
const window = useWindowSize()  // 编译器看到模板里出现 window，就直接拿这个
```

这正是它宁可错杀一千也不放过一个的原因。

---

## 3. 复现

最小示例：

```vue
<script setup>
import { ref } from 'vue'
const x = ref(1)
</script>

<template>
  <div>{{ window.foo + x }}</div>
</template>
```

`@vitejs/plugin-vue` 编译产物：

```js
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return (_openBlock(), _createElementBlock("div", null,
    _toDisplayString($setup.x + _ctx.window.foo)   // ← _ctx.window 是 undefined
  ))
}
```

跑起来立刻 `TypeError: Cannot read properties of undefined (reading 'foo')`。

> 验证：在本项目里写一个 `src/TestWindow.vue` 加 `<p>{{ typeof window !== 'undefined' ? 'ok' : 'missing' }}</p>`，看编译产物就知道 `_ctx.window` 一定出现。

---

## 4. 修复

**原则：模板里只引用 setup 绑定的变量，全局对象放进 `<script setup>` 里包一层。**

### 4.1 推荐写法（本次采用的）

```vue
<script setup>
import { ref, onMounted } from 'vue'

// preload 注入的对象，正常 CommonJS 路径下是 window.quota
const quotaApi = window.quota           // ← 在 script setup 顶层捕获一次

// 包成模板用的具名函数
function formatReset (ms) {
  return quotaApi.formatResetTime(ms)
}
function gaugeHtml (pct, label, size) {
  return quotaApi.gaugeSVG(pct, { size, label, percentLabel: '% 剩余' })
}

const data = ref(null)
onMounted(() => {
  data.value = quotaApi.parseQuota(/* ... */)
})
</script>

<template>
  <!-- ✅ 全是 setup 绑定，编译器不会改写 -->
  <div>{{ formatReset(model.remainsMs) }}</div>
  <div v-html="gaugeHtml(model.pct, '5h 剩余', 220)"></div>
</template>
```

> `quotaApi` / `formatReset` / `gaugeHtml` 都进了 setup 返回对象（`<script setup>` 自动暴露），编译器把它们当 `setup.X` 访问，不会再加前缀。

### 4.2 不推荐的「绕过」写法

```vue
<template>
  <!-- ❌ 仍会被编译成 _ctx.globalThis.quota，globalThis 同样不在白名单 -->
  {{ globalThis.quota.formatResetTime(ms) }}

  <!-- ❌ 丑且每次都重新取值 -->
  {{ (typeof window !== 'undefined' ? window.quota : null).formatResetTime(ms) }}
</template>
```

**结论：老老实实在 `<script setup>` 包一层**。模板保持纯净，所有全局副作用都收敛到脚本里。

---

## 5. 防御：让这个坑不再发生

### 5.1 自己 review 的关键词

PR 里如果看到 `{{ window.` / `{{ document.` / `{{ globalThis.` / `:class="window.` 等模式，**基本就是 bug**，立刻打回。

### 5.2 自定义 ESLint 规则（可选）

`no-restricted-syntax` 限定模板字符串里禁止裸出现 `window.`：

```js
// .eslintrc.cjs
rules: {
  'no-restricted-syntax': ['error',
    {
      selector: "VElement[children.length>0] TemplateElement[value.raw=/\\bwindow\\.|\\bdocument\\.|\\bglobalThis\\./]",
      message: 'Vue 模板里直接写 window.xxx/document.xxx/globalThis.xxx 会被编译器改成 _ctx.window.xxx，导致 undefined。改成 setup 变量。'
    }
  ]
}
```

> 不过 ESLint 对模板字符串的 AST 支持很弱，更稳的是 `vue-eslint-parser` + 上面的 selector，或直接约定 code review。

### 5.3 项目注释

在 `src/Quota/index.vue` 顶部留一行注释，下个改这块的人能秒懂：

```js
// 注意：Vue 3 模板编译器会把 `window` 当 setup 绑定编译成 `_ctx.window`，
// 所以模板里不能直接写 window.quota.xxx —— 详见 docs/vue3-template-gotcha.md
const quotaApi = window.quota
```

---

## 6. 调试套路：headless 复现

不打开 uTools、不真去填 API Key，用 Chrome headless + mock preload 5 分钟复现：

```bash
# 起静态服务
cd dist && python -m http.server 8765

# 写一个 verify.html，在 <head> 里 mock window.utools / window.mmx / window.quota
# 再加载真实的 bundle
cat > dist/verify.html <<'EOF'
<!doctype html>
<head>
  <script>
    window.utools = { dbStorage: { getItem: () => '', setItem: () => {} },
                      onPluginEnter: () => {}, onPluginOut: () => {} }
    window.quota = { parseQuota: () => ({ ok:true, shape:'flat', total:0, used:0, percent:0 }),
                     formatResetTime: () => '5h', gaugeSVG: () => '<svg></svg>',
                     REGIONS: [] }
    window.mmx = { getConfig: () => ({ apiKey:'sk-x', region:'cn', intervalMinutes:5, viewStyle:'bar' }),
                   fetchQuota: async () => ({ ok:true, source:'rest', data:{...} }),
                   getLastResult: () => null }
  </script>
</head>
<body>
  <div id="app"></div>
  <script type="module" crossorigin src="./assets/index-xxxxxx.js"></script>
</body>
EOF

# headless 渲染，stderr 里就有 Vue 的报错
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new \
  --enable-logging=stderr --log-level=0 --dump-dom \
  http://localhost:8765/verify.html 2>/tmp/chrome.log > /tmp/dom.html
grep -E 'CONSOLE.*TypeError|CONSOLE.*Cannot' /tmp/chrome.log
```

dump-dom 出来的 HTML 直接 grep `<div id="app"` 后面跟的内容，能立刻判断 Vue 是「正常挂载但渲染分支错」还是「setup 抛错整个挂掉」。