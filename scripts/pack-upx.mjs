/**
 * scripts/pack-upx.mjs
 *
 * 将 `dist/` 目录打包成 `<name>-<version>.upx`（uTools 插件安装包）。
 * `.upx` 本质就是 ZIP，uTools 读取根目录的 `plugin.json` 作为清单。
 *
 * 用法:
 *   node scripts/pack-upx.mjs
 *   或 npm run pack  /  npm run pack:build
 */
import { createWriteStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import archiver from 'archiver'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const root = resolve(__dirname, '..')
const distDir = resolve(root, 'dist')

if (!existsSync(distDir)) {
  console.error(`[pack] 找不到 dist/ 目录: ${distDir}`)
  console.error('[pack] 请先运行 `npm run build`')
  process.exit(1)
}

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const outName = `${pkg.name}-${pkg.version}.upx`
const outFile = resolve(root, outName)

// 防御性排除（dist/ 目前是干净的，但保留以防未来加入 source map 等产物）
const EXCLUDE = [
  /\.map$/i,
  /\.git\b/i,
  /\bnode_modules\b/i,
  /\.DS_Store$/,
  /Thumbs\.db$/i,
  /\.(log|swp|swo)$/i,
  /^\.vscode$/i,
  /^\.idea$/i,
]

function shouldExclude (relPath) {
  const parts = relPath.split(/[\\/]/)
  return parts.some(p => EXCLUDE.some(re => re.test(p)))
}

const output = createWriteStream(outFile)
const archive = archiver('zip', { zlib: { level: 9 } })

let total = 0

output.on('close', () => {
  console.log(`[pack] 已生成 ${outName} (${archive.pointer()} 字节, ${total} 个文件)`)
})
archive.on('warning', e => console.warn('[pack] warning:', e.message))
archive.on('error', e => { throw e })
archive.on('entry', e => {
  total++
  console.log('  +', e.name)
})

archive.pipe(output)

function walk (dir) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name)
    const st = statSync(abs)
    const rel = relative(distDir, abs)
    if (st.isDirectory()) { walk(abs); continue }
    if (shouldExclude(rel)) continue
    // ZIP 规范要求使用 '/' 作为路径分隔符（即使在 Windows 上）
    const entryName = rel.split(sep).join('/')
    archive.file(abs, { name: entryName })
  }
}

console.log(`[pack] 正在打包 ${distDir} -> ${outFile}`)
walk(distDir)
archive.finalize()