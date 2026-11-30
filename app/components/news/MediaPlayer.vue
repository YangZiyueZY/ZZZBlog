<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import type { MediaItem } from '../../lib/gamenews'

defineProps<{ item: MediaItem }>()
const emit = defineEmits<{ (event: 'close'): void }>()

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') emit('close')
}

const setLock = (locked: boolean) => {
  document.documentElement.classList.toggle('media-modal-open', locked)
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  setLock(true)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  setLock(false)
})
</script>

<template>
  <Teleport to="body">
    <div class="media-modal" role="dialog" aria-modal="true" :aria-label="item.title" @click.self="emit('close')">
      <div class="media-modal-panel">
        <header class="media-modal-head">
          <div class="media-modal-heading">
            <p class="media-modal-kicker">
              {{ item.categoryLabel }}<template v-if="item.duration"> · {{ item.duration }}</template>
            </p>
            <h3 class="media-modal-title">{{ item.title }}</h3>
          </div>
          <button class="media-modal-close" type="button" aria-label="关闭预览" @click="emit('close')">✕</button>
        </header>

        <div class="media-modal-player">
          <iframe
            v-if="item.playerUrl"
            :src="item.playerUrl"
            title="item.title"
            allowfullscreen
            scrolling="no"
            frameborder="0"
            referrerpolicy="no-referrer"
          ></iframe>
          <p v-else class="media-modal-empty">该影像暂不支持内嵌播放</p>
        </div>

        <footer class="media-modal-foot">
          <span>预览来自哔哩哔哩官方账号</span>
          <a :href="item.url" target="_blank" rel="noopener noreferrer">在 B 站打开 ↗</a>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
