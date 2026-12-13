<script setup lang="ts">
import { ref, watch } from 'vue'
import type { PixivIllust } from '../../../src/types/pixiv'
import {
  coverUrl,
  illustAuthor,
  illustPageCount,
  illustTitle,
  isR18,
} from './format'

/**
 * 详情底部的「相关作品」条。
 *
 * - 只负责展示与点击：数据、R-18 过滤、请求状态都由 PixivPanel 持有，
 *   点缩略图 emit select(id)，面板据此换掉当前详情（与详情深链 id 一致）；
 * - 每张缩略图独立记录加载 / 失败状态，加载复用全局 .cover-loading；
 * - 当前作品（activeId）左上角描黄边，避免点回同一张时没反馈。
 */
const props = defineProps<{
  items: PixivIllust[]
  status: 'loading' | 'ready' | 'error'
  error: string
  activeId: string
}>()

const emit = defineEmits<{
  (event: 'select', id: string): void
  (event: 'retry'): void
}>()

const loaded = ref<Record<string, boolean>>({})
const broken = ref<Record<string, boolean>>({})

/** 换一批相关作品时整体重置，旧键留在对象里也无害（按键名查询） */
watch(() => props.items, () => {
  loaded.value = {}
  broken.value = {}
})

const titleOf = (illust: PixivIllust) => illustTitle(illust) || '未命名作品'
const authorOf = (illust: PixivIllust) => illustAuthor(illust) || '无名义作者'
const pagesOf = (illust: PixivIllust) => illustPageCount(illust)
const coverOf = (illust: PixivIllust) => coverUrl(illust, 'thumb')

function markLoaded(illust: PixivIllust) {
  loaded.value = { ...loaded.value, [illust.id]: true }
}

function markBroken(illust: PixivIllust) {
  broken.value = { ...broken.value, [illust.id]: true }
}
</script>

<template>
  <section class="pxv-related" aria-label="相关作品">
    <header class="pxv-related-head">
      <span class="pxv-kicker">
        <span class="pxv-kicker-mark" aria-hidden="true">//</span>RELATED
      </span>
      <span class="pxv-related-count">
        <template v-if="status === 'ready'">{{ items.length }} 件相关</template>
        <template v-else-if="status === 'loading'">正在拉取相关作品…</template>
        <template v-else>相关作品加载失败</template>
      </span>
    </header>

    <div v-if="status === 'loading'" class="pxv-related-grid" aria-hidden="true">
      <div v-for="index in 6" :key="index" class="pxv-related-skeleton">
        <span class="pxv-related-skel-thumb"></span>
        <span class="pxv-related-skel-line"></span>
      </div>
    </div>

    <p v-else-if="status === 'error'" class="pxv-related-state">
      {{ error || '相关作品加载失败' }}
      <button type="button" class="pxv-related-retry" @click="emit('retry')">重试</button>
    </p>

    <p v-else-if="!items.length" class="pxv-related-state">这件作品暂时没有相关推荐。</p>

    <div v-else class="pxv-related-grid">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        class="pxv-related-tile"
        :class="{ 'is-active': item.id === activeId }"
        :title="titleOf(item)"
        @click="emit('select', item.id)"
      >
        <span
          class="pxv-related-thumb"
          :class="{ 'is-loaded': loaded[item.id], 'is-broken': broken[item.id] }"
        >
          <span v-if="!broken[item.id] && !loaded[item.id]" class="cover-loading" aria-hidden="true">
            <span class="cover-loading-anim"></span>
          </span>
          <img
            v-if="!broken[item.id]"
            :src="coverOf(item)"
            :alt="titleOf(item)"
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            @load="markLoaded(item)"
            @error="markBroken(item)"
          />
          <span v-else class="pxv-related-fallback" aria-hidden="true">//</span>
          <span v-if="isR18(item)" class="pxv-badge pxv-badge--r18">R-18</span>
          <span v-if="pagesOf(item) > 1" class="pxv-badge pxv-badge--pages">{{ pagesOf(item) }}P</span>
        </span>
        <span class="pxv-related-title">{{ titleOf(item) }}</span>
        <span class="pxv-related-author">{{ authorOf(item) }}</span>
      </button>
    </div>
  </section>
</template>
