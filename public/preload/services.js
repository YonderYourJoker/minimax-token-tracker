const fs = require('node:fs')
const path = require('node:path')
const { execFile } = require('node:child_process')

// shared/quota-client.js — see README for the data-source / fallback design.
const quota = require(path.join(__dirname, '..', 'shared', 'quota-client.js'))

const KEY_API       = 'mmx.apiKey'
const KEY_REGION    = 'mmx.region'
const KEY_INTERVAL  = 'mmx.intervalMinutes'
const KEY_VIEW      = 'mmx.viewStyle'
const KEY_LAST      = 'mmx.lastResult'

// ----- 原始示例工具（保留旧行为） -----
window.services = {
  readFile (file) {
    return fs.readFileSync(file, { encoding: 'utf-8' })
  },
  writeTextFile (text) {
    const filePath = path.join(window.utools.getPath('downloads'), Date.now().toString() + '.txt')
    fs.writeFileSync(filePath, text, { encoding: 'utf-8' })
    return filePath
  },
  writeImageFile (base64Url) {
    const matchs = /^data:image\/([a-z]{1,20});base64,/i.exec(base64Url)
    if (!matchs) return
    const filePath = path.join(window.utools.getPath('downloads'), Date.now().toString() + '.' + matchs[1])
    fs.writeFileSync(filePath, base64Url.substring(matchs[0].length), { encoding: 'base64' })
    return filePath
  }
}

// ----- MiniMax token-tracker 业务封装 -----
window.mmx = {
  regions: () => quota.REGIONS,

  getConfig () {
    return {
      apiKey: window.utools.dbStorage.getItem(KEY_API) || '',
      region: window.utools.dbStorage.getItem(KEY_REGION) || 'cn',
      intervalMinutes: Number(window.utools.dbStorage.getItem(KEY_INTERVAL)) || 5,
      viewStyle: window.utools.dbStorage.getItem(KEY_VIEW) || 'bar'
    }
  },

  setConfig (cfg) {
    if (!cfg || typeof cfg !== 'object') return
    if (cfg.apiKey !== undefined)        window.utools.dbStorage.setItem(KEY_API, cfg.apiKey)
    if (cfg.region !== undefined)        window.utools.dbStorage.setItem(KEY_REGION, cfg.region)
    if (cfg.intervalMinutes !== undefined) window.utools.dbStorage.setItem(KEY_INTERVAL, String(cfg.intervalMinutes))
    if (cfg.viewStyle !== undefined && (cfg.viewStyle === 'bar' || cfg.viewStyle === 'gauge')) {
      window.utools.dbStorage.setItem(KEY_VIEW, cfg.viewStyle)
    }
  },

  /**
   * 拉取一次套餐余量。REST 失败时回退到 `mmx quota`（若已安装）。
   * 返回 { ok, source: 'rest'|'cli', data|stdout, error }.
   */
  async fetchQuota () {
    const { apiKey, region } = this.getConfig()
    if (!apiKey) {
      return { ok: false, error: '尚未配置 API Key，请先打开 MiniMax 设置' }
    }

    const r = await quota.fetchQuota(apiKey, region)
    if (r.ok) {
      const result = { ok: true, source: 'rest', data: r.data, fetchedAt: Date.now() }
      window.utools.dbStorage.setItem(KEY_LAST, JSON.stringify(result))
      return result
    }

    // REST 失败，回退到 mmx CLI。
    const cli = await runMmxCli(apiKey)
    if (cli.ok) {
      const result = {
        ok: true,
        source: 'cli',
        stdout: cli.stdout,
        note: 'REST 接口失败，已回退到 mmx CLI 输出（未解析）',
        fetchedAt: Date.now()
      }
      window.utools.dbStorage.setItem(KEY_LAST, JSON.stringify(result))
      return result
    }

    return { ok: false, error: 'REST 与 CLI 调用均失败: ' + r.error + ' | CLI: ' + cli.error }
  },

  getLastResult () {
    try {
      const raw = window.utools.dbStorage.getItem(KEY_LAST)
      return raw ? JSON.parse(raw) : null
    } catch (e) { return null }
  }
}

function runMmxCli (apiKey) {
  return new Promise(resolve => {
    execFile('mmx', ['quota', '--api-key', apiKey], { timeout: 30000 }, (err, stdout, stderr) => {
      if (err) return resolve({ ok: false, error: (stderr && stderr.trim()) || err.message })
      resolve({ ok: true, stdout })
    })
  })
}