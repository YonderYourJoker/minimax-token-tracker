# MiniMax Token Tracker — 开发文档索引

> 这里沉淀每次踩过的坑与已验证可用的开发流程，方便下次直接照抄。

| 文档 | 内容 |
| --- | --- |
| [utools-plugin-dev.md](./utools-plugin-dev.md) | uTools 插件的完整开发流程：目录约定 → 调试模式 → 生产构建 → 打包 → 安装；含 Windows / macOS 上的注意点。 |
| [vue3-template-gotcha.md](./vue3-template-gotcha.md) | **本次踩到的 bug**：Vue 3 模板编译器把 `window` / `document` / `globalThis` 误判成 setup 绑定，导致 `_ctx.window.quota` 为 `undefined`，整个面板渲染成空白。复现 → 修复 → 防御。 |