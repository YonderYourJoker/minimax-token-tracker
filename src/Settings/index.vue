<script lang="ts" setup>
import { inject, onMounted, ref } from 'vue'

// App.vue provide 的路由切换。点「← 返回面板」时调用 mmxSetRoute('quota')。
const setRoute = inject<(r: 'quota' | 'settings') => void>('mmxSetRoute')
function goBack () { setRoute && setRoute('quota') }

const apiKey = ref('')
const showKey = ref(false)
const region = ref('cn')
const intervalMinutes = ref(5)
const viewStyle = ref<'bar' | 'gauge'>('bar')
const saved = ref(false)
const testing = ref(false)
const testResult = ref<{ ok: boolean; msg: string } | null>(null)

const regions = window.quota.REGIONS

function load () {
  const cfg = window.mmx.getConfig()
  apiKey.value = cfg.apiKey
  region.value = cfg.region
  intervalMinutes.value = cfg.intervalMinutes
  viewStyle.value = (cfg.viewStyle === 'gauge' ? 'gauge' : 'bar')
}

function save () {
  window.mmx.setConfig({
    apiKey: apiKey.value.trim(),
    region: region.value,
    intervalMinutes: Math.max(1, Math.min(120, Number(intervalMinutes.value) || 5)),
    viewStyle: viewStyle.value
  })
  saved.value = true
  setTimeout(() => { saved.value = false }, 1800)
}

async function test () {
  // 先保存，再立刻拉一次
  save()
  testing.value = true
  testResult.value = null
  try {
    const r = await window.mmx.fetchQuota()
    if (r.ok) {
      const parsed = window.quota.parseQuota(r.data ?? r.stdout)
      if (parsed.ok) {
        if (parsed.shape === 'model_remains' && parsed.models && parsed.models.length) {
          const general = parsed.models.find(m => m.modelName === 'general') || parsed.models[0]
          testResult.value = {
            ok: true,
            msg: '连接成功 · 共 ' + parsed.models.length + ' 个模型 · 通用 5h ' +
                 general.window.remainingPercent + '% / 周 ' + general.weekly.remainingPercent + '%'
          }
        } else {
          testResult.value = {
            ok: true,
            msg: '连接成功 · 已用 ' + (parsed.used ?? '—') + ' / ' + (parsed.total ?? '—') +
                 ' (' + (parsed.percent ?? '—') + '%)'
          }
        }
      } else {
        testResult.value = { ok: false, msg: '解析失败: ' + parsed.error }
      }
    } else {
      testResult.value = { ok: false, msg: r.error || '请求失败' }
    }
  } catch (e: any) {
    testResult.value = { ok: false, msg: e?.message || String(e) }
  } finally {
    testing.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="settings">
    <header class="settings-bar">
      <h1>MiniMax 设置</h1>
      <button class="ghost" @click="goBack">← 返回面板</button>
    </header>

    <label class="field">
      <span class="label">API Key</span>
      <div class="key-row">
        <input
          :type="showKey ? 'text' : 'password'"
          v-model="apiKey"
          placeholder="sk-xxxxxxxxxxxxxxxx"
          autocomplete="off"
          spellcheck="false"
        />
        <button class="toggle" @click="showKey = !showKey">{{ showKey ? '隐藏' : '显示' }}</button>
      </div>
      <span class="hint">以 <code>sk-</code> 开头。<code>mmx auth login --api-key sk-xxx</code> 可注册到 mmx CLI；本插件直接在 REST 接口中使用。</span>
    </label>

    <label class="field">
      <span class="label">接入区域</span>
      <select v-model="region">
        <option v-for="r in regions" :key="r.id" :value="r.id">{{ r.label }}</option>
      </select>
      <span class="hint">默认 China 站点 (www.minimaxi.com)。如需切换到海外账号请选 Global。</span>
    </label>

    <label class="field">
      <span class="label">自动刷新间隔（分钟）</span>
      <input type="number" min="1" max="120" v-model.number="intervalMinutes" />
      <span class="hint">在面板打开期间每 N 分钟拉一次新数据。最小 1 分钟。</span>
    </label>

    <div class="field">
      <span class="label">进度展示</span>
      <div class="view-toggles">
        <label class="view-opt" :class="{ active: viewStyle === 'bar' }">
          <input type="radio" v-model="viewStyle" value="bar" />
          <span class="view-icon view-icon-bar">
            <span class="bar-track"><span class="bar-fill" style="width:60%"></span></span>
          </span>
          <span class="view-name">条形</span>
          <span class="view-desc">水平进度条</span>
        </label>
        <label class="view-opt" :class="{ active: viewStyle === 'gauge' }">
          <input type="radio" v-model="viewStyle" value="gauge" />
          <span class="view-icon view-icon-gauge">
            <svg viewBox="0 0 60 40" width="34" height="24">
              <path d="M 8 36 A 22 22 0 0 1 52 36" stroke="rgba(127,127,127,0.3)" stroke-width="5" fill="none" stroke-linecap="round"/>
              <path d="M 8 36 A 22 22 0 0 1 52 36" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="41.5 69.1"/>
            </svg>
          </span>
          <span class="view-name">仪表盘</span>
          <span class="view-desc">半圆仪表</span>
        </label>
      </div>
      <span class="hint">选择额度面板中 5h 窗口 / 周额度的可视化样式。</span>
    </div>

    <div class="actions">
      <button @click="save">保存</button>
      <button class="secondary" @click="test" :disabled="testing">{{ testing ? '测试中...' : '保存并测试连接' }}</button>
      <span v-if="saved" class="saved">已保存</span>
    </div>

    <div v-if="testResult" :class="['test-result', testResult.ok ? 'ok' : 'err']">
      {{ testResult.msg }}
    </div>

    <hr />

    <details>
      <summary>关于数据源</summary>
      <p>插件优先调用官方 REST 接口 <code>GET /v1/token_plan/remains</code>。当 REST 失败时（代理/CORS/鉴权异常），会回退到本地 <code>mmx quota</code> 命令（需要在终端里 <code>npm i -g mmx-cli</code> 并完成登录）。CLI 输出是文本表格，不会解析。</p>
    </details>
  </div>
</template>

<style scoped>
.settings { padding: clamp(8px, 2vh, 16px) clamp(12px, 2vw, 20px) clamp(12px, 3vh, 24px); max-width: 640px; margin: 0 auto; }
.settings-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: clamp(10px, 1.6vh, 18px); gap: 12px; }
.settings-bar h1 { margin: 0; font-size: 18px; font-weight: 600; color: var(--text-primary); }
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

.field { display: block; margin-bottom: var(--sp-4); }
.label { display: block; font-size: 13px; font-weight: 500; margin-bottom: 6px; color: var(--text-primary); }
.field input[type=text],
.field input[type=password],
.field input[type=number],
.field select {
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-hairline);
  background: var(--surface-card);
  color: var(--text-primary);
  font-size: var(--fs-lg);
  font-family: inherit;
  box-sizing: border-box;
}
.field input:focus,
.field select:focus {
  outline: 2px solid var(--focus-ring);
  outline-offset: -1px;
  border-color: var(--brand);
}
.key-row { display: flex; gap: 6px; }
.key-row input { flex: 1; min-width: 0; }
.toggle {
  padding: 6px 10px;
  font-size: var(--fs-sm);
  border: 1px solid var(--border-hairline);
  background: transparent;
  color: var(--text-primary);
  border-radius: var(--radius-md);
  cursor: pointer;
}
.hint {
  display: block;
  font-size: var(--fs-xs);
  color: var(--text-muted);
  margin-top: 4px;
}
.hint code { background: color-mix(in srgb, var(--text-muted) 16%, transparent); padding: 1px 4px; border-radius: 3px; font-size: 11px; }
.actions { display: flex; align-items: center; gap: var(--sp-2); margin-top: 6px; flex-wrap: wrap; }
.secondary {
  background: color-mix(in srgb, var(--text-muted) 14%, transparent);
  color: var(--text-primary);
}
.saved { font-size: var(--fs-xs); color: var(--text-muted); }
.test-result { margin-top: var(--sp-3); padding: var(--sp-2) var(--sp-3); border-radius: var(--radius-md); font-size: var(--fs-md); }
.test-result.ok { background: color-mix(in srgb, var(--meter-good) 14%, transparent); color: var(--text-primary); }
.test-result.err { background: color-mix(in srgb, var(--meter-critical) 14%, transparent); color: var(--text-primary); }
hr { border: none; border-top: 1px solid var(--border-hairline); margin: var(--sp-5) 0; }

