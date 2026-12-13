<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { withBase } from '../../../src/config/site'
import { getScroller } from '../../lib/scroll'

/**
 * Pixiv 详情灯箱：点击详情页大图后打开，沉浸式看大图。
 *
 * - Teleport 到 body，z-index 9200（压过详情层 9000）；
 * - ← → 翻页、Esc 关闭、点遮罩关闭；多页时显示「第 n / m 张」；
 * - 与详情层共用 .pxv-detail-close / .pxv-detail-nav 的按钮样式，避免两套视觉；
 * - 自己补 --icon-zzz-loading 变量（Teleport 出布局后继承不到）。
 */
const props = defineProps<{
  urls: string[]
  index: number
  title: string
  kind?: string
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'update:index', value: number): void
}>()

const total = computed(() => props.urls.length)
const safeIndex = computed(() => Math.min(Math.max(props.index, 0), Math.max(total.value - 1, 0)))
const currentUrl = computed(() => props.urls[safeIndex.value] || '')
const hasPrev = computed(() => safeIndex.value > 0)
const hasNext = computed(() => safeIndex.value < total.value - 1)

const loaded = ref(false)
const broken = ref(false)
const imgRef = ref<HTMLImageElement | null>(null)

watch(currentUrl, async () => {
  loaded.value = false
  broken.value = !currentUrl.value
  await nextTick()
  const img = imgRef.value
  if (img && img.complete) {
    if (img.naturalWidth > 0) loaded.value = true
    else broken.value = true
  }
}, { immediate: true })

function go(delta: number) {
  const next = safeIndex.value + delta
  if (next < 0 || next >= total.value) return
  emit('update:index', next)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' || event.key === 'Esc') {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    go(-1)
    return
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    go(1)
  }
}

const closeRef = ref<HTMLButtonElement | null>(null)
let lastActive: HTMLElement | null = null
let scrollEl: HTMLElement | null = null
let prevOverflow = ''

onMounted(() => {
  lastActive = document.activeElement instanceof HTMLElement ? document.activeElement : null
  // 详情层已经锁过滚动；这里保存并恢复 "hidden"，不会破坏详情层的还原逻辑
  scrollEl = getScroller()
  if (scrollEl) {
    prevOverflow = scrollEl.style.overflow
    scrollEl.style.overflow = 'hidden'
  }
  document.addEventListener('keydown', onKeydown)
  void nextTick(() => closeRef.value?.focus())
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  if (scrollEl) scrollEl.style.overflow = prevOverflow
  scrollEl = null
  lastActive?.focus()
  lastActive = null
})

const loadingStyle = {
  '--icon-zzz-loading': "url('" + withBase('/icon/zzz-loading.webp') + "')",
}
</script>

<template>
  <Teleport to="body">
    <div
      class="pxv-lb"
      :style="loadingStyle"
      role="dialog"
      aria-modal="true"
      :aria-label="`灯箱：${title}`"
      @click.self="emit('close')"
    >
      <header class="pxv-lb-bar">
        <p class="pxv-detail-kicker">
          <span class="pxv-detail-mark" aria-hidden="true">//</span>
          <span class="pxv-detail-count">
            <template v-if="total > 1">第 {{ safeIndex + 1 }} / {{ total }} 张</template>
            <template v-else>灯箱</template>
          </span>
          <template v-if="kind">
            <span class="pxv-detail-dot" aria-hidden="true"></span>
            <span class="pxv-detail-kind">{{ kind }}</span>
          </template>
        </p>
        <button
          ref="closeRef"
          class="pxv-detail-close"
          type="button"
          aria-label="关闭灯箱"
          title="关闭（Esc）"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6.5 6.5 17.5 17.5" />
            <path d="M17.5 6.5 6.5 17.5" />
          </svg>
        </button>
      </header>

      <div class="pxv-lb-stage" @click.self="emit('close')">
        <button
          class="pxv-detail-nav pxv-lb-nav pxv-lb-nav--prev"
          type="button"
          aria-label="上一张"
          title="上一张（←）"
          :disabled="!hasPrev"
          @click.stop="go(-1)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14.5 5.5 8 12l6.5 6.5" />
          </svg>
        </button>

        <figure class="pxv-lb-figure">
          <span v-if="!broken && !loaded && currentUrl" class="cover-loading" aria-hidden="true">
            <span class="cover-loading-anim"></span>
          </span>
          <img
            v-if="currentUrl && !broken"
            ref="imgRef"
            :key="currentUrl"
            class="pxv-lb-img"
            :class="{ 'is-loaded': loaded }"
            :src="currentUrl"
            :alt="title"
            decoding="async"
            referrerpolicy="no-referrer"
            @load="loaded = true"
            @error="broken = true"
          />
          <p v-if="broken || !currentUrl" class="pxv-detail-broken">
            图片加载失败，可回到详情页点「原图」去 Pixiv 打开
          </p>
        </figure>

        <button
          class="pxv-detail-nav pxv-lb-nav pxv-lb-nav--next"
          type="button"
          aria-label="下一张"
          title="下一张（→）"
          :disabled="!hasNext"
          @click.stop="go(1)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9.5 5.5 16 12l-6.5 6.5" />
          </svg>
        </button>
      </div>

      <p class="pxv-lb-hint">Esc 关闭<template v-if="total > 1"> · ← → 翻页</template> · 点击空白处关闭</p>
    </div>
  </Teleport>
</template>
