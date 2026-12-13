<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { withBase } from '../../../src/config/site'
import { getScroller } from '../../lib/scroll'
import { pixivAsset } from '../../lib/pixiv'
import type { PixivIllust } from '../../../src/types/pixiv'
import {
  artworkUrl,
  coverUrl,
  formatCount,
  formatDate,
  illustAuthor,
  illustAuthorId,
  illustPageCount,
  illustTags,
  illustTitle,
  isR18,
  pageUrls,
  userUrl,
} from './format'
import PixivRelated from './PixivRelated.vue'
import PixivComments from './PixivComments.vue'
import PixivLightbox from './PixivLightbox.vue'

/**
 * Pixiv 作品详情（全屏层）。
 *
 * 布局（2026-12-13 重构）：
 * - 桌面 / 平板（≥768px）：左侧大图 + 右侧作者信息与简介，相关作品在下方整行；
 * - 移动端（<768px）：单列，大图是普通文档流的一部分，向下滚动会自然划走，不再固定置顶；
 * - 点击大图进入灯箱（PixivLightbox），灯箱内可 ← → 翻页、Esc 关闭。
 *
 * 交互约定：
 * - 打开时给 #app-scroll 挂内联 overflow:hidden 锁滚动（保存原值，关闭还原），
 *   焦点先交给关闭按钮，关闭时还给打开前的元素 —— 与 CosLightbox 同一套键盘 / 滚动锁模式；
 * - 数据全部由 PixivPanel 持有，本组件只负责展示 + 把交互 emit 回去，自己不发请求；
 * - 图片一律走 format.ts / pixivImage 封装；Teleport 后取不到 --icon-zzz-loading，
 *   所以在根节点内联补一份。
 */
const props = defineProps<{
  illust: PixivIllust | null
  status: 'loading' | 'ready' | 'error'
  error: string
  /** 配置关闭 R18 时，含 R-18 的作品直接不给看 */
  blockedR18: boolean
  related: PixivIllust[]
  relatedStatus: 'loading' | 'ready' | 'error'
  relatedError: string
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'select', id: string): void
  (event: 'retry'): void
  (event: 'retry-related'): void
  (event: 'open-user', id: string): void
}>()

const pages = computed(() => pageUrls(props.illust))
const total = computed(() => pages.value.length)
const pageIndex = ref(0)
const currentUrl = computed(() => pages.value[Math.min(pageIndex.value, Math.max(total.value - 1, 0))] || '')
const hasPrev = computed(() => pageIndex.value > 0)
const hasNext = computed(() => pageIndex.value < total.value - 1)

const title = computed(() => illustTitle(props.illust) || '未命名作品')
const author = computed(() => illustAuthor(props.illust) || '无名义作者')
const authorId = computed(() => illustAuthorId(props.illust))
const authorLink = computed(() => userUrl(authorId.value))
const authorAccount = computed(() => (props.illust && props.illust.user ? props.illust.user.account : ''))
const authorAvatar = computed(() => {
  const avatar = props.illust && props.illust.user ? props.illust.user.avatar : ''
  // 头像是无尺寸段的 pximg 资源，只换域名，不能按尺寸段重写
  return avatar ? pixivAsset(avatar) : ''
})
const source = computed(() => artworkUrl(props.illust ? props.illust.id : ''))
const original = computed(() => coverUrl(props.illust, 'original'))
const kindLabel = computed(() => {
  const type = props.illust ? props.illust.type : ''
  if (type === 'manga') return '漫画'
  if (type === 'illust') return '插画'
  if (type === 'ugoira') return '动图'
  return ''
})
const pageCount = computed(() => illustPageCount(props.illust))
const tags = computed(() => illustTags(props.illust, 10))
const caption = computed(() => (props.illust && props.illust.caption ? props.illust.caption : ''))
const views = computed(() => formatCount(props.illust ? props.illust.totalView : 0))
const bookmarks = computed(() => formatCount(props.illust ? props.illust.totalBookmarks : 0))
const totalComments = computed(() => (props.illust ? props.illust.totalComments : 0))
const time = computed(() => formatDate(props.illust ? props.illust.createDate : ''))
const r18 = computed(() => isR18(props.illust))
/** 详情可看：请求成功且没有被 R18 配置拦截 */
const viewable = computed(() => props.status === 'ready' && Boolean(props.illust) && !props.blockedR18)