.view-toggles { display: flex; gap: var(--sp-2); margin-top: 4px; }
.view-opt {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: var(--sp-3) var(--sp-2);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-lg);
  cursor: pointer;
  transition: border-color .15s, background .15s;
  background: var(--surface-card);
  color: var(--text-primary);
}
.view-opt:hover { background: var(--brand-soft); }
.view-opt.active {
  border-color: var(--brand);
  background: var(--brand-soft);
}
.view-opt input { position: absolute; opacity: 0; pointer-events: none; }
.view-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  color: var(--brand);
}
.view-icon-bar { width: 60px; padding: 0 4px; }
.view-icon-bar .bar-track { display: block; width: 100%; height: 6px; background: color-mix(in srgb, var(--text-muted) 24%, transparent); border-radius: 3px; overflow: hidden; }
.view-icon-bar .bar-fill { display: block; height: 100%; background: currentColor; border-radius: 3px; }
.view-icon-gauge svg { display: block; }
.view-name { font-size: var(--fs-md); font-weight: 500; }
.view-desc { font-size: var(--fs-xs); color: var(--text-secondary); }

details summary { cursor: pointer; color: var(--text-secondary); font-size: var(--fs-md); user-select: none; }
details p { font-size: var(--fs-md); color: var(--text-secondary); line-height: 1.6; }
details code { background: color-mix(in srgb, var(--text-muted) 16%, transparent); padding: 1px 4px; border-radius: 3px; font-size: 11px; }
</style>