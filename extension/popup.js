/**
 * extension/popup.js
 *
 * Single-window, two-view popup:
 *   - 'quota'    → read chrome.storage.local cached state and render quota cards
 *   - 'settings' → render settings form inline (no chrome.runtime.openOptionsPage)
 *
 * Mirrors the Vue App.vue route behavior so the popup and uTools feel the same.
 *
 * The bar buttons (#back / #refresh / #open-settings) and dynamic #content
 * buttons use event delegation: listeners are bound ONCE on the document,
 * dispatching by id. Avoids the trap of re-binding listeners on every paint.
 */
const $ = (s) => document.querySelector(s)

function escapeHtml (s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]))
}

// ----- State machine -----
const VIEWS = { QUOTA: 'quota', SETTINGS: 'settings' }
let view = VIEWS.QUOTA
let stateCache = null

function setView (next) {
  view = next
  const title = $('#title')
  const back = $('#back')
  const refresh = $('#refresh')
  const settingsBtn = $('#open-settings')
  if (view === VIEWS.SETTINGS) {
    title.textContent = '设置'
    back.hidden = false
    refresh.hidden = true
    settingsBtn.hidden = true
    renderSettings()
  } else {
    title.textContent = 'MiniMax 余量'
    back.hidden = true
    refresh.hidden = false
    settingsBtn.hidden = false
    paint(stateCache)
  }
}

function renderSettings () {
  const main = $('#content')
  const meta = $('#meta')
  meta.textContent = ''
  main.innerHTML = ''
  // mount() reads chrome.storage.local itself, populates the form, binds its
  // own event listeners to the form-internal buttons (so we don't need to
  // re-delegate them).
  window.MmxSettingsForm.mount(main, {
    compact: true,
    onSaved: () => {
      // After saving, immediately head back to quota view and trigger refresh.
      loadStateFromStorage(() => setView(VIEWS.QUOTA))
      refresh()
    }
  })
}

// ----- Render: quota view -----

function renderModelCardBar (m, winState, wkState) {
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
            <div class="track ${winState.className}"><div class="fill" style="width:${m.window.remainingPercent}%"></div></div>
            <div class="legend">已用 ${m.window.usedPercent}% · ${escapeHtml(winReset)} <span class="state-label">· ${winState.label}</span></div>
          </div>
          <div class="col">
            <div class="dim">本周</div>
            <div class="big-num"><span class="remain">${m.weekly.remainingPercent}<small>%</small></span><span class="unit">剩余</span></div>
            <div class="track ${wkState.className}"><div class="fill" style="width:${m.weekly.remainingPercent}%"></div></div>
            <div class="legend">已用 ${m.weekly.usedPercent}% · ${escapeHtml(wkReset)} ${boost} <span class="state-label">· ${wkState.label}</span></div>
          </div>
        </div>
      </section>`
}

function renderModelCardGauge (m, winState, wkState) {
  const winReset = window.quota.formatResetTime(m.window.remainsMs)
  const wkReset  = window.quota.formatResetTime(m.weekly.remainsMs)
  const boost = m.weekly.boostPermille
    ? `<span class="boost">+${m.weekly.boostPermille / 1000}%</span>` : ''
  const win = window.quota.gaugeSVG(m.window.remainingPercent, { size: 180, label: '5h 剩余' })
  const wk  = window.quota.gaugeSVG(m.weekly.remainingPercent,  { size: 180, label: '周剩余' })
  return `
    <section class="card primary">
        <div class="card-head">
          <h2>${escapeHtml(m.modelLabel)}</h2>
          <span class="${statusClass(m.window.status)}">${escapeHtml(m.window.statusLabel)}</span>
        </div>
        <div class="row gauge-row">
          <div class="col gauge-col">
            <div class="gauge-wrap ${winState.className}">${win}</div>
            <div class="legend center">已用 ${m.window.usedPercent}% · ${escapeHtml(winReset)} · ${winState.label}</div>
          </div>
          <div class="col gauge-col">
            <div class="gauge-wrap ${wkState.className}">${wk}</div>
            <div class="legend center">已用 ${m.weekly.usedPercent}% · ${escapeHtml(wkReset)} ${boost} · ${wkState.label}</div>
          </div>
        </div>
      </section>`
}

function renderMiniCardBar (m, winState, wkState) {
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
          <div class="dim">5h · ${winState.label}</div>
          <div class="track mini ${winState.className}"><div class="fill" style="width:${m.window.remainingPercent}%"></div></div>
          <div class="mini-val">${m.window.remainingPercent}% 剩余</div>
          <div class="mini-reset">${escapeHtml(winReset)}</div>
        </div>
        <div class="mini-col">
          <div class="dim">周 · ${wkState.label}</div>
          <div class="track mini ${wkState.className}"><div class="fill" style="width:${m.weekly.remainingPercent}%"></div></div>
          <div class="mini-val">${m.weekly.remainingPercent}% 剩余</div>
          <div class="mini-reset">${escapeHtml(wkReset)}</div>
        </div>
      </div>
    </section>`
}

