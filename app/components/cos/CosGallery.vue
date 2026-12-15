<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  COS_API_BASE,
  CosApiError,
  cosFilterKey,
  cosGameEntries,
  coverOf,
  defaultCosFilter,
  isVideoPost,
  loadCosFeed,
  loadCosMeta,
  loadCosPostVideo,
  normalizeCosKeywords,
  readCosFeedCache,
  writeCosFeedCache,
} from '../../lib/cosgallery'
import type {
  CosFeed,
  CosFilterState,
  CosMeta,
  CosPost,
  CosViewerItem,
} from '../../../src/types/cosgallery'
import { useCardMasonry } from '../../composables/useCardMasonry'
import { getOffsetTop, getScrollTop, scrollToY } from '../../lib/scroll'
import {
  cosFavoriteCount,
  listCosFavorites,
  loadCosFavorites,
} from '../../lib/cosFavorites'
import { cosToast, showCosToast } from '../../lib/cosToast'
import CosCard from './CosCard.vue'
import CosFavorites from './CosFavorites.vue'
import CosFilters from './CosFilters.vue'
import CosLightbox from './CosLightbox.vue'

/**
 * Cos 画廊面板（娱乐页第三页签，由页面 defineAsyncComponent 懒加载）。
 *
 * 状态机：meta → 解析筛选（URL ?game=&source= 优先）→ 首屏 feed → 瀑布流翻页。
 * 首屏命中 localStorage 时先渲染再后台刷新；翻页靠 IntersectionObserver，
 * 失败熔断后只留「加载更多」按钮；429 按 Retry-After 倒计时到点自动重试。
 */

const meta = ref<CosMeta | null>(null)
const filter = ref<CosFilterState>({ provider: '', game: '', source: '' })
const posts = ref<CosPost[]>([])

/* ===== 搜索词 / 二步筛选关键词 ===== */
/** 搜索输入框草稿（未提交） */
const searchDraft = ref('')
/** 已生效的搜索词：仅 source=search 时随请求发送 */
const searchKeyword = ref('')
/** 二步筛选输入框草稿 */
const filterDraft = ref('')
/** 已生效的二步筛选关键词（AND；作为 keywords 交给服务端） */
const filterKeywords = ref<string[]>([])
const isSearch = computed(() => filter.value.source === 'search')
const filterActive = computed(() => filterKeywords.value.length > 0)
/** 选了搜索源但还没填关键词：不发请求 */
const searchHint = computed(() => isSearch.value && !searchKeyword.value.trim())

function currentKeyword(): string {
  return isSearch.value ? searchKeyword.value.trim() : ''
}

function currentKeywords(): string[] | undefined {
  return filterKeywords.value.length ? filterKeywords.value.slice() : undefined
}
const cursor = ref<string | null>(null)
const hasMore = ref(false)
const fetchedAt = ref('')

const status = ref<'loading' | 'ready' | 'error'>('loading')
const refreshing = ref(false)
const loadingMore = ref(false)
/** 翻页失败熔断：不再自动加载，只留按钮 */
const fuse = ref(false)
/** 429 倒计时（秒），> 0 时暂停一切自动请求 */
const countdown = ref(0)
const failure = ref<{ message: string; requestId: string } | null>(null)

const rootRef = ref<HTMLElement | null>(null)
const gridRef = ref<HTMLElement | null>(null)
const sentinelRef = ref<HTMLElement | null>(null)

/** 当前视图：画廊（默认）/ 我的收藏（?view=favorites 深链） */
const view = ref<'gallery' | 'favorites'>('gallery')

/**
 * 灯箱：null = 关闭。items 统一成 CosViewerItem[]（灯箱不再认识 CosPost）：
 * 画廊按「当前帖子的 images / 封面」构造，收藏按「全部收藏记录」构造，
 * 下标始终指向同一份顺序（收藏页用 listCosFavorites() 的同一顺序渲染）。
 */
const viewer = ref<{ items: CosViewerItem[]; index: number } | null>(null)

/** provider.id → 展示名：收藏页与灯箱共用，meta 还没回来时为空，调用方回退到 id */
const providerNames = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const provider of meta.value?.providers ?? []) map[provider.id] = provider.name
  return map
})

