/**
 * extension/lib/settings-form.js
 *
 * Shared settings form, loaded in two places:
 *   1. popup.js   — settings rendered inside the popup (no new tab)
 *   2. options.js — settings rendered as the standalone options page
 *
 * Exposes: window.MmxSettingsForm.mount(rootEl, { compact, onSaved }).
 *
 * compact = true  → popup-style (smaller padding, <details> collapsed by default)
 * compact = false → options-style (full padding, <details> open by default)
 *
 * No build step here — plain UMD wrapper, same convention as quota-client.js.
 */
(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  if (typeof root !== 'undefined') root.MmxSettingsForm = api
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis, function () {
  function escapeHtml (s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]))
  }

  function regionOptionsHtml (selected) {
    return (window.quota.REGIONS || [])
      .map(r => `<option value="${r.id}"${r.id === selected ? ' selected' : ''}>${escapeHtml(r.label)}</option>`)
      .join('')
  }

  /**
   * Build the form HTML. `compact` shrinks padding and collapses <details>.
   */
  function buildFormHTML (state, opts) {
    opts = opts || {}
    const compact = !!opts.compact
    const apiKey = escapeHtml(state && state.apiKey || '')
    const region = (state && state.region) || 'cn'
    const interval = Number(state && state.intervalMinutes) || 5
    const viewStyle = (state && state.viewStyle === 'gauge') ? 'gauge' : 'bar'
    const wrapClass = compact ? 'settings settings-compact' : 'settings'

    return `
      <div class="${wrapClass}">
        <label class="field">
          <span class="label">API Key</span>
          <div class="key-row">
            <input id="mmx-apiKey" type="password" autocomplete="off" spellcheck="false" placeholder="sk-xxxxxxxxxxxxxxxx" value="${apiKey}" />
            <button id="mmx-toggleKey" type="button" class="ghost">显示</button>
          </div>
          <span class="hint">以 <code>sk-</code> 开头。本扩展直接调用官方 REST 接口。</span>
        </label>

        <label class="field">
          <span class="label">接入区域</span>
          <select id="mmx-region">${regionOptionsHtml(region)}</select>
          <span class="hint">默认 China 站点 (www.minimaxi.com)。</span>
        </label>

        <label class="field">
          <span class="label">自动刷新间隔（分钟）</span>
          <input id="mmx-interval" type="number" min="1" max="120" value="${interval}" />
          <span class="hint">后台每 N 分钟拉取一次。最小 1 分钟。</span>
        </label>

        <div class="field">
          <span class="label">进度展示</span>
          <div class="view-toggles">
            <label class="view-opt${viewStyle === 'bar' ? ' active' : ''}" data-view="bar">
              <input type="radio" name="mmx-view" value="bar"${viewStyle === 'bar' ? ' checked' : ''} />
              <span class="view-icon view-icon-bar">
                <span class="bar-track"><span class="bar-fill"></span></span>
              </span>
              <span class="view-name">条形</span>
              <span class="view-desc">水平进度条</span>
            </label>
            <label class="view-opt${viewStyle === 'gauge' ? ' active' : ''}" data-view="gauge">
              <input type="radio" name="mmx-view" value="gauge"${viewStyle === 'gauge' ? ' checked' : ''} />
              <span class="view-icon view-icon-gauge">
                <svg viewBox="0 0 60 40" width="34" height="24" aria-hidden="true">
                  <path d="M 8 36 A 22 22 0 0 1 52 36" stroke="rgba(127,127,127,0.3)" stroke-width="5" fill="none" stroke-linecap="round"/>
                  <path d="M 8 36 A 22 22 0 0 1 52 36" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="41.5 69.1"/>
                </svg>
              </span>
              <span class="view-name">仪表盘</span>
              <span class="view-desc">半圆仪表</span>
            </label>
          </div>
          <span class="hint">切换 popup 中 5h / 周额度的展示样式。</span>
        </div>

        <div class="actions">
          <button id="mmx-save" type="button" class="primary">保存</button>
          <button id="mmx-test" type="button" class="secondary">保存并测试</button>
          <span id="mmx-saved" class="saved">已保存</span>
        </div>

        <div id="mmx-result" class="result"></div>

        <hr />

        <details${compact ? '' : ' open'}>
          <summary>关于数据源</summary>
          <p>浏览器扩展无法运行本地 CLI，只支持官方 REST 接口 <code>GET https://www.minimaxi.com/v1/token_plan/remains</code>（携带 <code>Authorization: Bearer &lt;API Key&gt;</code>）。若需切换到 Global 账号，请选择对应区域。</p>
        </details>
      </div>
    `
  }

  function readForm () {
    const apiKey = document.getElementById('mmx-apiKey').value.trim()
    const region = document.getElementById('mmx-region').value
    const intervalMinutes = Math.max(1, Math.min(120, Number(document.getElementById('mmx-interval').value) || 5))
    const viewRadio = document.querySelector('input[name="mmx-view"]:checked')
    const viewStyle = viewRadio ? viewRadio.value : 'bar'
    return { apiKey, region, intervalMinutes, viewStyle }
  }

  function setResult (text, kind) {
    const el = document.getElementById('mmx-result')
    if (!el) return
    el.className = 'result' + (kind ? ' ' + kind : '')
    el.textContent = text || ''
  }

  function flashSaved () {
    const el = document.getElementById('mmx-saved')
    if (!el) return
    el.style.opacity = '1'
    setTimeout(() => { el.style.opacity = '0' }, 1500)
  }

  function save (alsoTest) {
    const cfg = readForm()
    return new Promise(resolve => {
      chrome.storage.local.set(cfg, () => {
        flashSaved()
        chrome.runtime.sendMessage({ type: 'setInterval', intervalMinutes: cfg.intervalMinutes })
        if (alsoTest) test().then(resolve)
        else resolve(cfg)
      })
    })
  }

  async function test () {
    setResult('测试中...')
    const cfg = readForm()
    try {
      const r = await window.quota.fetchQuota(cfg.apiKey, cfg.region)
      if (!r.ok) {
        setResult('失败：' + (r.error || '未知错误'), 'err')
        return
      }
      const p = window.quota.parseQuota(r.data)
      if (!p.ok) {
        setResult('响应解析失败：' + p.error, 'err')
        return
      }
      let msg
      if (p.shape === 'model_remains' && p.models && p.models.length) {
        const general = p.models.find(m => m.modelName === 'general') || p.models[0]
        msg = `连接成功 · ${p.models.length} 个模型 · 通用 5h ${general.window.remainingPercent}% / 周 ${general.weekly.remainingPercent}%`
      } else {
        msg = `连接成功 · 已用 ${p.used ?? '—'} / ${p.total ?? '—'} (${p.percent ?? '—'}%)`
      }
      setResult(msg + ' · 来源 ' + (r.source || 'rest'), 'ok')
    } catch (e) {
      setResult('异常：' + (e && e.message || String(e)), 'err')
    }
  }

  /**
   * Render the form into `rootEl`. Loads current settings from storage, then
   * wires up all event listeners. Call once on view entry.
   */
  function mount (rootEl, opts) {
    opts = opts || {}
    const compact = !!opts.compact
    const onSaved = opts.onSaved

    chrome.storage.local.get(['apiKey', 'region', 'intervalMinutes', 'viewStyle'], state => {
      rootEl.innerHTML = buildFormHTML(state, { compact })

      // Toggle visibility of API key
      document.getElementById('mmx-toggleKey').addEventListener('click', () => {
        const inp = document.getElementById('mmx-apiKey')
        const btn = document.getElementById('mmx-toggleKey')
        if (inp.type === 'password') { inp.type = 'text'; btn.textContent = '隐藏' }
        else { inp.type = 'password'; btn.textContent = '显示' }
      })

      // View style radio cards — clicking the label activates the radio
      rootEl.querySelectorAll('.view-opt').forEach(opt => {
        opt.addEventListener('click', () => {
          rootEl.querySelectorAll('.view-opt').forEach(o => o.classList.remove('active'))
          opt.classList.add('active')
          const input = opt.querySelector('input')
          if (input) input.checked = true
        })
      })

      document.getElementById('mmx-save').addEventListener('click', () => {
        save(false).then(saved => onSaved && onSaved(saved))
      })
      document.getElementById('mmx-test').addEventListener('click', () => {
        save(true).then(saved => onSaved && onSaved(saved))
      })
    })
  }

  return {
    buildFormHTML,
    mount,
    // exposed for tests / debugging:
    save,
    test
  }
})
