<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'

// NOTE: Vue 3 的模板编译器会把模板里的 `window`/`document`/`globalThis` 当作 setup 绑定，
// 编译成 `_ctx.window`/`_ctx.document`/`_ctx.globalThis`。但组件上下文里没有这些属性，
// 渲染时会得到 undefined，进一步访问 .quota 之类就抛 "Cannot read properties of undefined"。
// 所以这里把 preload 暴露的 `window.quota` 绑定到本地 setup 变量，让编译器正确处理。
const quotaApi = (window as any).quota

// App.vue provide 的路由切换。Quota 点「设置」用 mmxSetRoute('settings')。
const setRoute = inject<(r: 'quota' | 'settings') => void>('mmxSetRoute')
function goSettings () { setRoute && setRoute('settings') }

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

// ---- 自适应窗口尺寸 ----
// uTools 的 utools 对象没有 getWindowSize()（已查证），直接用 window.innerWidth/Height。
const winW = ref(0)
const winH = ref(0)
function readSize () {
  winW.value = window.innerWidth || 0
  winH.value = window.innerHeight || 0
}
const compact = computed(() => winH.value > 0 && winH.value < 600)
// 仪表盘 SVG 尺寸：默认窗口 ~750px 时，约 40vw，clamp 110–200px。
const gaugeSize = computed(() => {
  if (!winW.value) return 180
  return Math.max(110, Math.min(200, Math.round(winW.value * 0.40)))
})
const bigNumFs = computed(() => compact.value ? 24 : 32)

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

// 统一 strokeWidth：与 share/quota-client 的默认分支一致，避免主/次画风不一致。
function gaugeMiniHtml (pct: number, size: number) {
  return quotaApi.gaugeSVG(pct, { size, strokeWidth: Math.max(8, Math.round(size * 0.06)) })
}

// window.quota.quotaState in setup — see docs/vue3-template-gotcha.md.
function stateFor (pct: number) {
  return quotaApi.quotaState(pct)
}

function formatReset (ms: number) {
  return quotaApi.formatResetTime(ms)
}

// 「其它模型」奇数时让末卡片占满整行，避免单卡片矮一截。
function gridItemStyle (idx: number, total: number) {
  return (total % 2 === 1 && idx === total - 1)
    ? { gridColumn: 'span 2 / span 2' }
    : {}
}

onMounted(async () => {
  readSize()
  window.addEventListener('resize', readSize)
  window.addEventListener('mmx:refresh', refresh)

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

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  window.removeEventListener('resize', readSize)
  window.removeEventListener('mmx:refresh', refresh)
})
</script>