const labelOf = (providerId: string) => providerNames.value[providerId] || providerId

/** 画廊条目：与 CosCard 同一套取图规则（images 里 url 非空的项，退到封面） */
function galleryItems(post: CosPost): CosViewerItem[] {
  const raw = Array.isArray(post.images) ? post.images : []
  const images = raw.filter((image) => Boolean(image.url && image.url.trim()))
  const cover = coverOf(post)
  const list = images.length ? images : cover ? [{ url: cover, width: null, height: null }] : []
  return list.map((image) => ({
    url: image.url,
    width: image.width,
    height: image.height,
    title: post.title,
    author: post.author,
    post_id: post.post_id,
    post_url: post.post_url,
    provider: post.provider,
    providerName: labelOf(post.provider),
    game: gameName.value,
    video: post.video ?? null,
  }))
}

/** 收藏条目：顺序与 CosFavorites 渲染的一致（listCosFavorites 已按收藏时间倒序） */
function favoriteItems(): CosViewerItem[] {
  return listCosFavorites().map((record) => ({
    url: record.url,
    width: record.width ?? null,
    height: record.height ?? null,
    title: record.title,
    author: record.author,
    post_id: record.post_id,
    post_url: record.post_url,
    provider: record.provider,
    providerName: labelOf(record.provider),
    game: record.game,
  }))
}

const clampIndex = (index: number, total: number) =>
  Math.min(Math.max(Number.isFinite(index) ? Math.round(index) : 0, 0), total - 1)

/* 视频帖：列表只有封面，播放直链要单独请求详情；并发点击只保留第一次 */
const openingVideo = ref('')
let videoController: AbortController | null = null

/** 卡片图块点击 / 回车：视频帖先解析直链，图文帖直接开灯箱 */
async function onOpenImage(payload: { post: CosPost; index: number }) {
  const items = galleryItems(payload.post)
  if (!items.length) return
  const index = clampIndex(payload.index, items.length)

  if (!isVideoPost(payload.post)) {
    viewer.value = { items, index }
    return
  }

  const key = `${payload.post.provider}:${payload.post.post_id}`
  if (openingVideo.value) return
  openingVideo.value = key
  videoController?.abort()
  videoController = new AbortController()
  showCosToast('正在解析视频…')

  try {
    const detailVideo = await loadCosPostVideo(
      payload.post.provider,
      payload.post.post_id,
      videoController.signal,
    )
    const feedVideo = payload.post.video
    const merged = detailVideo
      ? {
          ...feedVideo,
          ...detailVideo,
          cover: detailVideo.cover || feedVideo?.cover || payload.post.cover,
        }
      : feedVideo
    items[0] = { ...items[0], video: merged ?? null }
    viewer.value = { items, index: 0 }
    if (!merged || !merged.url) {
      showCosToast('视频直链暂未解析出来，可点「原帖」查看', 'error')
    }
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') return
    // 解析失败仍开灯箱：用封面图兜底，并提示去原帖
    viewer.value = { items, index: 0 }
    showCosToast('视频解析失败，可点「原帖」查看', 'error')
  } finally {
    openingVideo.value = ''
  }
}

function closeViewer() {
  videoController?.abort()
  videoController = null
  viewer.value = null
}

/** 收藏页点图块：下标对应收藏列表顺序 */
function onOpenFavorite(payload: { index: number }) {
  const items = favoriteItems()
  if (!items.length) return
  viewer.value = { items, index: clampIndex(payload.index, items.length) }
}

/** 收藏视图开着灯箱时取消收藏：items 重建，下标夹回合法区间，全删完就关灯箱 */
watch(cosFavoriteCount, () => {
  if (!viewer.value || view.value !== 'favorites') return
  const items = favoriteItems()
  if (!items.length) {
    viewer.value = null
    return
  }
  viewer.value = { items, index: Math.min(viewer.value.index, items.length - 1) }
})

/** 去重键：翻页游标可能重叠，按 provider:post_id 只留第一次出现 */
const seen = new Set<string>()

/** 瀑布流：卡片高度不一致时不留空白（卡片节点带 data-masonry-item） */
const masonry = useCardMasonry(gridRef, posts)

