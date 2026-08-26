// Verify the .upx archive structure matches uTools requirements
import { execSync } from 'node:child_process'

const out = execSync('unzip -l minimax-token-tracker-0.1.0.upx', { encoding: 'utf8' })
console.log(out)

// Parse: each entry line has format "<length> <date> <time>  <name>"
// The summary line "<total> <...> N files" is filtered by checking that the name
// is not "N files" and contains at least one character that could be a file.
const lines = out.split('\n')
  .filter(l => /^\s+\d+\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+/.test(l))
  .map(l => {
    // After the time HH:MM, there are 2+ spaces then the filename
    const m = l.match(/\d{2}:\d{2}\s+(\S.*)$/)
    return m ? m[1].trim() : null
  })
  .filter(Boolean)

const entries = lines

console.log('--- 结构检查 ---')
const checks = [
  ['plugin.json 在 zip 根', entries.includes('plugin.json')],
  ['logo.png 在 zip 根', entries.includes('logo.png')],
  ['index.html 在 zip 根', entries.includes('index.html')],
  ['preload/services.js', entries.includes('preload/services.js')],
  ['shared/quota-client.js', entries.includes('shared/quota-client.js')],
  ['assets/ 目录有文件', entries.some(e => e.startsWith('assets/'))],
]
let allOk = true
for (const [name, ok] of checks) {
  console.log(ok ? '✅' : '❌', name)
  if (!ok) allOk = false
}

const hasDistPrefix = entries.some(e => e.startsWith('dist/'))
console.log(hasDistPrefix ? '❌' : '✅', '无 dist/ 前缀污染')

const hasBackslash = entries.some(e => e.includes('\\'))
console.log(hasBackslash ? '❌' : '✅', '路径统一用前斜杠 /')

const junk = entries.filter(e =>
  /\.map$/.test(e) ||
  /node_modules/.test(e) ||
  /\.DS_Store/.test(e) ||
  /\.git\//.test(e)
)
console.log(junk.length === 0 ? '✅' : '❌', '无杂项文件', junk.length ? ': ' + junk.join(', ') : '')

// Cross-check: plugin.json field paths must exist in zip
const pluginJsonText = execSync('unzip -p minimax-token-tracker-0.1.0.upx plugin.json', { encoding: 'utf8' })
const plugin = JSON.parse(pluginJsonText)

console.log('\n--- plugin.json 字段与 zip 条目匹配 ---')
const fieldChecks = [
  ['main', plugin.main],
  ['logo', plugin.logo],
  ['preload', plugin.preload],
]
for (const [field, value] of fieldChecks) {
  const exists = entries.includes(value)
  console.log(exists ? '✅' : '❌', `${field} = "${value}"`)
  if (!exists) allOk = false
}

console.log('\n' + (allOk ? '✅ 所有结构检查通过' : '❌ 存在结构问题'))