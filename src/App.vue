<script lang="ts" setup>
import { onMounted, ref } from 'vue'
import QuotaView from './Quota/index.vue'
import SettingsView from './Settings/index.vue'

const route = ref('quota')

onMounted(() => {
  // 默认进入面板；uTools 唤起时按 code 切换。
  window.utools.onPluginEnter((action) => {
    if (action && action.code === 'settings') route.value = 'settings'
    else route.value = 'quota'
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