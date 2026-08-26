/**
 * extension/popup.js
 * Reads cached state from chrome.storage.local (populated by background.js)
 * and renders the popup. Click "refresh" to ask the service worker to fetch.
 */
const $ = (s) => document.querySelector(s)

function escapeHtml (s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
}

function statusClass (s) {
  if (s === 1) return 'badge ok'
  if (s === 3) return 'badge idle'
  return 'badge'
}

function renderModelCardBar (m) {
  const winReset = window.quota.formatResetTime(m.window.remainsMs)
  const wkReset  = window.quota.formatResetTime(m.weekly.remainsMs)
  const boost = m.weekly.boostPermille
    ? `<span class="boost">+${m.weekly.boostPermille / 1000}%</span>` : ''
  return `
    <section class="card primary">
        <div class="card-head">
          <h2>${escapeHtml(m.modelLabel)}</h2>
          <span class="${statusClass(m.window.status)}">${escapeHtml(m.window.statusLabel)}</span>
        </div>
        <div class="row">
          <div class="col">
            <div class="dim">5h 窗口</div>
            <div class="big-num"><span class="remain">${m.window.remainingPercent}<small>%</small></span><span class="unit">剩余</span></div>
            <div class="track"><div class="fill" style="width:${m.window.remainingPercent}%"></div></div>
            <div class="legend">已用 ${m.window.usedPercent}% · ${escapeHtml(winReset)}</div>
          </div>
          <div class="col">
            <div class="dim">本周</div>
            <div class="big-num"><span class="remain">${m.weekly.remainingPercent}<small>%</small></span><span class="unit">剩余</span></div>
            <div class="track"><div class="fill" style="width:${m.weekly.remainingPercent}%"></div></div>
            <div class="legend">已用 ${m.weekly.usedPercent}% · ${escapeHtml(wkReset)} ${boost}</div>
          </div>
        </div>
      </section>`
}

function renderModelCardGauge (m) {
  const winReset = window.quota.formatResetTime(m.window.remainsMs)
  const wkReset  = window.quota.formatResetTime(m.weekly.remainsMs)
  const boost = m.weekly.boostPermille
    ? `<span class="boost">+${m.weekly.boostPermille / 1000}%</span>` : ''
  const win = window.quota.gaugeSVG(m.window.remainingPercent, { size: 180, label: '5h 剩余' })
  const wk  = window.quota.gaugeSVG(m.weekly.remainingPercent, { size: 180, label: '周剩余' })
  return `
    <section class="card primary">
        <div class="card-head">
          <h2>${escapeHtml(m.modelLabel)}</h2>
          <span class="${statusClass(m.window.status)}">${escapeHtml(m.window.statusLabel)}</span>
        </div>
        <div class="row gauge-row">
          <div class="col gauge-col">
            <div class="gauge-wrap">${win}</div>
            <div class="legend center">已用 ${m.window.usedPercent}% · ${escapeHtml(winReset)}</div>
          </div>
          <div class="col gauge-col">
            <div class="gauge-wrap">${wk}</div>
            <div class="legend center">已用 ${m.weekly.usedPercent}% · ${escapeHtml(wkReset)} ${boost}</div>
          </div>
        </div>
      </section>`
}

function renderMiniCardBar (m) {
  const winReset = window.quota.formatResetTime(m.window.remainsMs)
  const wkReset  = window.quota.formatResetTime(m.weekly.remainsMs)
  return `
    <section class="card small">
      <div class="card-head">
        <h2>${escapeHtml(m.modelLabel)}</h2>
        <span class="${statusClass(m.window.status)}">${escapeHtml(m.window.statusLabel)}</span>
      </div>
      <div class="mini-row">
        <div class="mini-col">
          <div class="dim">5h</div>
          <div class="track mini"><div class="fill" style="width:${m.window.remainingPercent}%"></div></div>
          <div class="mini-val">${m.window.remainingPercent}% 剩余</div>
          <div class="mini-reset">${escapeHtml(winReset)}</div>
        </div>
        <div class="mini-col">
          <div class="dim">周</div>
          <div class="track mini"><div class="fill" style="width:${m.weekly.remainingPercent}%"></div></div>
          <div class="mini-val">${m.weekly.remainingPercent}% 剩余</div>
          <div class="mini-reset">${escapeHtml(wkReset)}</div>
        </div>
      </div>
    </section>`
}

