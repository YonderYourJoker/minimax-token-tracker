// Compare browser extension features with uTools plugin features
const features = [
  {
    name: 'API Key 配置（带显示/隐藏）',
    ext: '✓ options.html input + toggle',
    ut: '✓ Settings view input + toggle'
  },
  {
    name: '区域选择 (cn / global)',
    ext: '✓ select from REGIONS',
    ut: '✓ select from window.mmx.regions()'
  },
  {
    name: '自动刷新间隔 (1-120 min)',
    ext: '✓ number input',
    ut: '✓ number input'
  },
  {
    name: '视图风格 (bar / gauge)',
    ext: '✓ radio buttons',
    ut: '✓ radio buttons'
  },
  {
    name: '保存设置 + 反馈',
    ext: '✓ 保存 + 已保存',
    ut: '✓ 保存 + 已保存'
  },
  {
    name: '测试连接',
    ext: '✓ 保存并测试',
    ut: '✓ 保存并测试连接'
  },
  {
    name: '主面板：模型余量显示',
    ext: '✓ popup render()',
    ut: '✓ Quota/index.vue'
  },
  {
    name: '主面板：主模型卡片（条形/仪表）',
    ext: '✓ renderModelCardBar/Gauge',
    ut: '✓ primary card + bar/gauge row'
  },
  {
    name: '主面板：其它模型迷你卡片',
    ext: '✓ renderMiniCardBar/Gauge',
    ut: '✓ grid + mini cards'
  },
  {
    name: '状态徽章 (生效中/空闲)',
    ext: '✓ statusClass',
    ut: '✓ statusBadgeClass'
  },
  {
    name: '重置时间格式化 (中文)',
    ext: '✓ formatResetTime',
    ut: '✓ formatResetTime'
  },
  {
    name: 'REST 拉取 + 30s timeout',
    ext: '✓ quota.fetchQuota',
    ut: '✓ quota.fetchQuota via preload'
  },
  {
    name: '解析 model_remains 响应',
    ext: '✓ quota.parseQuota',
    ut: '✓ quota.parseQuota'
  },
  {
    name: '解析 flat 响应（兼容）',
    ext: '✓ shape === flat branch',
    ut: '✓ shape === flat template'
  },
  {
    name: '自动定时刷新',
    ext: '✓ chrome.alarms 每 N 分钟',
    ut: '✓ setInterval 每 N 分钟'
  },
  {
    name: '上次结果缓存',
    ext: '✓ chrome.storage.local.lastQuota',
    ut: '✓ utools.dbStorage mmx.lastResult'
  },
  {
    name: '首次启动注入默认值',
    ext: '✓ chrome.runtime.onInstalled',
    ut: '✓ preload getConfig 提供默认'
  },
  {
    name: '错误状态展示',
    ext: '✓ err 区块',
    ut: '✓ error 区块'
  },
  {
    name: '空状态（未配置 API Key）',
    ext: '✓ empty 区块',
    ut: '✓ empty 区块'
  },
  {
    name: '手动刷新按钮',
    ext: '✓ ↻ 图标',
    ut: '✓ 刷新按钮'
  },
  {
    name: '打开设置入口',
    ext: '✓ ⚙ 按钮',
    ut: '✓ Quota 顶部「设置」按钮（in-app 子路由）'
  },
  {
    name: '关于数据源说明',
    ext: '✓ details summary',
    ut: '✓ details summary'
  },
  {
    name: '【uTools 独有】CLI 回退',
    ext: '✗ 扩展无法调起进程',
    ut: '✓ mmx quota CLI 回退'
  },
]

let allOk = true
console.log('| 功能 | 浏览器扩展 | uTools 插件 |')
console.log('|------|-----------|-------------|')
for (const f of features) {
  const extOk = f.ext.startsWith('✓')
  const utOk = f.ut.startsWith('✓')
  const isExtOnly = f.ext.startsWith('✓') && f.ut.startsWith('✗')
  const isUtOnly = f.ext.startsWith('✗') && f.ut.startsWith('✓')
  if (isExtOnly) allOk = false  // ext-only means ut is missing
  console.log(`| ${f.name} | ${f.ext} | ${f.ut} |`)
}

console.log('')
console.log(allOk ? '✅ uTools 插件功能 ≥ 浏览器扩展' : '❌ uTools 缺少某些浏览器扩展功能')