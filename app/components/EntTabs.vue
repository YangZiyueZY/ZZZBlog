<script setup lang="ts">
import { entertainmentTabs, type EntertainmentTabKey } from '../constants/nav'

defineProps<{ active: EntertainmentTabKey }>()
const emit = defineEmits<{ (event: 'update:active', value: EntertainmentTabKey): void }>()
</script>

<template>
  <div class="ent-tabs" role="tablist" aria-label="娱乐栏目">
    <button
      v-for="tab in entertainmentTabs"
      :id="`ent-tab-${tab.key}`"
      :key="tab.key"
      type="button"
      role="tab"
      class="ent-tab"
      :class="{ active: active === tab.key }"
      :aria-selected="active === tab.key"
      :aria-controls="`ent-panel-${tab.key}`"
      :tabindex="active === tab.key ? 0 : -1"
      @click="emit('update:active', tab.key)"
    >
      <span>{{ tab.title }}</span>
      <div class="bg" aria-hidden="true"></div>
    </button>
  </div>
</template>
