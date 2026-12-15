<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { coverOf, formatCosTime, isVideoPost, providerAccent, thumbUrl } from '../../lib/cosgallery'
import { isCosFavorite, toggleCosFavorite } from '../../lib/cosFavorites'
import { downloadCosImage } from '../../lib/cosDownload'
import { showCosToast } from '../../lib/cosToast'
import type { CosImage, CosPost } from '../../../src/types/cosgallery'

/**
 * 单帖卡片：一个帖子一张卡，卡内拼贴该帖子的**全部**图片
 *   1 张 → 整宽 3:4；2 张 → 两列 3:4；≥3 张 → 首图整宽 3:4 + 其余两列 1:1。
 *
 * 点图块交给父组件开灯箱（emit open-image），卡片本身不再整卡跳外链，
 * 外链只留在标题上。收藏 / 下载复用 lib/cosFavorites.ts、lib/cosDownload.ts：
 * 图块 hover / focus-within 浮出两枚圆形图标按钮（内联 SVG，不依赖图标库），
 * 移动端常显；已收藏的爱心是实心黄。加载动画复用全局 zzz-loading 雪碧图。
 */
const props = defineProps<{
  post: CosPost
  /** 厂商名（米游社 / 森空岛 / 库街区），由面板按当前 meta 传入 */
  providerName: string
  /** 游戏名，由面板按当前筛选传入 */
  gameName: string
}>()

const emit = defineEmits<{
  (event: 'open-image', payload: { post: CosPost; index: number }): void
  /** 点标签 → 父组件把它加进二步筛选关键词 */
  (event: 'tag', name: string): void
}>()

/** 卡内展示的图片：优先 post.images 里 url 非空的项；都没有就退到封面，再没有就是无图占位卡 */
const images = computed<CosImage[]>(() => {
  const raw = Array.isArray(props.post.images) ? props.post.images : []
  const list = raw.filter((image) => Boolean(image.url && image.url.trim()))
  if (list.length) return list
  const cover = coverOf(props.post)
  return cover ? [{ url: cover, width: null, height: null }] : []
})

const total = computed(() => images.value.length)
/** 拼贴形状：单图 / 双图 / 多图（首图整宽） */
const shape = computed(() => {
  if (total.value <= 1) return 'single'
  return total.value === 2 ? 'pair' : 'many'
})
/** 统一成带原始下标的列表：首图在 many 形态下靠 CSS 跨满整行 */
const tiles = computed(() => images.value.map((image, index) => ({ image, index })))

const accent = computed(() => providerAccent(props.post.provider))
const video = computed(() => (isVideoPost(props.post) ? props.post.video : null))
/** 标签最多显示 6 个，其余收成 +N */
const MAX_TAGS = 6
const tags = computed(() => (Array.isArray(props.post.tags) ? props.post.tags.filter(Boolean) : []))
const shownTags = computed(() => tags.value.slice(0, MAX_TAGS))
const hiddenTagCount = computed(() => Math.max(0, tags.value.length - MAX_TAGS))
const time = computed(() => formatCosTime(props.post.created_at))
const initial = computed(() => props.post.title.trim().slice(0, 1) || '#')
const stamp = computed(() => {
  const date = new Date(props.post.created_at * 1000)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
})
/** 收藏态：isCosFavorite 内部带版本号，放进 computed 即可响应式跟随 */
const favorited = computed(() => images.value.map((image) => isCosFavorite(image.url)))

/** 每张图的加载 / 失败状态，按键（下标）记录；换帖子时整体重置 */
const loaded = ref<Record<number, boolean>>({})
const broken = ref<Record<number, boolean>>({})

watch(images, () => {
  loaded.value = {}
  broken.value = {}
})

function markLoaded(index: number) {
  loaded.value = { ...loaded.value, [index]: true }
}

function markBroken(index: number) {
  broken.value = { ...broken.value, [index]: true }
}

function openImage(index: number) {
  emit('open-image', { post: props.post, index })
}

/** 图块当按钮用：Enter / Space 打开灯箱（内层操作按钮自己处理键盘，不冒泡到图块） */
function onTileKeydown(event: KeyboardEvent, index: number) {
  if (event.target !== event.currentTarget) return
  if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return
  event.preventDefault()
  openImage(index)
}

async function onToggleFavorite(event: MouseEvent, index: number) {
  event.stopPropagation()
  const image = images.value[index]
  if (!image) return
  try {
    const result = await toggleCosFavorite({
      url: image.url,
      provider: props.post.provider,
      post_id: props.post.post_id,
      post_url: props.post.post_url,
      title: props.post.title,
      author: props.post.author,
      game: props.gameName,
      source: '',
    })
    if (result === 'added') showCosToast('已加入收藏')
    else if (result === 'removed') showCosToast('已取消收藏')
    else showCosToast('收藏失败，请稍后再试', 'error')
  } catch {
    showCosToast('收藏失败，请稍后再试', 'error')
  }
}