const loaded = ref(false)
const broken = ref(false)
const imgRef = ref<HTMLImageElement | null>(null)

/**
 * 换页 / 换作品：重置大图状态；换作品时页码回第一张。
 * 缓存命中时 <img> 可能不会补发 load 事件（src 与 onLoad 同批 patch），
 * 所以 nextTick 后再看 img.complete 兜底一次。
 */
watch(currentUrl, async () => {
  loaded.value = false
  broken.value = !currentUrl.value
  await nextTick()
  const img = imgRef.value
  if (!img) return
  if (img.complete) {
    if (img.naturalWidth > 0) loaded.value = true
    else broken.value = true
  }
}, { immediate: true })

/** 相关作品里点进来时，换作品要回到第一页并把内容区滚回顶部 */
const scrollRef = ref<HTMLElement | null>(null)

watch(() => props.illust ? props.illust.id : '', () => {
  pageIndex.value = 0
  if (scrollRef.value) scrollRef.value.scrollTop = 0
})

/* ===== 评论区弹窗 ===== */
const commentsOpen = ref(false)
const commentsTriggerRef = ref<HTMLButtonElement | null>(null)
const commentsCloseRef = ref<HTMLButtonElement | null>(null)

function openComments() {
  commentsOpen.value = true
  void nextTick(() => commentsCloseRef.value?.focus())
}

function closeComments() {
  if (!commentsOpen.value) return
  commentsOpen.value = false
  commentsTriggerRef.value?.focus()
}

/* ===== 灯箱 ===== */
const lightboxOpen = ref(false)

function openLightbox() {
  if (!viewable.value || !currentUrl.value || broken.value) return
  lightboxOpen.value = true
}

function closeLightbox() {
  lightboxOpen.value = false
}

/* ===== 翻页 ===== */
function go(delta: number) {
  const next = pageIndex.value + delta
  if (next < 0 || next >= total.value) return
  pageIndex.value = next
}

