/**
 * scripts/sync-extension.mjs
 *
 * Mirror files from `shared/` into `extension/lib/`. The MV3 extension has no
 * build step, so anything shared (quota client, design tokens) has to be
 * physically copied. Running this from `npm run sync:ext` keeps the two
 * halves in lockstep — running `npm run build` also chains it.
 */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

const sharedDir = resolve(root, 'shared')
const extLibDir = resolve(root, 'extension/lib')

const FILES = ['quota-client.js', 'theme.css']

if (!existsSync(sharedDir)) {
  console.error(`[sync:ext] 找不到 shared/ 目录: ${sharedDir}`)
  process.exit(1)
}
if (!existsSync(extLibDir)) {
  mkdirSync(extLibDir, { recursive: true })
}

let copied = 0
for (const name of FILES) {
  const src = resolve(sharedDir, name)
  const dst = resolve(extLibDir, name)
  if (!existsSync(src)) {
    console.warn(`[sync:ext] 跳过 ${name}（源不存在）`)
    continue
  }
  copyFileSync(src, dst)
  console.log(`[sync:ext] ${name} -> extension/lib/${name}`)
  copied++
}
console.log(`[sync:ext] 完成 (${copied} 个文件)`)
