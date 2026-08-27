/**
 * shared/quota-client.js
 *
 * Single source of truth for fetching and parsing MiniMax token-plan data.
 *
 * Loads in three contexts:
 *   1. uTools preload (Node.js, CommonJS) — `require('./quota-client.js')`
 *   2. Browser extension popup / options (window context) — `<script src="quota-client.js">`
 *   3. Browser extension service worker — `importScripts('quota-client.js')`
 *
 * Exposes: REGIONS, fetchQuota, parseQuota, formatResetTime, formatNumber, modelLabel.
 */

(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) {
    module.exports = api
  }
  if (typeof root !== 'undefined') {
    root.quota = api
  }
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis, function () {
  const REGIONS = [
    { id: 'cn', label: 'China (minimaxi.com)', baseUrl: 'https://www.minimaxi.com' },
    { id: 'global', label: 'Global (minimax.io)', baseUrl: 'https://api.minimax.io' }
  ]

  function getRegionBase (regionId) {
    const r = REGIONS.find(x => x.id === regionId)
    return r ? r.baseUrl : REGIONS[0].baseUrl
  }

  async function fetchQuota (apiKey, regionId, opts) {
    if (!apiKey) return { ok: false, error: 'API Key 为空' }
    const baseUrl = getRegionBase(regionId)
    const timeoutMs = (opts && opts.timeoutMs) || 30000

    const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null

    try {
      const resp = await fetch(baseUrl + '/v1/token_plan/remains', {
        method: 'GET',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'application/json'
        },
        signal: controller ? controller.signal : undefined
      })
      if (timer) clearTimeout(timer)

      const status = resp.status
      let body
      try { body = await resp.json() } catch (e) { body = null }
      if (!resp.ok) {
        const msg = (body && (body.message || body.error || body.msg)) || ('HTTP ' + status)
        return { ok: false, error: msg, status, data: body }
      }
      // MiniMax：HTTP 200 但 base_resp.status_code !== 0 表示业务错误。
      if (body && body.base_resp && typeof body.base_resp.status_code === 'number' && body.base_resp.status_code !== 0) {
        const msg = body.base_resp.status_msg || ('业务错误 code=' + body.base_resp.status_code)
        return { ok: false, error: msg, status, data: body }
      }
      return { ok: true, data: body, status, source: 'rest' }
    } catch (err) {
      if (timer) clearTimeout(timer)
      const msg = err && err.name === 'AbortError'
        ? '请求超时 (' + timeoutMs + 'ms)'
        : (err && err.message) || String(err)
      return { ok: false, error: msg }
    }
  }

  // Known model_name → friendly Chinese label.
  const MODEL_LABELS = {
    general: '通用（文本/对话）',
    video:   '视频生成',
    image:   '图像生成',
    speech:  '语音合成',
    music:   '音乐生成',
    embeding:'向量/Embedding',
    embedding:'向量/Embedding'
  }
  function modelLabel (name) {
    if (!name) return '未知模型'
    if (MODEL_LABELS[name]) return MODEL_LABELS[name] + ' · ' + name
    return name
  }

  // Status code → human description.
  // 0 unknown, 1 active, 2 idle/expired?, 3 not in window.
  function statusLabel (s) {
    switch (s) {
      case 1: return '生效中'
      case 2: return '空闲'
      case 3: return '未在窗口'
      default: return '状态 ' + s
    }
  }

  /**
   * Real MiniMax response shape (verified 2026-08):
   * {
   *   model_remains: [
   *     {
   *       model_name: 'general' | 'video' | ...,
   *       start_time, remains_time, end_time,                // 5h window (ms epoch / ms remaining)
   *       current_interval_total_count, current_interval_usage_count,
   *       current_interval_remaining_percent, current_interval_status,
   *       weekly_start_time, weekly_remains_time, weekly_end_time,
   *       current_weekly_total_count, current_weekly_usage_count,
   *       current_weekly_remaining_percent, current_weekly_status,
   *       weekly_boost_permille
   *     }
   *   ],
   *   base_resp: { status_code, status_msg }
   * }
   *
   * Older / alternative shape used by some endpoints:
   * { total_remains, used_remains, window_remains, weekly_remains, reset_time, ... }
   *
   * Returns: { ok, shape: 'model_remains'|'flat', models?, total?, used?, remaining?, percent?, ... }
   */
  function parseQuota (raw) {
    if (raw == null || typeof raw !== 'object') {
      return { ok: false, error: '响应不是 JSON 对象' }
    }
    const d = (raw.data && typeof raw.data === 'object') ? raw.data : raw

    // ---- model_remains shape ----
    if (Array.isArray(d.model_remains)) {
      const models = d.model_remains.map(m => {
        const winPct = numOr0(m.current_interval_remaining_percent)
        const wkPct  = numOr0(m.current_weekly_remaining_percent)
        return {
          modelName: m.model_name || '',
          modelLabel: modelLabel(m.model_name),
          window: {
            remainingPercent: winPct,
            usedPercent: Math.max(0, 100 - winPct),
            status: m.current_interval_status,
            statusLabel: statusLabel(m.current_interval_status),
            startTime: numOr0(m.start_time),
            endTime: numOr0(m.end_time),
            remainsMs: numOr0(m.remains_time),
            totalCount: m.current_interval_total_count,
            usageCount: m.current_interval_usage_count
          },
          weekly: {
            remainingPercent: wkPct,
            usedPercent: Math.max(0, 100 - wkPct),
            status: m.current_weekly_status,
            statusLabel: statusLabel(m.current_weekly_status),
            startTime: numOr0(m.weekly_start_time),
            endTime: numOr0(m.weekly_end_time),
            remainsMs: numOr0(m.weekly_remains_time),
            totalCount: m.current_weekly_total_count,
            usageCount: m.current_weekly_usage_count,
            boostPermille: m.weekly_boost_permille
          }
        }
      })
      return { ok: true, shape: 'model_remains', models, raw: d }
    }

    // ---- Flat shape (legacy / generic) ----
    const total = pickNumber(d, [
      'total_remains', 'total', 'total_quota', 'totalTokens', 'total_tokens',
      'plan_total', 'plan_total_tokens'
    ])
    const used = pickNumber(d, [
      'used_remains', 'used', 'usedTokens', 'used_tokens',
      'plan_used', 'plan_used_tokens'
    ])
    const remaining = pickNumber(d, [
      'remains', 'remain', 'remaining', 'availableTokens', 'available_tokens',
      'plan_remains', 'plan_remaining'
    ])
    const windowRemains = pickNumber(d, [
      'window_remains', 'window_remaining', 'window5h_remains', 'window_5h_remaining',
      'time_window_remains', 'time_window_remaining'
    ])
    const weeklyRemains = pickNumber(d, [
      'weekly_remains', 'week_remains', 'weekly_remaining', 'week_remaining'
    ])
    const windowReset = pickString(d, [
      'window_reset_time', 'time_window_reset', 'window_reset', 'reset_time_window',
      'next_reset_time', 'reset_time'
    ])
    const weeklyReset = pickString(d, [
      'weekly_reset_time', 'week_reset_time', 'weekly_reset', 'reset_time_weekly'
    ])

    let computedTotal = total
    let computedUsed = used
    let computedRemaining = remaining
    if (computedTotal == null && computedRemaining != null && computedUsed != null) computedTotal = computedRemaining + computedUsed
    if (computedUsed == null && computedRemaining != null && computedTotal != null) computedUsed = Math.max(0, computedTotal - computedRemaining)
    if (computedRemaining == null && computedTotal != null && computedUsed != null) computedRemaining = Math.max(0, computedTotal - computedUsed)

    const safeTotal = (computedTotal != null && computedTotal > 0) ? computedTotal : 0
    const percent = safeTotal > 0
      ? Math.round(((computedUsed || 0) / safeTotal) * 1000) / 10
      : 0

    return {
      ok: true, shape: 'flat',
      total: computedTotal, used: computedUsed, remaining: computedRemaining, percent,
      windowRemains, weeklyRemains, windowReset, weeklyReset, raw: d
    }
  }

  function numOr0 (v) { return (typeof v === 'number' && Number.isFinite(v)) ? v : 0 }

  function pickNumber (d, candidates) {
    for (const k of candidates) if (d && typeof d[k] === 'number' && Number.isFinite(d[k])) return d[k]
    return null
  }
  function pickString (d, candidates) {
    for (const k of candidates) if (d && typeof d[k] === 'string' && d[k]) return d[k]
    return null
  }

  /**
   * Convert ms-remaining, epoch-ms, or ISO timestamp into a human-readable
   * relative ("重置于 3h 12m" / "已重置 1d 2h") or absolute local date.
   */
  function formatResetTime (input, now) {
    if (input == null) return ''
    let ts
    let isRelative = false
    if (typeof input === 'number') {
      // Heuristic: values < 1e12 are likely "ms remaining"; >= 1e12 are epoch ms.
      if (input > 0 && input < 1e12) { isRelative = true; ts = Date.now() + input }
      else ts = input
    } else if (typeof input === 'string') {
      const n = Number(input)
      if (Number.isFinite(n) && n > 0) {
        if (n < 1e12) { isRelative = true; ts = Date.now() + n }
        else ts = n
      } else {
        const d = new Date(input)
        if (!isNaN(d.getTime())) ts = d.getTime()
        else return input
      }
    } else return ''

    const nowMs = (now && typeof now.getTime === 'function') ? now.getTime() : Date.now()
    const diffMs = ts - nowMs
    const absMs = Math.abs(diffMs)
    const future = diffMs >= 0
    const minute = 60 * 1000
    const hour = 60 * minute
    const day = 24 * hour
    const week = 7 * day

    let label
    if (absMs < minute) label = '< 1 分钟'
    else if (absMs < hour) label = Math.round(absMs / minute) + ' 分钟'
    else if (absMs < day) {
      const h = Math.floor(absMs / hour)
      const m = Math.round((absMs % hour) / minute)
      label = h + ' 小时' + (m > 0 ? ' ' + m + ' 分钟' : '')
    } else if (absMs < week) {
      const d = Math.floor(absMs / day)
      const h = Math.round((absMs % day) / hour)
      label = d + ' 天' + (h > 0 ? ' ' + h + ' 小时' : '')
    } else {
      const d = new Date(ts)
      label = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
              ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
    }
    return future ? ('重置于 ' + label) : ('已重置 ' + label)
  }

  function pad (n) { return n < 10 ? '0' + n : '' + n }

  function formatNumber (n) {
    if (n == null || !Number.isFinite(n)) return '—'
    return Math.round(n).toLocaleString('en-US')
  }

  /**
   * Return an SVG markup string rendering a semicircle gauge for `percent` (0-100).
   * Used by both Vue (inserted via v-html) and the extension popup (innerHTML).
   *
   * opts: { size, strokeWidth, color, trackColor, label, percentLabel }
   */
  /**
   * Map a remaining-percent value to one of three states. Used by both sides to
   * pick a meter color (CSS class on the container) and a textual badge.
   *   < 20%  → critical
   *   < 50%  → warning
   *   >=50%  → good
   *
   * Returns { id, label, className } so callers don't have to hard-code strings.
   */
  function quotaState (remainingPercent) {
    const p = Number(remainingPercent) || 0
    if (p < 20) return { id: 'critical', label: '告急', className: 'is-critical' }
    if (p < 50) return { id: 'warning',  label: '偏低', className: 'is-warning' }
    return { id: 'good', label: '充足', className: 'is-good' }
  }

  function gaugeSVG (percent, opts) {
    opts = opts || {}
    const size = opts.size || 200
    const strokeWidth = opts.strokeWidth || Math.max(8, Math.round(size * 0.06))
    const color = opts.color || 'var(--meter-fill, currentColor)'
    const trackColor = opts.trackColor || 'var(--meter-track, var(--meter-track-fallback, rgba(127, 127, 127, 0.22)))'
    const label = opts.label || ''
    const percentLabel = opts.percentLabel == null ? '%' : opts.percentLabel

    const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)))
    const cx = size / 2
    const cy = size * 0.6
    // Radius limited by both width (must fit horizontally) and height (arc must not exceed viewBox).
    const padding = Math.max(4, strokeWidth / 2 + 2)
    const rByW = cx - padding
    const rByH = cy - padding
    const r = Math.max(8, Math.min(rByW, rByH))
    const startX = cx - r
    const endX = cx + r
    const arcLength = Math.PI * r
    const filled = (pct / 100) * arcLength

    const path = `M ${startX.toFixed(2)} ${cy.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${endX.toFixed(2)} ${cy.toFixed(2)}`

    const numSize = Math.round(size * 0.22)
    const unitSize = Math.round(size * 0.1)
    const labelSize = Math.round(size * 0.09)
    const textY = cy - 6
    const labelY = cy + Math.round(size * 0.13)
    const viewBoxH = label ? (labelY + Math.round(size * 0.04)) : (cy + Math.round(size * 0.04))

    return [
      `<svg viewBox="0 0 ${size} ${viewBoxH.toFixed(2)}" xmlns="http://www.w3.org/2000/svg" class="gauge" preserveAspectRatio="xMidYMid meet" width="100%" height="100%">`,
      `<path d="${path}" stroke="${trackColor}" stroke-width="${strokeWidth}" fill="none" stroke-linecap="round"/>`,
      `<path d="${path}" stroke="${color}" stroke-width="${strokeWidth}" fill="none" stroke-linecap="round" `,
      `stroke-dasharray="${filled.toFixed(1)} ${arcLength.toFixed(1)}"/>`,
      `<text x="${cx}" y="${textY}" text-anchor="middle" font-size="${numSize}" font-weight="600" fill="var(--text-primary, currentColor)">`,
      `${pct}<tspan font-size="${unitSize}" dx="1" opacity="0.6">${percentLabel}</tspan>`,
      `</text>`,
      label ? `<text x="${cx}" y="${labelY}" text-anchor="middle" font-size="${labelSize}" fill="var(--text-secondary, currentColor)" opacity="0.85">${label}</text>` : '',
      `</svg>`
    ].join('')
  }

  return {
    REGIONS,
    fetchQuota,
    parseQuota,
    formatResetTime,
    formatNumber,
    modelLabel,
    statusLabel,
    gaugeSVG,
    quotaState
  }
})