const entries = computed(() => (meta.value ? cosGameEntries(meta.value) : []))
const providerName = computed(
  () => meta.value?.providers.find((provider) => provider.id === filter.value.provider)?.name ?? '',
)
const gameName = computed(() => filter.value.game)
const sourceLabel = computed(() => {
  const entry = entries.value.find(
    (item) => item.provider.id === filter.value.provider && item.game.id === filter.value.game,
  )
  return entry?.game.sources.find((source) => source.id === filter.value.source)?.label ?? ''
})
const updatedAt = computed(() => {
  if (!fetchedAt.value) return ''
  const date = new Date(fetchedAt.value)
  if (Number.isNaN(date.getTime())) return ''
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
})
const summary = computed(() => {
  if (!posts.value.length) return ''
  const parts = [providerName.value, gameName.value, sourceLabel.value].filter(Boolean)
  if (isSearch.value && searchKeyword.value.trim()) parts.push(`搜索「${searchKeyword.value.trim()}」`)
  if (filterActive.value) parts.push(`筛选 ${filterKeywords.value.length} 词`)
  return `共 ${posts.value.length} 帖 · ${parts.join('/')}`
})
/** 工具条文案：收藏视图报收藏数；画廊视图有数据报数，没数据说明当前处于哪个阶段 */
const statText = computed(() => {
  if (view.value === 'favorites') return `共 ${cosFavoriteCount.value} 张收藏`
  if (summary.value) return updatedAt.value ? `${summary.value} · 更新于 ${updatedAt.value}` : summary.value
  if (searchHint.value) return '输入关键词开始搜索 Cos 作品'
  if (status.value === 'error') return '画廊加载失败'
  if (status.value === 'ready' && filterActive.value) return '没有符合关键词的帖子'
  if (status.value === 'ready' && isSearch.value) return '没有搜到相关作品'
  if (status.value === 'ready') return '这家厂商暂时没有作品'
  return '正在连接 CosGallery…'
})

/* ===== 请求控制 ===== */
let token = 0
let controller: AbortController | null = null
let countdownTimer: number | null = null
let retryAction: (() => void) | null = null
let observer: IntersectionObserver | null = null

const isAbort = (error: unknown) => (error as Error | null)?.name === 'AbortError'

function resetFeed() {
  posts.value = []
  seen.clear()
  cursor.value = null
  hasMore.value = false
  fuse.value = false
}

/** 合并一页数据：去重后追加，并同步游标 / 是否还有下一页 */
function applyFeed(feed: CosFeed, reset = false) {
  if (reset) resetFeed()
  const added: CosPost[] = []
  for (const post of feed.posts ?? []) {
    const key = `${post.provider}:${post.post_id}`
    if (seen.has(key)) continue
    seen.add(key)
    added.push(post)
  }
  if (added.length) posts.value = [...posts.value, ...added]
  cursor.value = feed.next_cursor ?? null
  hasMore.value = Boolean(feed.has_more && feed.next_cursor)
  fetchedAt.value = feed.fetched_at ?? ''
}

function stopCountdown() {
  if (countdownTimer !== null) {
    window.clearInterval(countdownTimer)
    countdownTimer = null
  }
  countdown.value = 0
  retryAction = null
}

/** 429：Retry-After 倒计时（最多 60s），到点清掉熔断并重试一次 */
function startCountdown(seconds: number, retry: () => void) {
  stopCountdown()
  retryAction = retry
  countdown.value = Math.max(1, Math.min(60, Math.round(seconds) || 30))
  countdownTimer = window.setInterval(() => {
    countdown.value = Math.max(0, countdown.value - 1)
    if (countdown.value > 0) return
    // 先取回待重试动作，再收尾倒计时（stopCountdown 会清掉 retryAction）
    const action = retryAction
    stopCountdown()
    fuse.value = false
    action?.()
  }, 1000)
}

