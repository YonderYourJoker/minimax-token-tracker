/**
 * extension/options.js
 * Save API key, region, and refresh interval. Test by calling fetchQuota
 * directly from the options page (the background refreshes on its own alarm).
 */
const $ = (id) => document.getElementById(id)

function fillRegions () {
  const sel = $('region')
  sel.innerHTML = ''
  for (const r of window.quota.REGIONS) {
    const opt = document.createElement('option')
    opt.value = r.id
    opt.textContent = r.label
    sel.appendChild(opt)
  }
}

function load () {
  chrome.storage.local.get(['apiKey', 'region', 'intervalMinutes'], v => {
    $('apiKey').value = v.apiKey || ''
    $('region').value = v.region || 'cn'
    $('interval').value = Number(v.intervalMinutes) || 5
  })
}

function save (alsoTest) {
  const apiKey = $('apiKey').value.trim()
  const region = $('region').value
  const intervalMinutes = Math.max(1, Math.min(120, Number($('interval').value) || 5))
  chrome.storage.local.set({ apiKey, region, intervalMinutes }, () => {
    showSaved()
    chrome.runtime.sendMessage({ type: 'setInterval', intervalMinutes })
    if (alsoTest) test()
  })
}

function test () {
  const result = $('result')
  result.className = 'result'
  result.textContent = '测试中...'
  const apiKey = $('apiKey').value.trim()
  const region = $('region').value
  window.quota.fetchQuota(apiKey, region).then(r => {
    if (!r.ok) {
      result.className = 'result err'
      result.textContent = '失败：' + (r.error || '未知错误')
      return
    }
    const p = window.quota.parseQuota(r.data)
    if (!p.ok) {
      result.className = 'result err'
      result.textContent = '响应解析失败：' + p.error
      return
    }
    result.className = 'result ok'
    let msg
    if (p.shape === 'model_remains' && p.models && p.models.length) {
      const general = p.models.find(m => m.modelName === 'general') || p.models[0]
      msg = `连接成功 · ${p.models.length} 个模型 · 通用 5h ${general.window.remainingPercent}% / 周 ${general.weekly.remainingPercent}%`
    } else {
      msg = `连接成功 · 已用 ${p.used ?? '—'} / ${p.total ?? '—'} (${p.percent ?? '—'}%)`
    }
    result.textContent = msg + ' · 来源 ' + r.source
  }).catch(e => {
    result.className = 'result err'
    result.textContent = '异常：' + (e?.message || String(e))
  })
}

function showSaved () {
  const saved = $('saved')
  saved.style.opacity = '1'
  setTimeout(() => { saved.style.opacity = '0' }, 1500)
}

document.addEventListener('DOMContentLoaded', () => {
  fillRegions()
  load()
  $('toggleKey').addEventListener('click', () => {
    const inp = $('apiKey')
    if (inp.type === 'password') { inp.type = 'text'; $('toggleKey').textContent = '隐藏' }
    else { inp.type = 'password'; $('toggleKey').textContent = '显示' }
  })
  $('save').addEventListener('click', () => save(false))
  $('test').addEventListener('click', () => save(true))
})