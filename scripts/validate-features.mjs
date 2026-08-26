// Verify features array structure matches what App.vue expects
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const pluginText = execSync('unzip -p minimax-token-tracker-0.1.0.upx plugin.json', { encoding: 'utf8' })
const plugin = JSON.parse(pluginText)

const appVue = readFileSync('src/App.vue', 'utf8')

console.log('--- features 数组基础结构 ---')
console.log('features 是数组:', Array.isArray(plugin.features) ? '✅' : '❌')
console.log('features 长度:', plugin.features.length)

const codes = []
let allOk = true
for (let i = 0; i < plugin.features.length; i++) {
  const f = plugin.features[i]
  console.log(`\n[Feature #${i}]`)
  console.log('  code:', JSON.stringify(f.code), typeof f.code === 'string' ? '✅' : '❌')
  console.log('  explain:', typeof f.explain === 'string' ? '✅' : '❌', '(' + (f.explain || '').slice(0, 30) + ')')
  console.log('  cmds:', Array.isArray(f.cmds) ? '✅' : '❌', '(length=' + (f.cmds?.length || 0) + ')')
  if (!Array.isArray(f.cmds) || f.cmds.length === 0) {
    console.log('  ❌ cmds 至少要有 1 个')
    allOk = false
  }
  for (let j = 0; j < (f.cmds || []).length; j++) {
    console.log('    [' + j + ']', JSON.stringify(f.cmds[j]), typeof f.cmds[j] === 'string' ? '✅' : '❌')
  }
  codes.push(f.code)
}

console.log('\n--- code 唯一性 ---')
const uniqueCodes = new Set(codes)
console.log(uniqueCodes.size === codes.length ? '✅ 全部唯一' : '❌ 有重复')

console.log('\n--- 与 App.vue 路由匹配 ---')
const handledCodes = (appVue.match(/action\.code === '(\w+)'/g) || []).map(s => s.match(/'(\w+)'/)[1])
console.log('App.vue 中处理的 code:', handledCodes)
for (const code of codes) {
  if (handledCodes.includes(code)) {
    console.log(`  ✅ '${code}' 被 App.vue 处理`)
  } else {
    console.log(`  ❌ '${code}' 没有被 App.vue 处理（点击 cmds 后会走默认 fallback 路由）`)
  }
}

console.log('\n--- 默认 fallback 路由 ---')
const hasFallback = appVue.includes("route.value = 'quota'")
console.log(hasFallback ? '✅ 有默认 fallback 到 quota 路由' : '❌')

console.log('\n' + (allOk ? '✅ features 结构合法' : '❌ features 结构有问题'))