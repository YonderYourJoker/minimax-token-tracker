<script lang="ts" setup>
import { onMounted, provide, ref } from 'vue'
import QuotaView from './Quota/index.vue'
import SettingsView from './Settings/index.vue'

const route = ref<'quota' | 'settings'>('quota')
const setRoute = (r: 'quota' | 'settings') => { route.value = r }

// 提供给子组件：Quota 点「设置」/Settings 点「返回」时调用 mmxSetRoute。
// 不引入 vue-router（见 docs/utools-plugin-dev.md §6 —— 小项目过度工程化）。
provide('mmxRoute', route)
provide('mmxSetRoute', setRoute)

onMounted(() => {
  // 单入口：每次唤起都回到 quota 主面板，并通知 Quota 拉一次新数据。
  window.utools.onPluginEnter(() => {
    route.value = 'quota'
    window.dispatchEvent(new CustomEvent('mmx:refresh'))
  })
  window.utools.onPluginOut(() => {
    route.value = 'quota'
  })
})
</script>

<template>
  <QuotaView v-if="route === 'quota'" />
  <SettingsView v-else-if="route === 'settings'" />
  <div v-else class="loading">加载中...</div>
</template>

<style>
.loading {
  padding: 24px;
  text-align: center;
  opacity: 0.6;
}
</style>
