/**
 * extension/background.js
 *
 * MV3 service worker. Loads shared/quota-client.js via importScripts (it
 * declares its API on `self`, which we then call as `quotaClient.fetchQuota`).
 * Pulls quota on install + on a 5-min alarm + on popup "refresh" messages.
 * Caches the latest result in chrome.storage.local so the popup can render
 * synchronously on open.
 */

try {
  importScripts('lib/quota-client.js')
} catch (e) {
  console.error('[mmx] failed to load lib/quota-client.js', e)
}

const ALARM_NAME = 'mmx-refresh'
const DEFAULTS = { region: 'cn', intervalMinutes: 5, viewStyle: 'bar' }

async function readSettings () {
  return new Promise(resolve => {
    chrome.storage.local.get(['apiKey', 'region', 'intervalMinutes', 'viewStyle'], v => resolve({
      apiKey: v.apiKey || '',
      region: v.region || DEFAULTS.region,
      intervalMinutes: Number(v.intervalMinutes) || DEFAULTS.intervalMinutes,
      viewStyle: v.viewStyle || DEFAULTS.viewStyle
    }))
  })
}

async function setAlarm () {
  const { intervalMinutes } = await readSettings()
  const minutes = Math.max(1, Math.min(120, intervalMinutes))
  // Chrome alarms need >= 1 minute. The first fire is non-deterministic.
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: minutes, delayInMinutes: minutes })
}

async function refresh () {
  const { apiKey, region } = await readSettings()
  if (!apiKey) {
    await chrome.storage.local.set({
      lastError: '尚未配置 API Key',
      lastFetchedAt: 0,
      lastQuota: null
    })
    return
  }
  try {
    const r = await self.quota.fetchQuota(apiKey, region)
    if (r.ok) {
      const parsed = self.quota.parseQuota(r.data)
      await chrome.storage.local.set({
        lastQuota: parsed.ok ? parsed : null,
        lastRaw: r.data,
        lastError: '',
        lastFetchedAt: Date.now(),
        lastSource: r.source || 'rest'
      })
    } else {
      await chrome.storage.local.set({
        lastError: r.error || '请求失败',
        lastFetchedAt: Date.now()
      })
    }
  } catch (e) {
    await chrome.storage.local.set({
      lastError: (e && e.message) || String(e),
      lastFetchedAt: Date.now()
    })
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const cur = await chrome.storage.local.get(['region', 'intervalMinutes', 'viewStyle'])
  const patch = {}
  if (!cur.region) patch.region = DEFAULTS.region
  if (!cur.intervalMinutes) patch.intervalMinutes = DEFAULTS.intervalMinutes
  if (!cur.viewStyle) patch.viewStyle = DEFAULTS.viewStyle
  if (Object.keys(patch).length) await chrome.storage.local.set(patch)
  await setAlarm()
  refresh()
})

chrome.runtime.onStartup.addListener(() => { setAlarm(); refresh() })

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    console.log('[mmx] refresh alarm fired')
    refresh()
  }
})

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return
  if (msg.type === 'refresh') {
    refresh().then(() => sendResponse({ ok: true }))
    return true
  }
  if (msg.type === 'setInterval') {
    chrome.storage.local.set({ intervalMinutes: msg.intervalMinutes }, () => {
      setAlarm().then(() => sendResponse({ ok: true }))
    })
    return true
  }
})