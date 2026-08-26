import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

/**
 * After Vite emits dist/, mirror shared/ into dist/shared/ so the uTools
 * preload can `require('../shared/quota-client.js')` at runtime.
 */
function copyShared () {
  return {
    name: 'copy-shared-to-dist',
    closeBundle () {
      const srcDir = resolve(__dirname, 'shared')
      const dstDir = resolve(__dirname, 'dist/shared')
      mkdirSync(dstDir, { recursive: true })
      copyFileSync(resolve(srcDir, 'quota-client.js'), resolve(dstDir, 'quota-client.js'))
      copyFileSync(resolve(srcDir, 'package.json'),   resolve(dstDir, 'package.json'))
    }
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue(), copyShared()],
  base: './'
})