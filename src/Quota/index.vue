<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

// NOTE: Vue 3 的模板编译器会把模板里的 `window`/`document`/`globalThis` 当作 setup 绑定，
// 编译成 `_ctx.window`/`_ctx.document`/`_ctx.globalThis`。但组件上下文里没有这些属性，
// 渲染时会得到 undefined，进一步访问 .quota 之类就抛 "Cannot read properties of undefined"。
// 所以这里把 preload 暴露的 `window.quota` 绑定到本地 setup 变量，让编译器正确处理。
const quotaApi = (window as any).quota

const loading = ref(false)
const error = ref('')
const raw = ref<any>(null)
const parsed = ref<any>(null)
const source = ref<'rest' | 'cli' | ''>('')
const note = ref('')
const fetchedAt = ref<number>(0)
const showRaw = ref(false)
const hasApiKey = ref(false)
const viewStyle = ref<'bar' | 'gauge'>('bar')
let timer: number | undefined

async function refresh () {
  if (!hasApiKey.value) { error.value = '请先在 MiniMax 设置里填写 API Key'; return }
  loading.value = true
  error.value = ''
  try {
    const r = await window.mmx.fetchQuota()
    fetchedAt.value = r.fetchedAt || Date.now()
    source.value = r.source || ''
    note.value = r.note || ''
    if (r.ok) {
      raw.value = r.data ?? r.stdout ?? null
      parsed.value = quotaApi.parseQuota(raw.value)
      if (!parsed.value.ok) error.value = parsed.value.error
    } else {
      error.value = r.error || '请求失败'
      parsed.value = null
      raw.value = null
    }
  } catch (e: any) {
    error.value = e?.message || String(e)
    parsed.value = null
  } finally {
    loading.value = false
  }
}

function setupAutoRefresh () {
  if (timer) { clearInterval(timer); timer = undefined }
  const cfg = window.mmx.getConfig()
  const ms = Math.max(1, cfg.intervalMinutes) * 60_000
  timer = window.setInterval(refresh, ms)
}

const fetchedLabel = computed(() => {
  if (!fetchedAt.value) return '尚未获取'
  const d = new Date(fetchedAt.value)
  return '更新于 ' + d.toLocaleTimeString('zh-CN', { hour12: false })
})

const models = computed(() => parsed.value && parsed.value.shape === 'model_remains'
  ? parsed.value.models : [])

const generalModel = computed(() => models.value.find(m => m.modelName === 'general') || models.value[0])
const otherModels = computed(() => generalModel.value
  ? models.value.filter(m => m !== generalModel.value) : models.value)

const isModelRemains = computed(() => parsed.value && parsed.value.shape === 'model_remains')
const isFlat = computed(() => parsed.value && parsed.value.shape === 'flat')

function statusBadgeClass (status: number) {
  if (status === 1) return 'badge ok'
  if (status === 3) return 'badge idle'
  return 'badge'
}

const isGauge = computed(() => viewStyle.value === 'gauge')

function gaugeHtml (pct: number, label: string, size: number) {
  return quotaApi.gaugeSVG(pct, { size, label, percentLabel: '% 剩余' })
}

function gaugeMiniHtml (pct: number, size: number) {
  return quotaApi.gaugeSVG(pct, { size, strokeWidth: 5 })
}

function formatReset (ms: number) {
  return quotaApi.formatResetTime(ms)
}

onMounted(async () => {
  const cfg = window.mmx.getConfig()
  hasApiKey.value = !!cfg.apiKey
  viewStyle.value = (cfg.viewStyle === 'gauge' ? 'gauge' : 'bar')

  const last = window.mmx.getLastResult()
  if (last && last.ok) {
    fetchedAt.value = last.fetchedAt
    source.value = last.source || ''
    note.value = last.note || ''
    raw.value = last.data ?? last.stdout ?? null
    parsed.value = quotaApi.parseQuota(raw.value)
  }
  await refresh()
  setupAutoRefresh()
})

onBeforeUnmount(() => { if (timer) clearInterval(timer) })
</script>

