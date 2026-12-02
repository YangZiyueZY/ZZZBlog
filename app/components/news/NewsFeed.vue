<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { defaultVendorKey, formatUpdated, loadGameNews, loadNews, saveNewsCache } from '../../lib/gamenews'
import type { GameNews, NewsData } from '../../lib/gamenews'
import { useCardMasonry } from '../../composables/useCardMasonry'
import { useImageCdn, type ImageCdnKey } from '../../lib/imageCdn'
import PublisherTabs from './PublisherTabs.vue'
import GameCard from './GameCard.vue'

const data = ref<NewsData | null>(null)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const errorMessage = ref('')
const activeVendor = ref('')
const refreshing = ref(false)

/** 已经拉过完整动态的游戏，避免重复请求 */
const loadedNews = new Set<string>()

/** 默认厂商：米哈游；可通过 #publisher=xxx 指定 */
const DEFAULT_VENDOR = 'mihoyo'
const HASH_PATTERN = /(?:^|[#&])publisher=([\w-]+)/

const readHashVendor = (): string => {
  if (typeof window === 'undefined') return ''
  const match = window.location.hash.match(HASH_PATTERN)
  return match ? decodeURIComponent(match[1]) : ''
}

const preferredVendor = ref(readHashVendor())

/** 切换厂商时把 #publisher=xxx 写进地址栏（replaceState，不产生历史记录） */
const syncHash = (key: string) => {
  if (typeof window === 'undefined' || !key) return
  const url = new URL(window.location.href)
  url.hash = `publisher=${key}`
  window.history.replaceState(window.history.state, '', url)
}

/** 决定要展示哪个厂商：地址栏指定 > 米哈游 > 最新动态所属厂商 */
function pickVendor(next: NewsData): string {
  const exists = (key: string) => next.vendors.some((vendor) => vendor.key === key)
  for (const key of [preferredVendor.value, DEFAULT_VENDOR]) {
    if (key && exists(key)) return key
  }
  return defaultVendorKey(next)
}

const vendors = computed(() => data.value?.vendors ?? [])
const active = computed(() => vendors.value.find((group) => group.key === activeVendor.value) ?? null)
const updated = computed(() => (data.value ? formatUpdated(data.value.generatedAt) : ''))

/** 瀑布流：卡片高度不一致时不留空白 */
const gridRef = ref<HTMLElement | null>(null)
useCardMasonry(gridRef, active)

/** 图床：图片与资讯接口共用，默认哔33，可切其它镜像或直连 */
const { cdn: imageCdn, options: cdnOptions, setCdn } = useImageCdn()
const cdnOpen = ref(false)
const cdnRef = ref<HTMLElement | null>(null)
const cdnButtonRef = ref<HTMLButtonElement | null>(null)
const cdnMenuRef = ref<HTMLElement | null>(null)
const cdnMenuStyle = ref<Record<string, string>>({})
const currentCdnLabel = computed(() => cdnOptions.find((option) => option.key === imageCdn.value)?.label ?? '')

const chooseCdn = (key: ImageCdnKey) => {
  setCdn(key)
  cdnOpen.value = false
}

/**
 * 菜单用 fixed 定位并夹在视口内：
 * 按钮在工具栏左右位置会随屏宽变化，纯 CSS 的 left/right 锚定会溢出屏幕。
 */
const positionCdnMenu = () => {
  const button = cdnButtonRef.value
  if (!button || typeof window === 'undefined') return
  const rect = button.getBoundingClientRect()
  const width = Math.min(200, window.innerWidth - 24)
  // 与 interk 的下拉一致：菜单右边缘对齐按钮右边缘，再夹进视口
  const left = Math.min(
    Math.max(12, rect.right - width),
    Math.max(12, window.innerWidth - width - 12),
  )
  const menu = cdnMenuRef.value
  const height = menu?.offsetHeight ?? 0
  let top = rect.bottom + 6
  if (height && top + height > window.innerHeight - 12) {
    top = Math.max(12, rect.top - height - 6)
  }
  cdnMenuStyle.value = { left: `${left}px`, top: `${top}px`, width: `${width}px` }
}

const toggleCdn = async () => {
  if (cdnOpen.value) {
    cdnOpen.value = false
    return
  }
  cdnOpen.value = true
  await nextTick()
  positionCdnMenu()
}

/** 页面滚动 / 尺寸变化时关闭，避免菜单和按钮脱节 */
const onScrollClose = (event: Event) => {
  if (!cdnOpen.value) return
  const target = event.target as Node | null
  if (target && cdnMenuRef.value?.contains(target)) return
  cdnOpen.value = false
}
const onResizeClose = () => {
  if (cdnOpen.value) cdnOpen.value = false
}

const onDocumentClick = (event: MouseEvent) => {
  if (!cdnOpen.value) return
  const node = event.target as Node
  if (cdnRef.value?.contains(node)) return
  cdnOpen.value = false
}
const onDocumentKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') cdnOpen.value = false
}

/** 把单款游戏的完整动态合并回当前数据 */
function applyGameNews(gameKey: string, news: GameNews[]) {
  if (!data.value) return
  data.value = {
    ...data.value,
    vendors: data.value.vendors.map((vendor) => ({
      ...vendor,
      games: vendor.games.map((game) => (game.key === gameKey ? { ...game, news } : game)),
    })),
  }
}

/** 切到某厂商时，按需补齐该厂商各游戏的完整动态（games/<key>/news.json） */
async function hydrateVendor(vendorKey: string) {
  const vendor = vendors.value.find((group) => group.key === vendorKey)
  if (!vendor) return

  let fetched = false
  await Promise.all(vendor.games.map(async (game) => {
    if (loadedNews.has(game.key)) return
    loadedNews.add(game.key)
    try {
      const news = await loadGameNews(game.key)
      if (news.length) {
        applyGameNews(game.key, news)
        fetched = true
      }
    } catch {
      loadedNews.delete(game.key)
    }
  }))

  // 补全后的完整列表写回缓存：没到 18 小时的下次打开直接命中，不再单独请求
  if (fetched && data.value) saveNewsCache(data.value, [...loadedNews])
}

async function load(force = false) {
  if (force) {
    refreshing.value = true
    // 强制刷新连每款游戏的完整动态一起重拉，否则卡片里的列表还是上次那份
    loadedNews.clear()
  } else {
    status.value = 'loading'
  }

  try {
    const result = await loadNews({ force })
    data.value = result.data
    // 缓存里已经补全过完整动态的游戏，不再单独拉 games/<key>/news.json
    for (const key of result.hydrated) loadedNews.add(key)
    if (!result.data.vendors.some((group) => group.key === activeVendor.value)) {
      activeVendor.value = pickVendor(result.data)
    }
    status.value = 'ready'
    void hydrateVendor(activeVendor.value)
  } catch (error) {
    errorMessage.value = (error as Error).message
    status.value = data.value ? 'ready' : 'error'
  } finally {
    refreshing.value = false
  }
}

watch(activeVendor, (key) => {
  if (!key) return
  syncHash(key)
  void hydrateVendor(key)
})

/** 换图床 = 换数据源：信息流和每款游戏的动态都要从新 CDN 重拉 */
watch(imageCdn, () => {
  loadedNews.clear()
  void load(true)
})

/** 手动改地址栏 hash 时同步切换厂商 */
const onHashChange = () => {
  const key = readHashVendor()
  if (!key) return
  preferredVendor.value = key
  if (vendors.value.some((vendor) => vendor.key === key)) activeVendor.value = key
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
  window.addEventListener('hashchange', onHashChange)
  window.addEventListener('scroll', onScrollClose, true)
  window.addEventListener('resize', onResizeClose)
  void load()
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
  window.removeEventListener('hashchange', onHashChange)
  window.removeEventListener('scroll', onScrollClose, true)
  window.removeEventListener('resize', onResizeClose)
})
</script>

