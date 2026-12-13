<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PixivIllust } from '../../../src/types/pixiv'
import {
  artworkUrl,
  coverAspect,
  coverUrl,
  formatCount,
  formatDate,
  illustAuthor,
  illustAuthorId,
  illustPageCount,
  illustTags,
  illustTitle,
  isR18,
  userUrl,
} from './format'

/**
 * Pixiv 单作品卡片（瀑布流单元）。
 *
 * - 盒子按作品真实宽高比预设 aspect-ratio（缺宽高时回落 3:4），图片本身
 *   object-fit: cover，加载完成前不参与排版，避免瀑布流抖动；
 * - 加载中复用全局 .cover-loading / zzz-loading 雪碧图，失败降级为斜纹占位；
 * - R-18 角标只标记不拦截（是否真的展示由面板按配置二次过滤）；
 *   多页作品右上角标「12P」；
 * - 封面与标题都能开详情（emit open），封面是 role=button，Enter / Space 可达；
 *   画师名是外链，点它不会冒泡到卡片。
 */
const props = defineProps<{
  illust: PixivIllust
}>()

const emit = defineEmits<{
  (event: 'open', id: string): void
}>()

const id = computed(() => props.illust.id)
const title = computed(() => illustTitle(props.illust) || '未命名作品')
const author = computed(() => illustAuthor(props.illust) || '无名义作者')
const authorId = computed(() => illustAuthorId(props.illust))
const authorLink = computed(() => userUrl(authorId.value))
const cover = computed(() => coverUrl(props.illust, 'medium'))
const aspect = computed(() => coverAspect(props.illust))
const pages = computed(() => illustPageCount(props.illust))
const r18 = computed(() => isR18(props.illust))
const tags = computed(() => illustTags(props.illust, 2))
const views = computed(() => formatCount(props.illust.totalView))
const bookmarks = computed(() => formatCount(props.illust.totalBookmarks))
const time = computed(() => formatDate(props.illust.createDate))
const source = computed(() => artworkUrl(id.value))

const loaded = ref(false)
const broken = ref(false)

/** 换作品（翻页 / 相关跳转复用了同一批节点）时重置加载状态 */
watch(cover, () => {
  loaded.value = false
  broken.value = !cover.value
}, { immediate: true })

function open() {
  if (id.value) emit('open', id.value)
}

/** 封面当按钮用：只有焦点在封面本身时才响应键盘，画师外链的键盘操作不拦 */
function onCoverKeydown(event: KeyboardEvent) {
  if (event.target !== event.currentTarget) return
  if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return
  event.preventDefault()
  open()
}
</script>

<template>
  <article class="pxv-card">
    <div
      class="pxv-card-cover"
      :class="{ 'is-loaded': loaded, 'is-broken': broken }"
      :style="{ aspectRatio: aspect }"
      role="button"
      tabindex="0"
      :aria-label="'查看作品详情：' + title"
      @click="open"
      @keydown="onCoverKeydown"
    >
      <span v-if="!broken && !loaded" class="cover-loading" aria-hidden="true">
        <span class="cover-loading-anim"></span>
      </span>
      <img
        v-if="!broken"
        :src="cover"
        :alt="title"
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @load="loaded = true"
        @error="broken = true"
      />
      <span v-else class="pxv-card-fallback" aria-hidden="true">
        <span class="pxv-card-fallback-mark">//</span>
        <span class="pxv-card-fallback-note">图加载失败</span>
      </span>

      <span v-if="r18" class="pxv-badge pxv-badge--r18">R-18</span>
      <span v-if="pages > 1" class="pxv-badge pxv-badge--pages">{{ pages }}P</span>
    </div>

    <div class="pxv-card-body">
      <button type="button" class="pxv-card-title" :title="title" @click="open">{{ title }}</button>

      <div class="pxv-card-meta">
        <a
          v-if="authorLink"
          class="pxv-card-author"
          :href="authorLink"
          target="_blank"
          rel="noopener noreferrer"
          :title="'去 Pixiv 看 ' + author"
          @click.stop
        >{{ author }}</a>
        <span v-else class="pxv-card-author">{{ author }}</span>
        <span v-if="time" class="pxv-card-sep" aria-hidden="true">·</span>
        <time v-if="time">{{ time }}</time>
      </div>

      <p class="pxv-card-stats">
        <span>浏览 {{ views }}</span>
        <span class="pxv-card-sep" aria-hidden="true">·</span>
        <span>收藏 {{ bookmarks }}</span>
        <span v-if="pages > 1" class="pxv-card-sep" aria-hidden="true">·</span>
        <span v-if="pages > 1">{{ pages }} 张</span>
      </p>

      <ul v-if="tags.length" class="pxv-card-tags" aria-label="标签">
        <li v-for="tag in tags" :key="tag" class="pxv-card-tag">#{{ tag }}</li>
      </ul>

      <a
        v-if="source"
        class="pxv-card-src"
        :href="source"
        target="_blank"
        rel="noopener noreferrer"
        title="在 Pixiv 打开原作品"
        @click.stop
      >Pixiv ↗</a>
    </div>
  </article>
</template>