function fail(error: unknown, retry: () => void) {
  const apiError = error instanceof CosApiError ? error : null
  failure.value = {
    message: apiError?.display ?? (error instanceof Error ? error.message : '请求失败，请稍后重试'),
    requestId: apiError?.requestId ?? '',
  }
  fuse.value = true
  // 已有卡片（缓存 / 上一页）就保留，只在顶部挂一条提示
  status.value = posts.value.length ? 'ready' : 'error'
  if (apiError && (apiError.status === 429 || apiError.retryAfter > 0)) {
    startCountdown(apiError.retryAfter || 30, retry)
  }
}

/** 首屏 / 切换筛选 / 刷新：重置游标后拉第一页 */
async function loadFirst(options: { refresh?: boolean; cache?: boolean } = {}) {
  const current = ++token
  controller?.abort()
  const ctrl = new AbortController()
  controller = ctrl
  stopCountdown()
  failure.value = null

  // 选了搜索源但没填关键词：不发请求，清掉旧结果并展示提示
  if (searchHint.value) {
    resetFeed()
    status.value = 'ready'
    refreshing.value = false
    return
  }

  const keyword = currentKeyword()
  const keywords = currentKeywords()
  const key = cosFilterKey(filter.value, { keyword, keywords })
  /** 这次首屏是不是先用本地缓存画的（决定要不要回写缓存） */
  let paintedFromCache = false
  let cached: CosFeed | null = null

  if (options.refresh) {
    // 刷新：保留现有卡片直到新数据回来，避免闪一下骨架
    refreshing.value = true
    if (!posts.value.length) status.value = 'loading'
  } else {
    cached = options.cache === false ? null : readCosFeedCache(key)
    if (cached) {
      applyFeed(cached, true)
      status.value = 'ready'
      paintedFromCache = true
    } else {
      resetFeed()
      status.value = 'loading'
    }
  }

  try {
    const feed = await loadCosFeed({
      provider: filter.value.provider,
      game: filter.value.game,
      source: filter.value.source,
      keyword,
      keywords,
      cursor: null,
      refresh: options.refresh,
      signal: ctrl.signal,
    })
    if (current !== token) return
    applyFeed(feed, true)
    // 数据层命中本地缓存时会把同一份快照原样返回；此时再写回会把缓存时间戳
    // 一直续命、永远等不到过期刷新，所以只有拿到「新快照」才回写
    if (!paintedFromCache || feed.fetched_at !== cached?.fetched_at) {
      writeCosFeedCache(key, feed)
    }
    status.value = 'ready'
  } catch (error) {
    if (current !== token || isAbort(error)) return
    fail(error, () => void loadFirst({ refresh: options.refresh }))
  } finally {
    if (current === token) refreshing.value = false
  }
}

/** 下一页：并发锁 + 熔断 + 倒计时保护 */
async function loadMore() {
  if (!hasMore.value || !cursor.value) return
  if (loadingMore.value || refreshing.value || fuse.value || countdown.value > 0) return
  if (status.value !== 'ready' || searchHint.value) return

  const current = token
  loadingMore.value = true
  try {
    const feed = await loadCosFeed({
      provider: filter.value.provider,
      game: filter.value.game,
      source: filter.value.source,
      keyword: currentKeyword(),
      keywords: currentKeywords(),
      cursor: cursor.value,
      signal: controller?.signal,
    })
    if (current !== token) return
    applyFeed(feed)
  } catch (error) {
    if (current !== token || isAbort(error)) return
    fail(error, () => void loadMore())
  } finally {
    loadingMore.value = false
  }
}

function refresh() {
  if (refreshing.value) return
  // 失败重试不要带 refresh=1：绕过服务端缓存会让慢查询（搜索）更容易超时/被重置；
  // 只有用户主动「刷新」已有内容时才强制回源。
  if (status.value === 'error') {
    void loadFirst({ cache: false })
    return
  }
  void loadFirst({ refresh: true })
}

