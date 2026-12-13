<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { withBase } from '../../../src/config/site'
import { providerAccent } from '../../lib/cosgallery'
import { isCosFavorite, toggleCosFavorite } from '../../lib/cosFavorites'
import { downloadCosImage } from '../../lib/cosDownload'
import { showCosToast } from '../../lib/cosToast'
import type { CosViewerItem } from '../../../src/types/cosgallery'
import CosVideoPlayer from './CosVideoPlayer.vue'

/**
 * Cos 画廊灯箱：Teleport 到 body 的全屏看图层。
 *
 * 接口与 CosPost 解耦——只吃 CosViewerItem[]（画廊的「帖子内图片」与收藏页的
 * 「收藏记录」都归一到这个结构），所以这里读不到 created_at，也不伪造时间：
 * 底部只展示 作者 · 厂商 · 游戏。
 *
 * - 大图一律用**原图**（不拼缩略图），加载中复用全局 zzz-loading 雪碧图；
 * - 点遮罩 / Esc / 关闭按钮关闭，← → 切上下一张（到头禁用，不循环）；
 * - 打开时给 #app-scroll 挂内联 overflow:hidden 锁滚动（保存原值，关闭还原），
 *   同时把焦点交给关闭按钮，关闭时还给打开前的元素；
 * - 收藏 / 下载复用 lib/cosFavorites.ts、lib/cosDownload.ts，提示走 cosToast；
 * - 图标全部内联 SVG，不依赖图标库，也不新增 @keyframes。
 */
const props = defineProps<{
  /** 当前可浏览的图片序列（一个帖子的全部图 / 一页收藏） */
  items: CosViewerItem[]
  /** 当前下标（父组件持有，用 update:index 回传） */
  index: number
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'update:index', value: number): void
}>()

const list = computed<CosViewerItem[]>(() => (Array.isArray(props.items) ? props.items : []))
const total = computed(() => list.value.length)
/** 父组件给的下标夹在合法区间，数据变化时不至于越界 */
const current = computed(() => {
  if (!total.value) return 0
  const at = Number.isFinite(props.index) ? Math.round(props.index) : 0
  return Math.min(Math.max(at, 0), total.value - 1)
})
const item = computed<CosViewerItem | null>(() => list.value[current.value] ?? null)
/** 视频帖：灯箱里渲染自绘播放器，图片分支不再执行 */
const isVideo = computed(() => Boolean(item.value?.video))

const hasPrev = computed(() => current.value > 0)
const hasNext = computed(() => current.value < total.value - 1)

const accent = computed(() => providerAccent(item.value?.provider ?? ''))
const title = computed(() => item.value?.title?.trim() || '未命名作品')
const author = computed(() => item.value?.author?.trim() || '匿名')
const providerName = computed(() => item.value?.providerName?.trim() ?? '')
const gameName = computed(() => item.value?.game?.trim() ?? '')
/** 来源行：厂商 · 游戏（缺哪半边就只显示另一半，不硬拼分隔符） */
const sourceLine = computed(() => [providerName.value, gameName.value].filter(Boolean).join(' · '))
const favorited = computed(() => (item.value ? isCosFavorite(item.value.url) : false))

const loaded = ref(false)
const broken = ref(false)

watch(() => item.value?.url, () => {
  loaded.value = false
  broken.value = false
})

/**
 * 灯箱 Teleport 到 body，离开了 DefaultLayout 注入内联 --icon-* 变量的那层 DOM，
 * --icon-zzz-loading 在 body 下取不到（占位会变成空白），所以在根节点上显式补一份。
 * 走 withBase 拼路径，站点部署在子路径下也不会 404。
 */
const loadingStyle = {
  '--icon-zzz-loading': `url('${withBase('/icon/zzz-loading.webp')}')`,
}

/* ===== 切图 ===== */
function go(delta: number) {
  const next = current.value + delta
  if (next < 0 || next >= total.value) return
  emit('update:index', next)
}

/* ===== 键盘 ===== */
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

/* ===== 滚动锁 + 焦点还原 ===== */
const closeRef = ref<HTMLButtonElement | null>(null)
let scrollEl: HTMLElement | null = null
let prevOverflow = ''
let lastActive: HTMLElement | null = null

function lockScroll() {
  scrollEl = document.getElementById('app-scroll')
  if (!scrollEl) return
  // 内联样式优先级最高；关灯箱时写回原值（通常是空串，交还给 .app-scroll 的 overflow-y）
  prevOverflow = scrollEl.style.overflow
  scrollEl.style.overflow = 'hidden'
}

function unlockScroll() {
  if (!scrollEl) return
  scrollEl.style.overflow = prevOverflow
  scrollEl = null
  prevOverflow = ''
}

onMounted(() => {
  lastActive = document.activeElement instanceof HTMLElement ? document.activeElement : null
  lockScroll()
  document.addEventListener('keydown', onKeydown)
  void nextTick(() => closeRef.value?.focus())
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  unlockScroll()
  lastActive?.focus()
  lastActive = null
})