async function onDownload(event: MouseEvent, index: number) {
  event.stopPropagation()
  const image = images.value[index]
  if (!image) return
  try {
    await downloadCosImage(image.url, props.post.provider)
    showCosToast('已开始下载')
  } catch {
    showCosToast('下载失败，可点「原帖」去站内保存', 'error')
  }
}
</script>

<template>
  <article class="cos-post-card">
    <div v-if="total" class="cos-post-collage" :class="`cos-post-collage--${shape}`">
      <div class="cos-post-grid">
        <div
          v-for="item in tiles"
          :key="item.image.url"
          class="cos-post-tile"
          :class="{
            'cos-post-tile--hero': item.index === 0,
            'is-loaded': loaded[item.index],
            'is-broken': broken[item.index],
          }"
          role="button"
          tabindex="0"
          :aria-label="video ? '播放视频：' + (post.title || '未命名作品') : `查看第 ${item.index + 1} / ${total} 张图`"
          @click="openImage(item.index)"
          @keydown="onTileKeydown($event, item.index)"
        >
          <span v-if="!broken[item.index]" class="cover-loading" aria-hidden="true">
            <span class="cover-loading-anim"></span>
          </span>
          <img
            v-if="!broken[item.index]"
            :src="thumbUrl(item.image.url, 640)"
            alt=""
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            @load="markLoaded(item.index)"
            @error="markBroken(item.index)"
          />
          <span v-else class="cos-post-tile-fallback" aria-hidden="true">
            <span class="cos-post-tile-letter">{{ initial }}</span>
            <span class="cos-post-tile-note">图加载失败</span>
          </span>

          <span v-if="video" class="cos-post-video" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M9.2 6.8v10.4L18 12 9.2 6.8Z" />
            </svg>
            <span>视频</span>
          </span>

          <span v-if="!video" class="cos-post-actions">
            <button
              type="button"
              class="cos-post-act"
              :class="{ 'is-on': favorited[item.index] }"
              :aria-pressed="Boolean(favorited[item.index])"
              :aria-label="favorited[item.index] ? '取消收藏这张图' : '收藏这张图'"
              :title="favorited[item.index] ? '取消收藏' : '收藏'"
              @click="onToggleFavorite($event, item.index)"
            >
              <svg
                class="cos-post-act-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path
                  d="M12 20.4C10.2 19 4 14.8 4 9.5A4.4 4.4 0 0 1 12 6.7 4.4 4.4 0 0 1 20 9.5c0 5.3-6.2 9.5-8 10.9Z"
                  :fill="favorited[item.index] ? 'currentColor' : 'none'"
                />
              </svg>
            </button>
            <button
              type="button"
              class="cos-post-act"
              aria-label="下载这张图"
              title="下载"
              @click="onDownload($event, item.index)"
            >
              <svg
                class="cos-post-act-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M12 4.5v9.6" />
                <path d="M8.2 10.6 12 14.4l3.8-3.8" />
                <path d="M5 19.5h14" />
              </svg>
            </button>
          </span>
        </div>
      </div>
    </div>

    <div v-else class="cos-post-empty" aria-hidden="true">
      <span class="cos-post-empty-letter">{{ initial }}</span>
      <span class="cos-post-empty-note">无配图</span>
    </div>

    <div class="cos-post-body">
      <span class="cos-post-meta" :style="{ '--cos-accent': accent }">
        <span class="cos-post-dot" aria-hidden="true"></span>
        <span class="cos-post-provider">{{ providerName }} · {{ gameName }}</span>
      </span>

      <a
        class="cos-post-title"
        :href="post.post_url"
        target="_blank"
        rel="noopener noreferrer"
        :title="post.title"
      >{{ post.title || '未命名作品' }}</a>

      <ul v-if="tags.length" class="cos-post-tags" aria-label="帖子标签">
        <li v-for="tag in shownTags" :key="tag">
          <button
            type="button"
            class="cos-post-tag"
            :title="'按「' + tag + '」筛选'"
            :aria-label="'添加筛选关键词：' + tag"
            @click="emit('tag', tag)"
          >#{{ tag }}</button>
        </li>
        <li v-if="hiddenTagCount">
          <span class="cos-post-tag cos-post-tag--more" :title="tags.slice(MAX_TAGS).join('、')">+{{ hiddenTagCount }}</span>
        </li>
      </ul>

      <span class="cos-post-foot">
        <span class="cos-post-author">{{ post.author || '匿名' }}</span>
        <span class="cos-post-detail">
          <template v-if="time">
            <time :datetime="stamp || undefined">{{ time }}</time>
            <span class="cos-post-sep" aria-hidden="true">·</span>
          </template>
          <span>{{ video ? '视频' : total ? `共 ${total} 张` : '无配图' }}</span>
        </span>
      </span>
    </div>
  </article>
</template>