<template>
  <div class="quota">
    <header class="bar">
      <h1>MiniMax Token 余量</h1>
      <div class="bar-right">
        <span class="meta">{{ source ? '来源: ' + (source === 'rest' ? 'REST API' : 'mmx CLI') : '' }} · {{ fetchedLabel }}</span>
        <button @click="refresh" :disabled="loading">{{ loading ? '刷新中...' : '刷新' }}</button>
      </div>
    </header>

    <div v-if="!hasApiKey" class="empty">
      尚未配置 API Key，请在 <b>设置</b> 里填入后点击刷新。
    </div>

    <div v-else-if="error" class="error">
      <div>{{ error }}</div>
      <button class="link" @click="refresh">重试</button>
    </div>

    <!-- model_remains shape -->
    <template v-else-if="isModelRemains && generalModel">
      <!-- primary model: general -->
      <section class="card primary">
        <div class="card-head">
          <h2>{{ generalModel.modelLabel }}</h2>
          <span :class="statusBadgeClass(generalModel.window.status)">
            5h {{ generalModel.window.statusLabel }} · 周 {{ generalModel.weekly.statusLabel }}
          </span>
        </div>

        <!-- BAR MODE -->
        <div v-if="!isGauge" class="row">
          <div class="col">
            <div class="dim">5 小时窗口</div>
            <div class="big-num">
              <span class="remain">{{ generalModel.window.remainingPercent }}<small>%</small></span>
              <span class="unit">剩余</span>
            </div>
            <div class="track"><div class="fill" :style="{ width: generalModel.window.remainingPercent + '%' }"></div></div>
            <div class="legend">已用 {{ generalModel.window.usedPercent }}% · {{ formatReset(generalModel.window.remainsMs) }}</div>
          </div>
          <div class="col">
            <div class="dim">本周</div>
            <div class="big-num">
              <span class="remain">{{ generalModel.weekly.remainingPercent }}<small>%</small></span>
              <span class="unit">剩余</span>
            </div>
            <div class="track"><div class="fill" :style="{ width: generalModel.weekly.remainingPercent + '%' }"></div></div>
            <div class="legend">
              已用 {{ generalModel.weekly.usedPercent }}% · {{ formatReset(generalModel.weekly.remainsMs) }}
              <span v-if="generalModel.weekly.boostPermille" class="boost">  ·  本周奖励 +{{ generalModel.weekly.boostPermille / 1000 }}%</span>
            </div>
          </div>
        </div>

        <!-- GAUGE MODE -->
        <div v-else class="row gauge-row">
          <div class="col">
            <div class="gauge-wrap" v-html="gaugeHtml(generalModel.window.remainingPercent, '5h 剩余', 220)"></div>
            <div class="legend center">已用 {{ generalModel.window.usedPercent }}% · {{ formatReset(generalModel.window.remainsMs) }}</div>
          </div>
          <div class="col">
            <div class="gauge-wrap" v-html="gaugeHtml(generalModel.weekly.remainingPercent, '周剩余', 220)"></div>
            <div class="legend center">
              已用 {{ generalModel.weekly.usedPercent }}% · {{ formatReset(generalModel.weekly.remainsMs) }}
              <span v-if="generalModel.weekly.boostPermille" class="boost">  ·  +{{ generalModel.weekly.boostPermille / 1000 }}%</span>
            </div>
          </div>
        </div>
      </section>

      <h3 v-if="otherModels.length" class="section-title">其它模型</h3>
      <div v-if="otherModels.length" class="grid">
        <section v-for="m in otherModels" :key="m.modelName" class="card small">
          <div class="card-head">
            <h2>{{ m.modelLabel }}</h2>
            <span :class="statusBadgeClass(m.window.status)">{{ m.window.statusLabel }}</span>
          </div>

          <!-- mini bar -->
          <div v-if="!isGauge" class="mini-row">
            <div class="mini-col">
              <div class="dim">5h</div>
              <div class="track mini"><div class="fill" :style="{ width: m.window.remainingPercent + '%' }"></div></div>
              <div class="mini-val">{{ m.window.remainingPercent }}% 剩余</div>
              <div class="mini-reset">{{ formatReset(m.window.remainsMs) }}</div>
            </div>
            <div class="mini-col">
              <div class="dim">周</div>
              <div class="track mini"><div class="fill" :style="{ width: m.weekly.remainingPercent + '%' }"></div></div>
              <div class="mini-val">{{ m.weekly.remainingPercent }}% 剩余</div>
              <div class="mini-reset">{{ formatReset(m.weekly.remainsMs) }}</div>
            </div>
          </div>

          <!-- mini gauge -->
          <div v-else class="mini-gauge-row">
            <div class="mini-gauge-col">
              <div class="gauge-wrap mini" v-html="gaugeMiniHtml(m.window.remainingPercent, 100)"></div>
              <div class="mini-label">5h</div>
              <div class="mini-reset">{{ formatReset(m.window.remainsMs) }}</div>
            </div>
            <div class="mini-gauge-col">
              <div class="gauge-wrap mini" v-html="gaugeMiniHtml(m.weekly.remainingPercent, 100)"></div>
              <div class="mini-label">周</div>
              <div class="mini-reset">{{ formatReset(m.weekly.remainsMs) }}</div>
            </div>
          </div>
        </section>
      </div>
    </template>

    <!-- Flat shape fallback -->
    <template v-else-if="isFlat">
      <section class="card primary">
        <div class="card-head"><h2>套餐额度</h2></div>
        <div class="big-num">
          <span class="remain">{{ parsed.remaining }}</span>
          <span class="divider">/</span>
          <span class="total">{{ parsed.total }}</span>
        </div>
        <div class="track"><div class="fill" :style="{ width: Math.min(100, parsed.percent || 0) + '%' }"></div></div>
        <div class="legend">已用 {{ parsed.used }} ({{ parsed.percent }}%)</div>
      </section>
    </template>

    <div v-if="note" class="note">{{ note }}</div>

    <details class="raw-block" v-if="raw">
      <summary @click="showRaw = !showRaw">查看原始响应</summary>
      <pre v-if="showRaw">{{ JSON.stringify(raw, null, 2) }}</pre>
    </details>
  </div>
