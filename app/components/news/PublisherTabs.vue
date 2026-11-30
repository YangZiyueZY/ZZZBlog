<script setup lang="ts">
import { ref } from 'vue'
import type { PublisherGroup } from '../../lib/gamenews'

/**
 * 厂商切换：与「游戏 / 二游资讯」的黄色胶囊页签刻意不同——
 * 这里是贴底细线 + 厂商色短下划线的文字页签，避免页签套页签的视觉疲劳。
 */
const props = defineProps<{ groups: PublisherGroup[]; modelValue: string }>()
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>()

const tabRefs = ref<HTMLButtonElement[]>([])

const select = (key: string) => emit('update:modelValue', key)

const onKeydown = (event: KeyboardEvent, index: number) => {
  const keys = props.groups.map((group) => group.key)
  let next = -1
  if (event.key === 'ArrowRight') next = (index + 1) % keys.length
  else if (event.key === 'ArrowLeft') next = (index - 1 + keys.length) % keys.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = keys.length - 1
  if (next < 0) return
  event.preventDefault()
  select(keys[next])
  requestAnimationFrame(() => tabRefs.value[next]?.focus())
}
</script>

<template>
  <div class="news-vendors" role="tablist" aria-label="按厂商筛选资讯">
    <button
      v-for="(group, index) in groups"
      :id="`news-vendor-${group.key}`"
      :key="group.key"
      ref="tabRefs"
      type="button"
      role="tab"
      class="news-vendor"
      :class="{ 'is-active': modelValue === group.key }"
      :style="{ '--vendor-color': group.color }"
      :aria-selected="modelValue === group.key"
      :aria-controls="`news-panel-${group.key}`"
      :tabindex="modelValue === group.key ? 0 : -1"
      @click="select(group.key)"
      @keydown="onKeydown($event, index)"
    >
      <span class="news-vendor-dot" aria-hidden="true"></span>
      <span class="news-vendor-name">{{ group.name }}</span>
      <span class="news-vendor-count">{{ group.games.length }}</span>
    </button>
  </div>
</template>