/* ===== 收藏 / 下载 ===== */
async function onToggleFavorite() {
  const target = item.value
  if (!target) return
  try {
    const result = await toggleCosFavorite({
      url: target.url,
      provider: target.provider,
      post_id: target.post_id,
      post_url: target.post_url,
      title: target.title,
      author: target.author,
      game: target.game,
      source: '',
      width: target.width,
      height: target.height,
    })
    if (result === 'added') showCosToast('已加入收藏')
    else if (result === 'removed') showCosToast('已取消收藏')
    else showCosToast('收藏失败，请稍后再试', 'error')
  } catch {
    showCosToast('收藏失败，请稍后再试', 'error')
  }
}

async function onDownload() {
  const target = item.value
  if (!target) return
  try {
    await downloadCosImage(target.url, target.provider)
    showCosToast('已开始下载')
  } catch {
    showCosToast('下载失败，可点「原图」另存', 'error')
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      class="cos-lb"
      :style="loadingStyle"
      role="dialog"
      aria-modal="true"
      aria-label="图片查看器"
      @click.self="emit('close')"
    >
      <header class="cos-lb-bar cos-lb-bar--top">
        <p class="cos-lb-kicker" :style="{ '--cos-accent': accent }">
          <span class="cos-lb-mark" aria-hidden="true">//</span>
          <span class="cos-lb-count">{{ isVideo ? '视频' : `第 ${total ? current + 1 : 0} / ${total} 张` }}</span>
          <span v-if="sourceLine" class="cos-lb-dot" aria-hidden="true"></span>
          <span v-if="sourceLine" class="cos-lb-src">{{ sourceLine }}</span>
        </p>
        <button
          ref="closeRef"
          class="cos-lb-close"
          type="button"
          aria-label="关闭图片查看器"
          title="关闭（Esc）"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6.5 6.5 17.5 17.5" />
            <path d="M17.5 6.5 6.5 17.5" />
          </svg>
        </button>
      </header>

      <div class="cos-lb-stage" @click.self="emit('close')">
        <button
          class="cos-lb-nav"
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

        <figure class="cos-lb-figure" :class="{ 'cos-lb-figure--video': isVideo }">
          <CosVideoPlayer
            v-if="isVideo && item?.video"
            :src="item.video.url || ''"
            :poster="item.video.cover || item.url"
            :title="title"
            :duration="item.video.duration"
            :width="item.video.width"
            :height="item.video.height"
          />
          <template v-else>
            <span v-if="item && !broken && !loaded" class="cover-loading" aria-hidden="true">
              <span class="cover-loading-anim"></span>
            </span>
            <img
              v-if="item && !broken"
              :key="item.url"
              class="cos-lb-img"
              :class="{ 'is-loaded': loaded }"
              :src="item.url"
              :alt="title"
              decoding="async"
              referrerpolicy="no-referrer"
              @load="loaded = true"
              @error="broken = true"
            />
            <p v-if="broken" class="cos-lb-broken">图片加载失败 · 可点「原图」</p>
            <p v-else-if="!item" class="cos-lb-broken">没有可查看的图片</p>
          </template>
        </figure>

        <button
          class="cos-lb-nav"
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

      <footer class="cos-lb-bar cos-lb-bar--bottom">
        <div class="cos-lb-info">
          <h2 class="cos-lb-title">{{ title }}</h2>
          <p class="cos-lb-meta">
            <span class="cos-lb-author">{{ author }}</span>
            <template v-if="sourceLine">
              <span class="cos-lb-sep" aria-hidden="true">·</span>
              <span class="cos-lb-source">{{ sourceLine }}</span>
            </template>
            <span class="cos-lb-sep" aria-hidden="true">·</span>
            <span>{{ isVideo ? '视频' : total ? `共 ${total} 张` : '无配图' }}</span>
          </p>
        </div>

        <div class="cos-lb-actions">
          <button
            v-if="!isVideo"
            type="button"
            class="cos-lb-btn"
            :class="{ 'is-on': favorited }"
            :aria-pressed="favorited"
            :disabled="!item"
            @click="onToggleFavorite"
          >
            <svg class="cos-lb-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path
                d="M12 20.4C10.2 19 4 14.8 4 9.5A4.4 4.4 0 0 1 12 6.7 4.4 4.4 0 0 1 20 9.5c0 5.3-6.2 9.5-8 10.9Z"
                :fill="favorited ? 'currentColor' : 'none'"
              />
            </svg>
            <span>{{ favorited ? '已收藏' : '收藏' }}</span>
          </button>

          <button v-if="!isVideo" type="button" class="cos-lb-btn" :disabled="!item" @click="onDownload">
            <svg class="cos-lb-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 4.5v9.6" />
              <path d="M8.2 10.6 12 14.4l3.8-3.8" />
              <path d="M5 19.5h14" />
            </svg>
            <span>下载</span>
          </button>

          <a
            v-if="item?.post_url"
            class="cos-lb-btn"
            :href="item.post_url"
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg class="cos-lb-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="4" y="3.5" width="16" height="17" rx="2.4" />
              <path d="M7.8 8.6h8.4" />
              <path d="M7.8 12.4h8.4" />
              <path d="M7.8 16.2h5.2" />
            </svg>
            <span>原帖</span>
          </a>

          <a
            v-if="item && !isVideo"
            class="cos-lb-btn"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg class="cos-lb-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M14 4h6v6" />
              <path d="M20 4l-8.5 8.5" />
              <path d="M18.5 14.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2h3.5" />
            </svg>
            <span>原图</span>
          </a>
        </div>
      </footer>
    </div>
  </Teleport>
</template>