function renderMiniCardGauge (m) {
  const winReset = window.quota.formatResetTime(m.window.remainsMs)
  const wkReset  = window.quota.formatResetTime(m.weekly.remainsMs)
  const win = window.quota.gaugeSVG(m.window.remainingPercent, { size: 88, strokeWidth: 5 })
  const wk  = window.quota.gaugeSVG(m.weekly.remainingPercent, { size: 88, strokeWidth: 5 })
  return `
    <section class="card small">
      <div class="card-head">
        <h2>${escapeHtml(m.modelLabel)}</h2>
        <span class="${statusClass(m.window.status)}">${escapeHtml(m.window.statusLabel)}</span>
      </div>
      <div class="mini-gauge-row">
        <div class="mini-gauge-col">
          <div class="gauge-wrap mini">${win}</div>
          <div class="mini-label">5h</div>
          <div class="mini-reset">${escapeHtml(winReset)}</div>
        </div>
        <div class="mini-gauge-col">
          <div class="gauge-wrap mini">${wk}</div>
          <div class="mini-label">周</div>
          <div class="mini-reset">${escapeHtml(wkReset)}</div>
        </div>
      </div>
    </section>`
}

function render (state) {
  const main = $('#content')
  const meta = $('#meta')
  meta.textContent = ''

  if (!state.apiKey) {
    main.innerHTML = `<div class="empty"><p>尚未配置 API Key。</p><button id="go-options">打开设置</button></div>`
    $('#go-options').addEventListener('click', () => chrome.runtime.openOptionsPage())
    return
  }

  if (state.lastError) {
    main.innerHTML = `<div class="err"><div class="msg">${escapeHtml(state.lastError)}</div><button id="retry">重试</button></div>`
    $('#retry').addEventListener('click', refresh)
    if (state.lastFetchedAt) meta.textContent = '上次尝试：' + new Date(state.lastFetchedAt).toLocaleTimeString()
    return
  }

  const p = state.lastQuota
  if (!p) {
    main.innerHTML = `<div class="hint">还没有数据，正在拉取...</div>`
    refresh()
    return
  }

  const isGauge = state.viewStyle === 'gauge'

  if (p.shape === 'model_remains' && p.models && p.models.length) {
    const general = p.models.find(m => m.modelName === 'general') || p.models[0]
    const others = p.models.filter(m => m !== general)
    let html = isGauge ? renderModelCardGauge(general) : renderModelCardBar(general)
    if (others.length) {
      html += `<div class="section-title">其它模型</div>`
      for (const m of others) html += isGauge ? renderMiniCardGauge(m) : renderMiniCardBar(m)
    }
    main.innerHTML = html
  } else if (p.shape === 'flat') {
    main.innerHTML = `
      <section class="card primary">
        <div class="card-head"><h2>套餐额度</h2></div>
        <div class="big-num"><span class="remain">${p.remaining ?? '—'}</span><span class="slash">/</span><span class="total">${p.total ?? '—'}</span></div>
        <div class="track"><div class="fill" style="width:${Math.min(100, p.percent || 0)}%"></div></div>
        <div class="legend">已用 ${p.used ?? '—'} (${p.percent}%)</div>
      </section>`
  } else {
    main.innerHTML = `<div class="hint">无法识别的响应结构</div>`
  }

  if (state.lastFetchedAt) {
    const t = new Date(state.lastFetchedAt)
    meta.textContent = '更新于 ' + t.toLocaleTimeString() + ' · 来源 ' + (state.lastSource === 'cli' ? 'CLI' : 'REST')
  }
}

function refresh () {
  $('#refresh').disabled = true
  chrome.runtime.sendMessage({ type: 'refresh' }, () => {
    setTimeout(() => {
      chrome.storage.local.get(['apiKey','lastQuota','lastError','lastFetchedAt','lastSource','viewStyle'], render)
      $('#refresh').disabled = false
    }, 300)
  })
}

$('#refresh').addEventListener('click', refresh)
$('#open-options').addEventListener('click', () => chrome.runtime.openOptionsPage())

document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get(['apiKey','lastQuota','lastError','lastFetchedAt','lastSource','viewStyle'], render)
})