<template>
  <div class="quota">
    <header class="bar" :class="{ compact }">
      <h1>MiniMax Token 余量</h1>
      <div class="bar-right">
        <span class="meta">{{ source ? '来源: ' + (source === 'rest' ? 'REST API' : 'mmx CLI') : '' }} · {{ fetchedLabel }}</span>
        <button class="ghost" @click="goSettings">设置</button>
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
            <div class="dim">5 小时窗口 · {{ stateFor(generalModel.window.remainingPercent).label }}</div>
            <div class="big-num">
              <span class="remain" :style="{ fontSize: bigNumFs + 'px' }">{{ generalModel.window.remainingPercent }}<small>%</small></span>
              <span class="unit">剩余</span>
            </div>
            <div class="track" :class="stateFor(generalModel.window.remainingPercent).className"><div class="fill" :style="{ width: generalModel.window.remainingPercent + '%' }"></div></div>
            <div class="legend">已用 {{ generalModel.window.usedPercent }}% · {{ formatReset(generalModel.window.remainsMs) }}</div>
          </div>
          <div class="col">
            <div class="dim">本周 · {{ stateFor(generalModel.weekly.remainingPercent).label }}</div>
            <div class="big-num">
              <span class="remain" :style="{ fontSize: bigNumFs + 'px' }">{{ generalModel.weekly.remainingPercent }}<small>%</small></span>
              <span class="unit">剩余</span>
            </div>
            <div class="track" :class="stateFor(generalModel.weekly.remainingPercent).className"><div class="fill" :style="{ width: generalModel.weekly.remainingPercent + '%' }"></div></div>
            <div class="legend">
              已用 {{ generalModel.weekly.usedPercent }}% · {{ formatReset(generalModel.weekly.remainsMs) }}
              <span v-if="generalModel.weekly.boostPermille" class="boost">  ·  本周奖励 +{{ generalModel.weekly.boostPermille / 1000 }}%</span>
            </div>
          </div>
        </div>

        <!-- GAUGE MODE -->
        <div v-else class="row gauge-row">
          <div class="col">
            <div class="gauge-wrap" :class="stateFor(generalModel.window.remainingPercent).className" v-html="gaugeHtml(generalModel.window.remainingPercent, '5h 剩余', gaugeSize)"></div>
            <div class="legend center">已用 {{ generalModel.window.usedPercent }}% · {{ formatReset(generalModel.window.remainsMs) }} · {{ stateFor(generalModel.window.remainingPercent).label }}</div>
          </div>
          <div class="col">
            <div class="gauge-wrap" :class="stateFor(generalModel.weekly.remainingPercent).className" v-html="gaugeHtml(generalModel.weekly.remainingPercent, '周剩余', gaugeSize)"></div>
            <div class="legend center">
              已用 {{ generalModel.weekly.usedPercent }}% · {{ formatReset(generalModel.weekly.remainsMs) }}
              <span v-if="generalModel.weekly.boostPermille" class="boost">  ·  +{{ generalModel.weekly.boostPermille / 1000 }}%</span>
              · {{ stateFor(generalModel.weekly.remainingPercent).label }}
            </div>
          </div>
        </div>
      </section>

      <h3 v-if="otherModels.length" class="section-title">其它模型</h3>
      <div
        v-if="otherModels.length"
        class="grid"
        :style="{ '--cols': Math.min(otherModels.length, 2) }"
      >
        <section
          v-for="(m, idx) in otherModels"
          :key="m.modelName"
          class="card small"
          :style="gridItemStyle(idx, otherModels.length)"
        >
          <div class="card-head">
            <h2>{{ m.modelLabel }}</h2>
            <span :class="statusBadgeClass(m.window.status)">{{ m.window.statusLabel }}</span>
          </div>

          <!-- mini bar -->
          <div v-if="!isGauge" class="mini-row">
            <div class="mini-col">
              <div class="dim">5h · {{ stateFor(m.window.remainingPercent).label }}</div>
              <div class="track" :class="stateFor(m.window.remainingPercent).className"><div class="fill" :style="{ width: m.window.remainingPercent + '%' }"></div></div>
              <div class="mini-val">{{ m.window.remainingPercent }}% 剩余</div>
              <div class="mini-reset">{{ formatReset(m.window.remainsMs) }}</div>
            </div>
            <div class="mini-col">
              <div class="dim">周 · {{ stateFor(m.weekly.remainingPercent).label }}</div>
              <div class="track" :class="stateFor(m.weekly.remainingPercent).className"><div class="fill" :style="{ width: m.weekly.remainingPercent + '%' }"></div></div>
              <div class="mini-val">{{ m.weekly.remainingPercent }}% 剩余</div>
              <div class="mini-reset">{{ formatReset(m.weekly.remainsMs) }}</div>
            </div>
          </div>

          <!-- mini gauge -->
          <div v-else class="mini-gauge-row">
            <div class="mini-gauge-col">
              <div class="gauge-wrap mini" :class="stateFor(m.window.remainingPercent).className" v-html="gaugeMiniHtml(m.window.remainingPercent, gaugeSize)"></div>
              <div class="mini-label">5h · {{ stateFor(m.window.remainingPercent).label }}</div>
              <div class="mini-reset">{{ formatReset(m.window.remainsMs) }}</div>
            </div>
            <div class="mini-gauge-col">
              <div class="gauge-wrap mini" :class="stateFor(m.weekly.remainingPercent).className" v-html="gaugeMiniHtml(m.weekly.remainingPercent, gaugeSize)"></div>
              <div class="mini-label">周 · {{ stateFor(m.weekly.remainingPercent).label }}</div>
              <div class="mini-reset">{{ formatReset(m.weekly.remainsMs) }}</div>
            </div>
          </div>
        </section>
      </div>
    </template>

    <!-- Flat shape fallback -->
    <template v-else-if="isFlat">
      <section class="card primary">
        <div class="card-head"><h2>套餐额度</h2><span class="state-label">{{ stateFor(parsed.percent || 0).label }}</span></div>
        <div class="big-num">
          <span class="remain" :style="{ fontSize: bigNumFs + 'px' }">{{ parsed.remaining }}</span>
          <span class="divider">/</span>
          <span class="total">{{ parsed.total }}</span>
        </div>
        <div class="track" :class="stateFor(parsed.percent || 0).className"><div class="fill" :style="{ width: Math.min(100, parsed.percent || 0) + '%' }"></div></div>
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
.quota {
  padding: clamp(8px, 2vh, 16px) clamp(12px, 2vw, 20px) clamp(12px, 3vh, 24px);
  max-width: 760px;
  margin: 0 auto;
}
.bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: clamp(8px, 1.5vh, 18px); gap: 12px; }
.bar h1 { font-size: clamp(15px, 1.6vw, 18px); font-weight: 600; margin: 0; color: var(--text-primary); }
.bar.compact h1 { font-size: 15px; }
.bar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.meta { font-size: 12px; color: var(--text-secondary); }
.empty { padding: clamp(16px, 4vh, 32px) 20px; text-align: center; color: var(--text-secondary); }
.error {
  padding: clamp(10px, 1.6vh, 16px);
  background: color-mix(in srgb, var(--meter-critical) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--meter-critical) 25%, transparent);
  border-radius: var(--radius-md);
}
.error button.link { background: none; color: var(--text-primary); text-decoration: underline; padding: 4px 0; }
.card {
  padding: clamp(10px, 1.5vh, 16px);
  border-radius: var(--radius-xl);
  background: var(--surface-card);
  border: 1px solid var(--border-hairline);
  box-shadow: var(--shadow-card);
  margin-bottom: clamp(8px, 1.5vh, 12px);
}
.card.primary { padding: clamp(12px, 1.6vh, 18px); }
.card.small { padding: clamp(8px, 1.2vh, 12px); }
.card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: clamp(8px, 1.2vh, 12px); gap: 8px; }
.card-head h2 { margin: 0; font-size: clamp(13px, 1.2vw, 14px); font-weight: 600; color: var(--text-primary); }
.state-label {
  font-size: var(--fs-xs);
  font-weight: 500;
  padding: 2px var(--sp-2);
  border-radius: 999px;
  background: color-mix(in srgb, var(--text-muted) 14%, transparent);
  color: var(--text-secondary);
}
.section-title { font-size: 13px; color: var(--text-secondary); margin: clamp(10px, 1.6vh, 16px) 0 clamp(6px, 1vh, 8px); font-weight: 500; }

.badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text-muted) 14%, transparent);
  color: var(--text-secondary);
  white-space: nowrap;
}
.badge::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.7;
}
.badge.ok { color: var(--meter-good); background: color-mix(in srgb, var(--meter-good) 14%, transparent); }
.badge.idle { opacity: 0.7; }

.row { display: grid; grid-template-columns: 1fr; gap: clamp(8px, 1.5vh, 16px); }
@media (min-width: 560px) { .row { grid-template-columns: 1fr 1fr; } }
.col { min-width: 0; }
.dim { font-size: 12px; color: var(--text-secondary); margin-bottom: 4px; }
.big-num { display: flex; align-items: baseline; gap: 8px; margin-bottom: clamp(6px, 1vh, 10px); color: var(--text-primary); }
/* .remain 的 font-size 走 :style 动态控制；这里只保留基础样式 */
.remain { font-weight: 600; line-height: 1; color: var(--text-primary); }
.remain small { font-size: 0.6em; opacity: 0.6; margin-left: 1px; }
.unit { color: var(--text-secondary); font-size: 13px; }
.divider, .total { color: var(--text-muted); font-size: 18px; }

/* 所有 .track 高度统一为 6px，去掉主/次高度差异 */
.track {
  height: 6px;
  background: var(--meter-track-fallback, rgba(127, 127, 127, 0.22));
  border-radius: var(--radius-sm);
  overflow: hidden;
  margin-bottom: 6px;
}
.fill {
  height: 100%;
  background: var(--meter-fill, var(--brand));
  border-radius: 0 3px 3px 0;
  transition: width .45s cubic-bezier(.4, 0, .2, 1), background-color .3s;
}
.legend { font-size: 11px; color: var(--text-secondary); }
.legend.center { text-align: center; }
.legend .boost { color: #ffaf50; }

.is-critical .legend,
.is-critical .legend.center { color: var(--meter-critical); }
.is-warning  .legend,
.is-warning  .legend.center { color: var(--meter-warning); }
.is-good     .legend,
.is-good     .legend.center { color: var(--meter-good); }

/* 所有 gauge-wrap 同样 max-width；不再区分主/次尺寸 */
.gauge-wrap { width: 100%; max-width: 200px; margin: 0 auto; color: var(--meter-fill, var(--brand)); }
.gauge-wrap :deep(.gauge) { display: block; }
.gauge-wrap :deep(text) { fill: var(--text-primary); }

/* 其它模型 grid：宽度由 --cols 控制 */
.grid { display: grid; gap: 10px; grid-template-columns: repeat(var(--cols, 2), 1fr); }
@media (max-width: 559px) {
  .grid { grid-template-columns: 1fr; }
}

.mini-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.mini-col .dim { margin-bottom: 2px; }
.mini-val { font-size: 12px; color: var(--text-secondary); margin-top: 2px; font-variant-numeric: tabular-nums; }
.mini-reset { font-size: 11px; color: var(--text-muted); }

/* Gauge mode */
.gauge-row { align-items: end; }

.mini-gauge-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.mini-gauge-col { text-align: center; }
.mini-label { font-size: 11px; color: var(--text-secondary); margin-top: -4px; font-variant-numeric: tabular-nums; }

.note { margin-top: 8px; padding: 6px 10px; font-size: 12px; color: var(--text-secondary); background: color-mix(in srgb, var(--text-muted) 8%, transparent); border-radius: var(--radius-md); }
.raw-block { margin-top: clamp(10px, 1.6vh, 16px); font-size: 12px; }
.raw-block summary { cursor: pointer; color: var(--text-secondary); }
.raw-block pre { background: color-mix(in srgb, var(--text-muted) 8%, transparent); padding: 10px; border-radius: var(--radius-md); overflow: auto; max-height: 200px; font-size: 11px; color: var(--text-primary); }

button.ghost {
  background: color-mix(in srgb, var(--text-muted) 18%, transparent);
  color: var(--text-primary);
  padding: 4px 12px;
  font-size: 13px;
  border-radius: var(--radius-md);
  border: none;
  line-height: 1.6;
  cursor: pointer;
}
button.ghost:hover { background: color-mix(in srgb, var(--text-muted) 28%, transparent); }

button {
  /* uTools header buttons */
  border: none;
  background: var(--brand);
  color: var(--brand-on);
  padding: 4px 14px;
  border-radius: var(--radius-md);
  font-size: 13px;
  line-height: 1.8;
  cursor: pointer;
}
button:hover:not(:disabled) { opacity: 0.9; }
button:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