</template>

<style scoped>
.quota { padding: 16px 20px 24px; max-width: 760px; margin: 0 auto; }
.bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; gap: 12px; }
.bar h1 { font-size: 18px; font-weight: 600; margin: 0; }
.bar-right { display: flex; align-items: center; gap: 12px; }
.meta { font-size: 12px; opacity: 0.7; }
.empty { padding: 32px 20px; text-align: center; opacity: 0.7; }
.error { padding: 16px; background: rgba(255, 80, 80, 0.12); border-radius: 6px; }
.error button.link { background: none; color: inherit; text-decoration: underline; padding: 4px 0; }
.card { padding: 16px; border-radius: 10px; background: rgba(127,127,127,0.08); margin-bottom: 12px; }
.card.primary { padding: 18px; }
.card.small { padding: 12px; }
.card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; gap: 8px; }
.card-head h2 { margin: 0; font-size: 14px; font-weight: 600; }
.section-title { font-size: 13px; opacity: 0.7; margin: 16px 0 8px; font-weight: 500; }
.badge { font-size: 11px; padding: 3px 8px; border-radius: 999px; background: rgba(127,127,127,0.2); white-space: nowrap; }
.badge.ok { background: rgba(60, 200, 120, 0.25); }
.badge.idle { background: rgba(127,127,127,0.15); opacity: 0.7; }

.row { display: grid; grid-template-columns: 1fr; gap: 16px; }
@media (min-width: 560px) { .row { grid-template-columns: 1fr 1fr; } }
.col { min-width: 0; }
.dim { font-size: 12px; opacity: 0.6; margin-bottom: 4px; }
.big-num { display: flex; align-items: baseline; gap: 8px; margin-bottom: 10px; }
.remain { font-size: 32px; font-weight: 600; line-height: 1; }
.remain small { font-size: 18px; opacity: 0.6; margin-left: 1px; }
.unit { opacity: 0.6; font-size: 13px; }
.divider, .total { opacity: 0.5; font-size: 18px; }
.track { height: 6px; background: rgba(127,127,127,0.18); border-radius: 3px; overflow: hidden; margin-bottom: 8px; }
.track.mini { height: 4px; margin-bottom: 4px; }
.fill { height: 100%; background: rgb(88, 164, 246); transition: width .4s; }
.legend { font-size: 12px; opacity: 0.8; }
.legend.center { text-align: center; }
.legend .boost { color: rgb(255, 175, 80); }

.grid { display: grid; gap: 10px; grid-template-columns: 1fr; }
@media (min-width: 560px) { .grid { grid-template-columns: 1fr 1fr; } }

.mini-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.mini-col .dim { margin-bottom: 2px; }
.mini-val { font-size: 12px; opacity: 0.85; margin-top: 2px; }
.mini-reset { font-size: 11px; opacity: 0.6; }

/* Gauge mode */
.gauge-row { align-items: end; }
.gauge-wrap { width: 100%; max-width: 260px; margin: 0 auto; }
.gauge-wrap :deep(.gauge) { display: block; color: rgb(88, 164, 246); }
.gauge-wrap.mini { max-width: 130px; }
.gauge-wrap.mini :deep(text) { fill: currentColor; }

.mini-gauge-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.mini-gauge-col { text-align: center; }
.mini-label { font-size: 11px; opacity: 0.65; margin-top: -4px; }

.note { margin-top: 12px; padding: 8px 12px; font-size: 12px; opacity: 0.75; background: rgba(127,127,127,0.06); border-radius: 6px; }
.raw-block { margin-top: 16px; font-size: 12px; }
.raw-block summary { cursor: pointer; opacity: 0.6; }
.raw-block pre { background: rgba(127,127,127,0.08); padding: 12px; border-radius: 6px; overflow: auto; max-height: 320px; }

@media (prefers-color-scheme: dark) {
  .card { background: rgba(255,255,255,0.04); }
  .error { background: rgba(255, 80, 80, 0.2); }
  .fill { background: rgb(120, 180, 255); }
  .badge.ok { background: rgba(60, 200, 120, 0.3); }
  .gauge-wrap :deep(.gauge) { color: rgb(120, 180, 255); }
}
</style>