function renderMiniCardGauge (m, winState, wkState) {
  const winReset = window.quota.formatResetTime(m.window.remainsMs)
  const wkReset  = window.quota.formatResetTime(m.weekly.remainsMs)
  const win = window.quota.gaugeSVG(m.window.remainingPercent, { size: 88, strokeWidth: 5 })
  const wk  = window.quota.gaugeSVG(m.weekly.remainingPercent,  { size: 88, strokeWidth: 5 })
  return `
    <section class="card small">
      <div class="card-head">
        <h2>${escapeHtml(m.modelLabel)}</h2>
        <span class="${statusClass(m.window.status)}">${escapeHtml(m.window.statusLabel)}</span>
      </div>
      <div class="mini-gauge-row">
        <div class="mini-gauge-col">
          <div class="gauge-wrap mini ${winState.className}">${win}</div>
          <div class="mini-label">5h · ${winState.label}</div>
          <div class="mini-reset">${escapeHtml(winReset)}</div>
        </div>
        <div class="mini-gauge-col">
          <div class="gauge-wrap mini ${wkState.className}">${wk}</div>
          <div class="mini-label">周 · ${wkState.label}</div>
          <div class="mini-reset">${escapeHtml(wkReset)}</div>
        </div>
      </div>
    </section>`
}

function statusClass (s) {
  if (s === 1) return 'badge ok'
  if (s === 3) return 'badge idle'
  return 'badge'
}

function paint (state) {
  // Skip paint while settings view is mounted — otherwise onChanged from the
  // background alarm will wipe out the in-flight form.
  if (view !== VIEWS.QUOTA) return
  stateCache = state
  const main = $('#content')
  const meta = $('#meta')
  if (!state) { main.innerHTML = '<div class="hint">加载中...</div>'; return }

  meta.textContent = ''
  if (!state.apiKey) {
    main.innerHTML = `<div class="empty"><p>尚未配置 API Key。</p><button id="go-settings" type="button" class="primary">打开设置</button></div>`
    return
  }
  if (state.lastError) {
    main.innerHTML = `<div class="err"><div class="msg">${escapeHtml(state.lastError)}</div><button id="retry" type="button" class="primary">重试</button></div>`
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
    const winState = window.quota.quotaState(general.window.remainingPercent)
    const wkState  = window.quota.quotaState(general.weekly.remainingPercent)
    let html = isGauge ? renderModelCardGauge(general, winState, wkState) : renderModelCardBar(general, winState, wkState)
    if (others.length) {
      html += `<div class="section-title">其它模型</div>`
      for (const m of others) {
        const mWin = window.quota.quotaState(m.window.remainingPercent)
        const mWk  = window.quota.quotaState(m.weekly.remainingPercent)
        html += isGauge ? renderMiniCardGauge(m, mWin, mWk) : renderMiniCardBar(m, mWin, mWk)
      }
    }
    main.innerHTML = html
  } else if (p.shape === 'flat') {
    const flatState = window.quota.quotaState(p.percent || 0)
    main.innerHTML = `
      <section class="card primary">
        <div class="card-head"><h2>套餐额度</h2><span class="state-label">${flatState.label}</span></div>
        <div class="big-num"><span class="remain">${p.remaining ?? '—'}</span><span class="slash">/</span><span class="total">${p.total ?? '—'}</span></div>
        <div class="track ${flatState.className}"><div class="fill" style="width:${Math.min(100, p.percent || 0)}%"></div></div>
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

function loadStateFromStorage (cb) {
  chrome.storage.local.get(['apiKey','lastQuota','lastError','lastFetchedAt','lastSource','viewStyle'], state => {
    if (cb) cb(state)
    else paint(state)
  })
}

function refresh () {
  $('#refresh').disabled = true
  chrome.runtime.sendMessage({ type: 'refresh' }, () => {
    setTimeout(() => {
      loadStateFromStorage()
      $('#refresh').disabled = false
    }, 300)
  })
}

// ----- Event delegation (bind once) -----
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[id]')
  if (!btn) return
  switch (btn.id) {
    case 'refresh': refresh(); break
    case 'open-settings': setView(VIEWS.SETTINGS); break
    case 'back': setView(VIEWS.QUOTA); break
    case 'go-settings': setView(VIEWS.SETTINGS); break
    case 'retry': refresh(); break
  }
})

// ----- Background alarm refresh: only re-paint quota view -----
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  if (view !== VIEWS.QUOTA) return
  loadStateFromStorage()
})

document.addEventListener('DOMContentLoaded', () => {
  loadStateFromStorage()
})