<template>
  <div class="news-panel">
    <div class="news-toolbar">
      <span class="news-stat">
        <template v-if="data">{{ data.gameCount }} 款游戏 · {{ data.newsCount }} 条动态 · 更新于 {{ updated }}</template>
        <template v-else>正在汇总厂商动态…</template>
      </span>
      <div class="news-tools">
        <div ref="cdnRef" class="news-cdn">
          <div class="news-cdn-track">
            <button
              ref="cdnButtonRef"
              class="news-cdn-button"
              type="button"
              :aria-expanded="cdnOpen"
              aria-haspopup="menu"
              :aria-label="`数据源：${currentCdnLabel}`"
              title="图片与资讯接口都走这个 CDN"
              @click="toggleCdn"
            >
              <span class="news-cdn-value">{{ currentCdnLabel }}</span>
              <svg
                class="news-cdn-chevron"
                :class="{ 'is-open': cdnOpen }"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>

          <ul v-if="cdnOpen" ref="cdnMenuRef" class="news-cdn-menu" role="menu" aria-label="数据源（图床）" :style="cdnMenuStyle">
            <li v-for="option in cdnOptions" :key="option.key">
              <button
                type="button"
                role="menuitemradio"
                :aria-checked="option.key === imageCdn"
                class="news-cdn-option"
                :class="{ 'is-active': option.key === imageCdn }"
                :title="option.hint"
                @click="chooseCdn(option.key)"
              >
                {{ option.label }}
              </button>
            </li>
          </ul>
        </div>

        <button
          class="news-refresh"
          :class="{ 'is-spinning': refreshing }"
          type="button"
          :disabled="refreshing"
          @click="load(true)"
        >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20 11a8 8 0 1 0-2.3 6.3"></path>
          <path d="M20 4v7h-7"></path>
        </svg>
          {{ refreshing ? '刷新中' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="data?.stale" class="news-notice">
      接口暂时不可用，当前展示的是上次缓存的数据（{{ updated }}）。
    </div>

    <div v-if="status === 'loading'" class="news-skeleton" aria-busy="true" aria-label="资讯加载中">
      <div v-for="index in 4" :key="index" class="news-skeleton-card">
        <div class="news-skeleton-head"></div>
        <div class="news-skeleton-line news-skeleton-line--title"></div>
        <div class="news-skeleton-line"></div>
        <div class="news-skeleton-line"></div>
        <div class="news-skeleton-line news-skeleton-line--short"></div>
      </div>
    </div>

    <div v-else-if="status === 'error'" class="news-state" role="alert">
      <p class="news-state-title">资讯加载失败</p>
      <p class="news-state-desc">{{ errorMessage }}</p>
      <button type="button" @click="load(true)">重试</button>
    </div>

    <template v-else-if="data && vendors.length">
      <PublisherTabs v-model="activeVendor" :groups="vendors" />

      <div
        v-if="active"
        :id="`news-panel-${active.key}`"
        class="news-list"
        role="tabpanel"
        :aria-labelledby="`news-vendor-${active.key}`"
      >
        <div v-if="active.games.length" ref="gridRef" class="game-grid">
          <GameCard v-for="game in active.games" :key="game.key" :game="game" data-masonry-item />
        </div>

        <div v-else class="news-state">
          <p class="news-state-title">{{ active.name }} 暂未收录游戏</p>
          <p class="news-state-desc">换一个厂商看看？</p>
        </div>
      </div>
    </template>

    <div v-else class="news-state">
      <p class="news-state-title">暂无数据</p>
      <p class="news-state-desc">接口返回了空列表，稍后再来看看。</p>
    </div>
  </div>
</template>