/* ===== 键盘：Esc 关，← → 翻页（灯箱打开时交给灯箱处理） ===== */
function onKeydown(event: KeyboardEvent) {
  if (lightboxOpen.value) return
  if (commentsOpen.value && (event.key === 'Escape' || event.key === 'Esc')) {
    event.preventDefault()
    closeComments()
    return
  }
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
  scrollEl = getScroller()
  if (!scrollEl) return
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

/**
 * 雪碧图变量补丁：与 CosLightbox 同一处理，走 withBase 拼站点子路径。
 */
const loadingStyle = {
  '--icon-zzz-loading': "url('" + withBase('/icon/zzz-loading.webp') + "')",
}
</script>

<template>
  <Teleport to="body">
    <div
      class="pxv-detail"
      :style="loadingStyle"
      role="dialog"
      aria-modal="true"
      aria-label="Pixiv 作品详情"
    >
      <header class="pxv-detail-bar pxv-detail-bar--top">
        <p class="pxv-detail-kicker">
          <span class="pxv-detail-mark" aria-hidden="true">//</span>
          <span class="pxv-detail-count">
            <template v-if="total > 1">第 {{ pageIndex + 1 }} / {{ total }} 张</template>
            <template v-else-if="pageCount > 1">{{ pageCount }} 张作品</template>
            <template v-else>单张作品</template>
          </span>
          <template v-if="kindLabel">
            <span class="pxv-detail-dot" aria-hidden="true"></span>
            <span class="pxv-detail-kind">{{ kindLabel }}</span>
          </template>
          <template v-if="viewable && r18">
            <span class="pxv-detail-dot" aria-hidden="true"></span>
            <span class="pxv-detail-r18">R-18</span>
          </template>
        </p>
        <button
          ref="closeRef"
          class="pxv-detail-close"
          type="button"
          aria-label="关闭作品详情"
          title="关闭（Esc）"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6.5 6.5 17.5 17.5" />
            <path d="M17.5 6.5 6.5 17.5" />
          </svg>
        </button>
      </header>

      <div ref="scrollRef" class="pxv-detail-scroll">
        <!-- 加载 / 错误 / R18 拦截：单列居中状态块 -->
        <div v-if="!viewable" class="pxv-detail-state-wrap">
          <div v-if="status === 'loading'" class="pxv-detail-loading" aria-busy="true">
            <span class="pxv-detail-skel-line pxv-detail-skel-line--tall"></span>
            <span class="pxv-detail-skel-line"></span>
            <span class="pxv-detail-skel-line pxv-detail-skel-line--short"></span>
          </div>

          <div v-else-if="status === 'error'" class="pxv-detail-state" role="alert">
            <p class="pxv-detail-state-title">这件作品没能加载出来</p>
            <p class="pxv-detail-state-desc">{{ error || '请求失败，请稍后重试' }}</p>
            <button type="button" class="pxv-detail-retry" @click="emit('retry')">重试</button>
          </div>

          <div v-else class="pxv-detail-state">
            <p class="pxv-detail-state-title">该作品含 R-18 内容</p>
            <p class="pxv-detail-state-desc">
              站点当前关闭了 R-18 预览（后台 allowR18 = false），因此这里不展示图片。
            </p>
            <button type="button" class="pxv-detail-retry" @click="emit('close')">返回列表</button>
          </div>
        </div>

        <template v-else>
          <div class="pxv-detail-layout">
            <!-- 左：大图舞台（点击进入灯箱） -->
            <section class="pxv-detail-media" aria-label="作品大图">
              <div class="pxv-detail-stage">
                <button
                  class="pxv-detail-nav pxv-detail-nav--prev"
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

                <button
                  class="pxv-detail-figure"
                  type="button"
                  :aria-label="`在灯箱中查看大图：${title}`"
                  title="点击查看灯箱"
                  @click="openLightbox"
                >
                  <span v-if="!broken && !loaded && currentUrl" class="cover-loading" aria-hidden="true">
                    <span class="cover-loading-anim"></span>
                  </span>
                  <img
                    v-if="currentUrl && !broken"
                    ref="imgRef"
                    :key="currentUrl"
                    class="pxv-detail-img"
                    :class="{ 'is-loaded': loaded }"
                    :src="currentUrl"
                    :alt="title"
                    decoding="async"
                    referrerpolicy="no-referrer"
                    @load="loaded = true"
                    @error="broken = true"
                  />
                  <p v-if="broken || !currentUrl" class="pxv-detail-broken">
                    图片加载失败，可点右下「原图」去 Pixiv 打开
                  </p>
                </button>

                <button
                  class="pxv-detail-nav pxv-detail-nav--next"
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

              <p class="pxv-detail-zoom-hint">
                <span class="pxv-detail-zoom-mark" aria-hidden="true">//</span>
                点击大图进入灯箱<template v-if="total > 1">，可 ← → 翻页</template>
              </p>
            </section>

            <!-- 右：作者信息 / 简介 / 操作 -->
            <aside class="pxv-detail-info" aria-label="作品信息">
              <p class="pxv-detail-info-kicker">
                <span class="pxv-detail-mark" aria-hidden="true">//</span> ARTWORK
              </p>

              <h2 class="pxv-detail-title">{{ title }}</h2>

              <div class="pxv-detail-author-card">
                <button
                  class="pxv-detail-author-main"
                  type="button"
                  :disabled="!authorId"
                  :aria-label="`查看作者 ${author} 的主页`"
                  @click="authorId && emit('open-user', authorId)"
                >
                  <span v-if="authorAvatar" class="pxv-detail-avatar">
                    <img :src="authorAvatar" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
                  </span>
                  <span v-else class="pxv-detail-avatar pxv-detail-avatar--fallback" aria-hidden="true">{{ author.slice(0, 1) }}</span>
                  <span class="pxv-detail-author-copy">
                    <span class="pxv-detail-author-name">{{ author }}</span>
                    <span v-if="authorAccount" class="pxv-detail-author-account">@{{ authorAccount }}</span>
                  </span>
                </button>
                <a
                  v-if="authorLink"
                  class="pxv-detail-author-go"
                  :href="authorLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  title="在 Pixiv 打开作者主页"
                >Pixiv ↗</a>
              </div>

              <dl class="pxv-detail-stats">
                <div class="pxv-detail-stat">
                  <dt>浏览</dt>
                  <dd>{{ views }}</dd>
                </div>
                <div class="pxv-detail-stat">
                  <dt>收藏</dt>
                  <dd>{{ bookmarks }}</dd>
                </div>
                <div class="pxv-detail-stat">
                  <dt>发布</dt>
                  <dd>{{ time || '—' }}</dd>
                </div>
              </dl>

              <ul v-if="tags.length" class="pxv-detail-tags" aria-label="标签">
                <li v-for="tag in tags" :key="tag" class="pxv-detail-tag">#{{ tag }}</li>
              </ul>

              <div v-if="caption" class="pxv-detail-caption">
                <p class="pxv-detail-caption-title">// 简介</p>
                <p class="pxv-detail-caption-text">{{ caption }}</p>
              </div>
              <p v-else class="pxv-detail-caption-empty">作者没有填写简介。</p>

              <div class="pxv-detail-actions">
                <button
                  ref="commentsTriggerRef"
                  class="pxv-detail-btn pxv-detail-btn--comments"
                  type="button"
                  :aria-haspopup="'dialog'"
                  @click="openComments"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M20 11.5a7.5 7.5 0 0 1-10.9 6.7L5 19.5l1.3-3.8A7.5 7.5 0 1 1 20 11.5Z" />
                    <path d="M8.5 10.5h7" />
                    <path d="M8.5 13.5h4.5" />
                  </svg>
                  <span>评论{{ totalComments ? ' ' + totalComments : '' }}</span>
                </button>
                <a
                  v-if="source"
                  class="pxv-detail-btn"
                  :href="source"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="4" y="3.5" width="16" height="17" rx="2.4" />
                    <path d="M7.8 8.6h8.4" />
                    <path d="M7.8 12.4h8.4" />
                    <path d="M7.8 16.2h5.2" />
                  </svg>
                  <span>在 Pixiv 打开</span>
                </a>
                <a
                  v-if="original"
                  class="pxv-detail-btn"
                  :href="original"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M14 4h6v6" />
                    <path d="M20 4l-8.5 8.5" />
                    <path d="M18.5 14.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2h3.5" />
                  </svg>
                  <span>原图</span>
                </a>
              </div>
            </aside>
          </div>

          <!-- 下方整行：相关作品 -->
          <div class="pxv-detail-related">
            <PixivRelated
              :items="related"
              :status="relatedStatus"
              :error="relatedError"
              :active-id="illust ? illust.id : ''"
              @select="emit('select', $event)"
              @retry="emit('retry-related')"
            />
          </div>


        </template>
      </div>

      <PixivLightbox
        v-if="lightboxOpen"
        :urls="pages"
        :index="pageIndex"
        :title="title"
        :kind="kindLabel"
        @close="closeLightbox"
        @update:index="pageIndex = $event"
      />

      <!-- 评论区弹窗：右侧「评论」按钮打开，只读 -->
      <Teleport to="body">
        <div
          v-if="commentsOpen"
          class="pxv-comments-modal"
          :style="loadingStyle"
          role="dialog"
          aria-modal="true"
          aria-label="作品评论"
          @click.self="closeComments"
        >
          <div class="pxv-comments-modal-panel">
            <button
              ref="commentsCloseRef"
              class="pxv-detail-close pxv-comments-modal-close"
              type="button"
              aria-label="关闭评论区"
              title="关闭（Esc）"
              @click="closeComments"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M6.5 6.5 17.5 17.5" />
                <path d="M17.5 6.5 6.5 17.5" />
              </svg>
            </button>
            <div class="pxv-comments-modal-body">
              <PixivComments
                :illust-id="illust ? illust.id : ''"
                @open-user="emit('open-user', $event)"
              />
            </div>
          </div>
        </div>
      </Teleport>
    </div>
  </Teleport>
</template>