function ensureObserver() {
  if (observer || typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver(
    (records) => {
      if (records.some((record) => record.isIntersecting)) void loadMore()
    },
    { rootMargin: '400px' },
  )
}

// 哨兵只在「还有下一页」时渲染，出现 / 消失时重新挂观察
watch(sentinelRef, (element) => {
  ensureObserver()
  observer?.disconnect()
  if (element) observer?.observe(element)
}, { flush: 'post' })

/* ===== 筛选 ↔ URL ===== */
function readQuery() {
  if (typeof window === 'undefined') return { game: '', source: '', provider: '', keyword: '', keywords: '' }
  const params = new URLSearchParams(window.location.search)
  return {
    game: (params.get('game') ?? '').trim(),
    source: (params.get('source') ?? '').trim(),
    provider: (params.get('provider') ?? '').trim(),
    keyword: (params.get('keyword') ?? '').trim(),
    keywords: (params.get('keywords') ?? '').trim(),
  }
}

/** 默认筛选（米游社/原神/热门），但 URL 里的 ?game= ?source= 优先 */
function resolveFilter(result: CosMeta): CosFilterState {
  const all = cosGameEntries(result)
  const base = defaultCosFilter(result)
  if (!all.length) return { provider: '', game: '', source: '' }

  const wanted = readQuery()
  if (!wanted.game) return base

  const matches = all.filter(
    (entry) =>
      entry.game.id === wanted.game
      || entry.game.name === wanted.game
      || Boolean(entry.game.aliases?.includes(wanted.game)),
  )
  const entry = matches.find((item) => !wanted.provider || item.provider.id === wanted.provider) ?? matches[0]
  if (!entry) return base

  // 五家均支持 search：URL 显式带 source=search，或只带 keyword 时优先落到 search
  const sources = entry.game.sources
  const wantedSource = wanted.source || (wanted.keyword && sources.some((item) => item.id === 'search') ? 'search' : '')
  const source = sources.find((item) => item.id === wantedSource)
    ?? sources.find((item) => item.id === base.source)
    ?? sources.find((item) => item.id !== 'search')
    ?? sources[0]
  return { provider: entry.provider.id, game: entry.game.id, source: source?.id ?? '' }
}

/** 筛选变化写回地址栏：replaceState 保留 ?tab= 等其它参数，不产生历史记录 */
function syncQuery() {
  if (typeof window === 'undefined' || !filter.value.game) return
  const url = new URL(window.location.href)
  if (filter.value.game) url.searchParams.set('game', filter.value.game)
  if (filter.value.source) url.searchParams.set('source', filter.value.source)
  else url.searchParams.delete('source')
  // 搜索词只在搜索源下保留；二步筛选关键词逗号连接（深链可复原）
  const word = isSearch.value ? searchKeyword.value.trim() : ''
  if (word) url.searchParams.set('keyword', word)
  else url.searchParams.delete('keyword')
  if (filterKeywords.value.length) url.searchParams.set('keywords', filterKeywords.value.join(','))
  else url.searchParams.delete('keywords')
  window.history.replaceState(window.history.state, '', url)
}

/** 视图写回地址栏：只动 view，保留 ?tab= / ?game= / ?source=，不产生历史记录 */
function syncView() {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (view.value === 'favorites') url.searchParams.set('view', 'favorites')
  else url.searchParams.delete('view')
  window.history.replaceState(window.history.state, '', url)
}

/** 从地址栏读初始视图（SSR 预渲染没有 query，恒为 gallery，避免 hydration 不一致） */
function readViewParam(): 'gallery' | 'favorites' {
  if (typeof window === 'undefined') return 'gallery'
  return new URLSearchParams(window.location.search).get('view') === 'favorites' ? 'favorites' : 'gallery'
}

/** 切换「画廊 / 收藏」：同步 URL、回到面板顶部、进收藏前确保读盘完成 */
function switchView(next: 'gallery' | 'favorites') {
  if (view.value === next) return
  view.value = next
  syncView()
  scrollToPanel()
  if (next === 'favorites') {
    void loadCosFavorites().catch(() => {})
    return
  }
  // 回到画廊：网格节点是 v-if 重建的，内联 gridRowEnd 已丢失，必须重新量一次
  void masonry.relayout()
}

/** 切筛选回到面板顶部（面板已在视口上方时才滚动） */
function scrollToPanel() {
  const element = rootRef.value
  if (!element) return
  // 站点滚动发生在 #app-scroll 容器上（window 不滚动），必须走 lib/scroll 的封装
  const top = Math.max(0, getOffsetTop(element) - 96)
  if (getScrollTop() > top) scrollToY(top, true)
}

/* ===== 搜索 / 二步筛选动作 ===== */
/** 提交搜索（仅 source=search）：空词不发请求，由 loadFirst 展示提示 */
function submitSearch() {
  if (!isSearch.value) return
  searchKeyword.value = searchDraft.value.trim()
  syncQuery()
  scrollToPanel()
  void loadFirst({ cache: true })
}

function clearSearch() {
  searchDraft.value = ''
  if (!searchKeyword.value) return
  searchKeyword.value = ''
  syncQuery()
  scrollToPanel()
  void loadFirst({ cache: true })
}

/** 添加二步筛选关键词（支持逗号 / 中文逗号一次拆多个）：有新增才重新请求 */
function addFilterKeyword(raw: string): string[] {
  const added: string[] = []
  const seen = new Set(filterKeywords.value.map((item) => item.toLowerCase()))
  for (const word of normalizeCosKeywords(raw)) {
    const lower = word.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    added.push(word)
  }
  if (!added.length) return []
  filterKeywords.value = [...filterKeywords.value, ...added]
  syncQuery()
  scrollToPanel()
  void loadFirst({ cache: true })
  return added
}

function submitFilter() {
  const added = addFilterKeyword(filterDraft.value)
  if (added.length) filterDraft.value = ''
}

function removeFilterKeyword(word: string) {
  const target = normalizeCosKeywords(word)[0]?.toLowerCase() ?? ''
  if (!target) return
  const next = filterKeywords.value.filter((item) => item.toLowerCase() !== target)
  if (next.length === filterKeywords.value.length) return
  filterKeywords.value = next
  syncQuery()
  scrollToPanel()
  void loadFirst({ cache: true })
}

function clearFilterKeywords() {
  filterDraft.value = ''
  if (!filterKeywords.value.length) return
  filterKeywords.value = []
  syncQuery()
  scrollToPanel()
  void loadFirst({ cache: true })
}

/** 点卡片标签：加入二步筛选 */
function onTag(name: string) {
  addFilterKeyword(name)
}

function onFilterChange(next: CosFilterState) {
  const prev = filter.value
  if (cosFilterKey(next) === cosFilterKey(prev)) return
  const changed = next.provider !== prev.provider || next.game !== prev.game || next.source !== prev.source
  filter.value = next
  if (changed) {
    // 切数据源 / 游戏 / 榜单：清掉搜索词与二步筛选（与上游一致），旧游标随 watch 重置
    searchDraft.value = ''
    searchKeyword.value = ''
    filterDraft.value = ''
    filterKeywords.value = []
  }
}

watch(() => cosFilterKey(filter.value), () => {
  if (!filter.value.game) return
  syncQuery()
  scrollToPanel()
  void loadFirst({ cache: true })
})

/* ===== 启动 ===== */
async function boot() {
  try {
    const result = await loadCosMeta()
    meta.value = result
    const resolved = resolveFilter(result)
    if (!resolved.game) {
      // meta 里一款游戏都没有：直接空态，不发 feed 请求
      status.value = 'ready'
      return
    }
    filter.value = resolved
    // 深链复原搜索词 / 二步筛选关键词
    const query = readQuery()
    filterKeywords.value = normalizeCosKeywords(query.keywords)
    if (resolved.source === 'search' && query.keyword) {
      searchDraft.value = query.keyword
      searchKeyword.value = query.keyword
    } else {
      searchDraft.value = ''
      searchKeyword.value = ''
    }
  } catch (error) {
    fail(error, () => void boot())
    status.value = 'error'
  }
}

onMounted(() => {
  // 视图从 URL 初始化（挂在 onMounted 里，预渲染产物永远是画廊视图，不会 hydration 打架）
  view.value = readViewParam()
  void boot()
  // 收藏读盘幂等（内部自带 promise 缓存），失败已在 lib 里收敛成空列表，这里再兜一层
  void loadCosFavorites().catch(() => {})
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  controller?.abort()
  controller = null
  stopCountdown()
})
</script>

<template>
  <div ref="rootRef" class="cos-panel">
    <div class="cos-toolbar">
      <span class="cos-stat">{{ statText }}</span>
      <div class="cos-tools">
        <div class="cos-views" role="group" aria-label="画廊视图">
          <button
            type="button"
            class="cos-view"
            :class="{ 'is-active': view === 'gallery' }"
            :aria-pressed="view === 'gallery'"
            @click="switchView('gallery')"
          >画廊</button>
          <button
            type="button"
            class="cos-view"
            :class="{ 'is-active': view === 'favorites' }"
            :aria-pressed="view === 'favorites'"
            :title="`本机已收藏 ${cosFavoriteCount} 张图（IndexedDB）`"
            @click="switchView('favorites')"
          >收藏<span v-if="cosFavoriteCount > 0" class="cos-view-count">{{ cosFavoriteCount }}</span></button>
        </div>
        <button
          v-if="view === 'gallery'"
          class="cos-refresh"
          :class="{ 'is-spinning': refreshing }"
          type="button"
          :disabled="refreshing"
          @click="refresh"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2.3 6.3"></path>
            <path d="M20 4v7h-7"></path>
          </svg>
          {{ refreshing ? '刷新中' : '刷新' }}
        </button>
      </div>
    </div>

    <template v-if="view === 'gallery'">
      <CosFilters
        v-if="entries.length"
        :entries="entries"
        :filter="filter"
        @update:filter="onFilterChange"
      />

      <!-- 搜索源（source=search）专属：五家社区都支持，未填关键词时不发请求 -->
      <form v-if="isSearch" class="cos-search-row" role="search" @submit.prevent="submitSearch">
        <svg class="cos-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.2" />
          <path d="M15.2 15.2 20 20" />
        </svg>
        <input
          v-model="searchDraft"
          class="cos-search-input"
          type="search"
          placeholder="输入关键词后回车搜索 Cos 作品…"
          aria-label="搜索关键词"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="search"
        />
        <button type="submit" class="cos-search-btn" :disabled="!searchDraft.trim()">搜索</button>
        <button v-if="searchKeyword || searchDraft" type="button" class="cos-search-clear" @click="clearSearch">清空</button>
      </form>

      <!-- 二步筛选：关键词拼进上游搜索词，服务端按标题/正文/标签/作者 AND 校验 -->
      <div class="cos-kw-row" role="group" aria-label="二步筛选关键词">
        <span class="cos-kw-label" aria-hidden="true">// 筛选</span>
        <div class="cos-kw-main">
          <form class="cos-kw-form" @submit.prevent="submitFilter">
            <input
              v-model="filterDraft"
              class="cos-kw-input"
              type="text"
              placeholder="加关键词二次筛选（回车添加，可用逗号分隔多个）…"
              aria-label="二次筛选关键词"
              autocomplete="off"
              spellcheck="false"
              enterkeyhint="enter"
            />
            <button type="submit" class="cos-kw-btn" :disabled="!filterDraft.trim()">添加</button>
            <button
              type="button"
              class="cos-kw-btn"
              :disabled="!filterKeywords.length && !filterDraft"
              @click="clearFilterKeywords"
            >清除</button>
            <span class="cos-kw-count" :class="{ 'is-on': filterActive }">
              {{ filterActive ? `已筛选 · 本页 ${posts.length} 帖` : '未筛选' }}
            </span>
          </form>
          <ul v-if="filterKeywords.length" class="cos-kw-chips" aria-label="已选筛选关键词">
            <li v-for="word in filterKeywords" :key="word" class="cos-kw-chip">
              <span class="cos-kw-chip-text">#{{ word }}</span>
              <button
                type="button"
                class="cos-kw-chip-x"
                :aria-label="'移除筛选关键词 ' + word"
                @click="removeFilterKeyword(word)"
              >×</button>
            </li>
          </ul>
        </div>
      </div>

      <div v-if="countdown > 0" class="cos-notice cos-notice--wait" role="status">
        请求太频繁，{{ countdown }} 秒后自动重试…
      </div>
      <div v-else-if="failure && posts.length" class="cos-notice" role="status">
        {{ failure.message }}<template v-if="failure.requestId">（request_id {{ failure.requestId }}）</template>
      </div>

      <div v-if="status === 'loading'" class="cos-skeleton" aria-busy="true" aria-label="Cos 画廊加载中">
        <div v-for="index in 6" :key="index" class="cos-skeleton-card">
          <div class="cos-skeleton-cover"></div>
          <div class="cos-skeleton-line cos-skeleton-line--title"></div>
          <div class="cos-skeleton-line cos-skeleton-line--short"></div>
        </div>
      </div>

      <div v-else-if="status === 'error'" class="cos-state" role="alert">
        <p class="cos-state-title">Cos 画廊加载失败</p>
        <p class="cos-state-desc">{{ failure?.message }}</p>
        <p v-if="failure?.requestId" class="cos-state-meta">request_id {{ failure.requestId }}</p>
        <p class="cos-state-meta">接口 {{ COS_API_BASE }}</p>
        <button type="button" :disabled="countdown > 0" @click="refresh">
          {{ countdown > 0 ? `${countdown}s 后重试` : '重试' }}
        </button>
      </div>

      <template v-else-if="posts.length">
        <div ref="gridRef" class="cos-grid">
          <CosCard
            v-for="post in posts"
            :key="`${post.provider}:${post.post_id}`"
            :post="post"
            :provider-name="providerName"
            :game-name="gameName"
            data-masonry-item
            @open-image="onOpenImage"
            @tag="onTag"
          />
        </div>

        <div v-if="hasMore" ref="sentinelRef" class="cos-sentinel" aria-hidden="true"></div>

        <div v-if="loadingMore" class="cos-more" role="status">
          <span class="cos-more-anim" aria-hidden="true"><span class="cover-loading-anim"></span></span>
          <span>正在加载更多…</span>
        </div>

        <div v-else-if="hasMore" class="cos-loadmore">
          <button type="button" @click="loadMore">加载更多</button>
          <span v-if="fuse" class="cos-loadmore-hint">自动加载已暂停，点按钮继续</span>
        </div>

        <div v-else class="cos-end">
          <p class="cos-end-kicker">// END OF FEED</p>
          <p class="cos-end-desc">
            已展示 {{ posts.length }} 个帖子 ·
            <a :href="COS_API_BASE" target="_blank" rel="noopener noreferrer">去 CosGallery 看更多 ↗</a>
          </p>
        </div>
      </template>

      <div v-else-if="searchHint" class="cos-state">
        <p class="cos-state-title">输入关键词开始搜索</p>
        <p class="cos-state-desc">当前来源是「搜索」：在上方输入关键词后回车，五家社区的搜索都可用。</p>
      </div>

      <div v-else-if="filterActive" class="cos-state">
        <p class="cos-state-title">没有符合关键词的帖子</p>
        <p class="cos-state-desc">
          没有帖子同时命中全部关键词。可以删掉一个关键词，或清除筛选回到全部。
        </p>
        <div class="cos-state-actions">
          <button v-if="hasMore" type="button" :disabled="loadingMore" @click="loadMore">
            {{ loadingMore ? '加载中…' : '继续加载下一页' }}
          </button>
          <button type="button" @click="clearFilterKeywords">清除筛选</button>
        </div>
      </div>

      <div v-else-if="isSearch" class="cos-state">
        <p class="cos-state-title">没有搜到相关作品</p>
        <p class="cos-state-desc">换个关键词再试一次，或切换数据源 / 游戏看看。</p>
      </div>

      <div v-else class="cos-state">
        <p class="cos-state-title">这家厂商暂时没有作品</p>
        <p class="cos-state-desc">换一个游戏或来源看看？也欢迎稍后再来刷新一次。</p>
      </div>
    </template>

    <CosFavorites
      v-else
      :provider-names="providerNames"
      @open="onOpenFavorite"
      @switch-gallery="switchView('gallery')"
    />

    <CosLightbox
      v-if="viewer"
      :items="viewer.items"
      :index="viewer.index"
      @close="closeViewer"
      @update:index="viewer.index = $event"
    />

    <Transition name="cos-toast">
      <p
        v-if="cosToast"
        class="cos-toast"
        :class="`cos-toast--${cosToast.tone}`"
        role="status"
      >{{ cosToast.message }}</p>
    </Transition>
  </div>
</template>
