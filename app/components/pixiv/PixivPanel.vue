<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PixivIllust, PixivIllustPage } from '../../../src/types/pixiv'
import { normalizeIllustDetail, normalizeIllustPage } from '../../../src/types/pixiv'
import type { PixivRuntimeConfig } from '../../lib/pixiv'
import { loadPixivConfig, pixivJson, PixivApiError } from '../../lib/pixiv'
import { useCardMasonry } from '../../composables/useCardMasonry'
import { getOffsetTop, getScrollTop, scrollToY } from '../../lib/scroll'
import { cosToast, showCosToast } from '../../lib/cosToast'
import { isR18 } from './format'
import PixivCard from './PixivCard.vue'
import PixivDetail from './PixivDetail.vue'
import PixivUser from './PixivUser.vue'

/**
 * Pixiv 页签面板（娱乐页第四页签，由页面 defineAsyncComponent 懒加载，无 props）。
 *
 * 结构：工具条（模式 / 搜索 / 榜单周期 / 刷新）→ 状态行 → 瀑布流网格 → 详情层。
 * 状态机：loading / ready / error / empty；翻页靠 IntersectionObserver，
 * 失败熔断后只留「加载更多」按钮。
 *
 * 数据只经 app/lib/pixiv：
 *   · 插画榜单 /v1/illust/ranking?mode=day|week&offset=
 *   · 漫画推荐 /v1/manga/recommended?offset=
 *   · 搜索     /v1/search/illust?word=&offset=
 *   · 详情     /v1/illust/detail?illust_id=
 *   · 相关     /v2/illust/related?illust_id=
 * 归一化用 src/types/pixiv 的 normalizeIllustPage / normalizeIllustDetail。
 *
 * R18 双保险：服务端 allowR18=false 时 papi 已经滤掉 xRestrict>0 的条目，
 * 前端再按同一条件过滤一遍（配置读到之前按不允许处理），详情遇到 R18 作品
 * 直接显示拦截说明。
 *
 * 深链：?tab=pixiv&view=illust|manga&id=&q=，挂载后读取，交互时 replaceState 写回；
 * 切页签时由页面层负责清参数，这里只维护 view / id / q。
 */

type PixivMode = 'illust' | 'manga'
type RankingTerm = 'day' | 'week'
type LoadState = 'loading' | 'ready' | 'error'

/** 列表接口的默认分页大小：结果不足一页就认为到底（next_url 缺失时的兜底） */
const PAGE_SIZE = 30

/* ===== 运行配置 ===== */
const config = ref<PixivRuntimeConfig | null>(null)
const disabled = ref(false)
/** 服务端配置关闭 R18 时，前端同样不展示（双保险） */
const allowR18 = computed(() => Boolean(config.value && config.value.allowR18))

/* ===== 列表状态 ===== */
const mode = ref<PixivMode>('illust')
const term = ref<RankingTerm>('day')
/** 输入框里的词（未提交） */
const keyword = ref('')
/** 已生效的搜索词：非空即搜索，空则榜单 / 推荐 */
const appliedKeyword = ref('')

const items = ref<PixivIllust[]>([])
const offset = ref(0)
const hasMore = ref(false)
const status = ref<LoadState>('loading')
const refreshing = ref(false)
const loadingMore = ref(false)
/** 翻页失败熔断：不再自动加载，只留按钮 */
const moreFuse = ref(false)
const failure = ref('')
const moreFailure = ref('')

/** 去重键：offset 翻页可能重叠，按作品 id 只留第一次出现 */
const seen = new Set<string>()

/** 前端 R18 过滤后的展示列表 */
const visibleItems = computed<PixivIllust[]>(() =>
  allowR18.value ? items.value : items.value.filter((illust) => !isR18(illust)),
)

const rootRef = ref<HTMLElement | null>(null)
const gridRef = ref<HTMLElement | null>(null)
const sentinelRef = ref<HTMLElement | null>(null)
const masonry = useCardMasonry(gridRef, visibleItems)

/* ===== 详情状态 ===== */
const detailOpen = ref(false)
const detailId = ref('')
const detailIllust = ref<PixivIllust | null>(null)
const detailStatus = ref<LoadState>('loading')
const detailError = ref('')
const detailBlocked = ref(false)
const relatedItems = ref<PixivIllust[]>([])
const relatedStatus = ref<LoadState>('loading')
const relatedError = ref('')

/* ===== 用户主页（浮在面板之上、作品详情之下） ===== */
const userOpen = ref(false)
const userId = ref('')

/* ===== 请求控制 ===== */
let feedSeq = 0
let detailSeq = 0
let relatedSeq = 0
let feedController: AbortController | null = null
/** 翻页单独一个 controller：首屏成功后会置空 feedController，翻页不能被丢下 */
let moreController: AbortController | null = null
let detailController: AbortController | null = null
let relatedController: AbortController | null = null

const isAbort = (error: unknown) => (error as { name?: string } | null)?.name === 'AbortError'

/** 统一错误文案：PixivApiError 自带给用户看的 display */
function messageOf(error: unknown): string {
  if (error instanceof PixivApiError) return error.display || error.message || 'Pixiv 请求失败'
  if (error instanceof Error) return error.message || 'Pixiv 请求失败'
  return 'Pixiv 请求失败'
}

/** 是否还有下一页：next_url 优先，缺失时按「满一页」推断 */
function hasNextPage(page: PixivIllustPage): boolean {
  if (!page.illusts.length) return false
  if (page.nextUrl) return true
  return page.illusts.length >= PAGE_SIZE
}

/**
 * 当前请求路径 + 参数。
 * offset 为 0 时**不传**：数据层只把「无 offset」的首屏请求放进 30 分钟缓存
 * （见 app/lib/pixiv.ts 的 isFirstPage），传 offset=0 会让缓存与「刷新」都失效。
 */
function feedQuery(): { path: string; params: Record<string, string | number> } {
  const page: Record<string, number> = offset.value > 0 ? { offset: offset.value } : {}
  if (appliedKeyword.value) {
    return {
      path: '/v1/search/illust',
      params: {
        word: appliedKeyword.value,
        search_target: 'partial_match_for_tags',
        sort: 'date_desc',
        ...page,
      },
    }
  }
  if (mode.value === 'manga') {
    return { path: '/v1/manga/recommended', params: { ...page } }
  }
  return { path: '/v1/illust/ranking', params: { mode: term.value, ...page } }
}

/** 首屏 / 切模式 / 切榜单 / 搜索 / 刷新：重置游标后拉第一页 */
async function loadFirst(options: { refresh?: boolean } = {}) {
  const seq = ++feedSeq
  feedController?.abort()
  moreController?.abort()
  moreController = null
  const controller = new AbortController()
  feedController = controller

  moreFailure.value = ''
  moreFuse.value = false
  failure.value = ''

  if (options.refresh && items.value.length) {
    // 刷新：保留现有卡片直到新数据回来，避免闪一下骨架
    refreshing.value = true
  } else {
    items.value = []
    seen.clear()
    offset.value = 0
    status.value = 'loading'
  }

  try {
    const query = feedQuery()
    const raw = await pixivJson<unknown>(query.path, query.params, {
      signal: controller.signal,
      refresh: options.refresh,
    })
    if (seq !== feedSeq) return
    const page = normalizeIllustPage(raw)
    items.value = page.illusts
    seen.clear()
    for (const illust of page.illusts) seen.add(illust.id)
    offset.value = page.illusts.length
    hasMore.value = hasNextPage(page)
    status.value = 'ready'
  } catch (error) {
    if (seq !== feedSeq || isAbort(error)) return
    const message = messageOf(error)
    if (items.value.length) {
      // 已有卡片就保留，只在顶部挂一条提示
      moreFailure.value = message
      status.value = 'ready'
    } else {
      failure.value = message
      status.value = 'error'
    }
  } finally {
    if (seq === feedSeq) {
      refreshing.value = false
      feedController = null
    }
    void masonry.relayout()
  }
}

/** 下一页：并发锁 + 熔断保护 */
async function loadMore() {
  if (!hasMore.value || loadingMore.value || refreshing.value) return
  if (status.value !== 'ready' || disabled.value) return

  const seq = feedSeq
  moreController?.abort()
  const controller = new AbortController()
  moreController = controller
  loadingMore.value = true
  try {
    const query = feedQuery()
    const raw = await pixivJson<unknown>(query.path, query.params, { signal: controller.signal })
    if (seq !== feedSeq) return
    const page = normalizeIllustPage(raw)
    const added = page.illusts.filter((illust) => !seen.has(illust.id))
    for (const illust of added) seen.add(illust.id)
    if (added.length) items.value = [...items.value, ...added]
    offset.value += page.illusts.length
    hasMore.value = added.length > 0 && hasNextPage(page)
    moreFailure.value = ''
  } catch (error) {
    if (seq !== feedSeq || isAbort(error)) return
    moreFailure.value = messageOf(error)
    moreFuse.value = true
  } finally {
    loadingMore.value = false
    if (moreController === controller) moreController = null
    void masonry.relayout()
  }
}

function loadMoreManual() {
  moreFuse.value = false
  void loadMore()
}

function refresh() {
  if (refreshing.value || disabled.value) return
  if (status.value === 'error') {
    void boot()
    return
  }
  void loadFirst({ refresh: true })
}

/* ===== 详情 ===== */
async function openDetail(id: string, options: { sync?: boolean } = {}) {
  const target = String(id || '').trim()
  if (!target || disabled.value) return

  detailOpen.value = true
  detailId.value = target
  detailStatus.value = 'loading'
  detailError.value = ''
  detailBlocked.value = false
  detailIllust.value = null
  relatedItems.value = []
  relatedStatus.value = 'loading'
  relatedError.value = ''
  if (options.sync !== false) syncUrl()

  detailController?.abort()
  detailController = new AbortController()
  relatedController?.abort()
  relatedController = new AbortController()

  const seq = ++detailSeq
  const relatedSeqNow = ++relatedSeq
  void loadRelated(target, relatedController.signal, relatedSeqNow)

  try {
    const raw = await pixivJson<unknown>('/v1/illust/detail', { illust_id: target }, {
      signal: detailController.signal,
    })
    if (seq !== detailSeq) return
    const illust = normalizeIllustDetail(raw)
    if (!illust) {
      detailError.value = '作品数据结构不完整，暂时无法查看'
      detailStatus.value = 'error'
      return
    }
    if (!allowR18.value && isR18(illust)) {
      detailBlocked.value = true
      detailStatus.value = 'ready'
      return
    }
    detailIllust.value = illust
    detailStatus.value = 'ready'
  } catch (error) {
    if (seq !== detailSeq || isAbort(error)) return
    detailError.value = messageOf(error)
    detailStatus.value = 'error'
  }
}

async function loadRelated(id: string, signal: AbortSignal, seq: number) {
  try {
    const raw = await pixivJson<unknown>('/v2/illust/related', { illust_id: id }, { signal })
    if (seq !== relatedSeq) return
    const page = normalizeIllustPage(raw)
    relatedItems.value = page.illusts.filter(
      (illust) => illust.id !== id && (allowR18.value || !isR18(illust)),
    )
    relatedStatus.value = 'ready'
  } catch (error) {
    if (seq !== relatedSeq || isAbort(error)) return
    relatedError.value = messageOf(error)
    relatedStatus.value = 'error'
  }
}

function retryDetail() {
  if (!detailId.value) return
  void openDetail(detailId.value, { sync: false })
}

function retryRelated() {
  if (!detailId.value) return
  relatedStatus.value = 'loading'
  relatedError.value = ''
  relatedController?.abort()
  relatedController = new AbortController()
  const seq = ++relatedSeq
  void loadRelated(detailId.value, relatedController.signal, seq)
}

/* ===== 用户主页 ===== */
function openUser(id: string, options: { sync?: boolean } = {}) {
  const target = String(id || '').trim()
  if (!target) return
  // 从详情 / 评论区进入用户页：先收起详情，用户页在详情层下方
  if (detailOpen.value) closeDetail()
  userOpen.value = true
  userId.value = target
  if (options.sync !== false) syncUrl()
}

function closeUser() {
  if (!userOpen.value) return
  userOpen.value = false
  userId.value = ''
  syncUrl()
}

function closeDetail() {
  if (!detailOpen.value) return
  detailOpen.value = false
  detailId.value = ''
  detailController?.abort()
  detailController = null
  relatedController?.abort()
  relatedController = null
  detailSeq += 1
  relatedSeq += 1
  detailIllust.value = null
  detailBlocked.value = false
  relatedItems.value = []
  syncUrl()
}

/* ===== 交互 ===== */
function switchMode(next: PixivMode) {
  if (mode.value === next || disabled.value) return
  const hadSearch = Boolean(appliedKeyword.value)
  mode.value = next
  if (next === 'manga' && hadSearch) {
    // 搜索接口只有插画版：切到漫画时清掉关键词，避免显示「搜索结果」其实是推荐
    keyword.value = ''
    appliedKeyword.value = ''
    showCosToast('漫画推荐不支持搜索，已清空关键词')
  }
  syncUrl()
  scrollToPanel()
  void loadFirst()
}

function switchTerm(next: RankingTerm) {
  if (term.value === next || disabled.value) return
  term.value = next
  syncUrl()
  void loadFirst()
}

function submitSearch() {
  if (disabled.value) return
  const text = keyword.value.trim()
  if (!text) {
    clearSearch()
    return
  }
  if (text === appliedKeyword.value) return
  if (mode.value === 'manga') {
    // 搜索只在插画模式生效，提交时自动切回去并提示
    mode.value = 'illust'
    showCosToast('搜索只支持插画，已切到插画模式')
  }
  appliedKeyword.value = text
  syncUrl()
  scrollToPanel()
  void loadFirst()
}

function clearSearch() {
  keyword.value = ''
  if (!appliedKeyword.value) return
  appliedKeyword.value = ''
  syncUrl()
  scrollToPanel()
  void loadFirst()
}

/** 切筛选回到面板顶部（面板已在视口上方时才滚动） */
function scrollToPanel() {
  const element = rootRef.value
  if (!element) return
  // 站点滚动发生在 #app-scroll 容器上（window 不滚动），必须走 lib/scroll 的封装
  const top = Math.max(0, getOffsetTop(element) - 96)
  if (getScrollTop() > top) scrollToY(top, true)
}

/* ===== 深链 ↔ URL ===== */
function readQuery() {
  if (typeof window === 'undefined') return { view: '', id: '', q: '', user: '' }
  const params = new URLSearchParams(window.location.search)
  return {
    view: (params.get('view') ?? '').trim(),
    id: (params.get('id') ?? '').trim(),
    q: (params.get('q') ?? '').trim(),
    user: (params.get('user') ?? '').trim(),
  }
}

/** 把模式 / 关键词 / 当前详情写回地址栏：replaceState 保留 ?tab= 等其它参数 */
function syncUrl() {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  url.searchParams.set('view', mode.value)
  if (appliedKeyword.value) url.searchParams.set('q', appliedKeyword.value)
  else url.searchParams.delete('q')
  if (detailOpen.value && detailId.value) url.searchParams.set('id', detailId.value)
  else url.searchParams.delete('id')
  if (userOpen.value && userId.value) url.searchParams.set('user', userId.value)
  else url.searchParams.delete('user')
  window.history.replaceState(window.history.state, '', url)
}

/* ===== 无限滚动 ===== */
let observer: IntersectionObserver | null = null

function ensureObserver() {
  if (observer || typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver(
    (records) => {
      if (moreFuse.value) return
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

/* ===== 启动 ===== */
async function boot() {
  try {
    const runtime = await loadPixivConfig()
    config.value = runtime
    if (!runtime.enabled) {
      disabled.value = true
      status.value = 'ready'
      return
    }
    disabled.value = false
    await loadFirst()
  } catch (error) {
    failure.value = messageOf(error)
    status.value = 'error'
  }
}

onMounted(() => {
  const params = readQuery()
  if (params.view === 'manga') mode.value = 'manga'
  if (params.q) {
    // 带关键词的深链一定是搜索，搜索只属于插画模式
    keyword.value = params.q
    appliedKeyword.value = params.q
    mode.value = 'illust'
  }
  const initialId = params.id
  const initialUser = params.user
  void boot().then(() => {
    if (disabled.value) return
    if (initialUser) openUser(initialUser, { sync: false })
    if (initialId) void openDetail(initialId)
  })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  feedController?.abort()
  feedController = null
  moreController?.abort()
  moreController = null
  detailController?.abort()
  detailController = null
  relatedController?.abort()
  relatedController = null
  userOpen.value = false
  userId.value = ''
  feedSeq += 1
  detailSeq += 1
  relatedSeq += 1
})

/* ===== 文案 ===== */
const statText = computed(() => {
  if (disabled.value) return 'Pixiv 展示已在后台关闭'
  if (status.value === 'error') return 'Pixiv 加载失败'
  if (appliedKeyword.value) {
    if (status.value === 'loading') return '正在搜索「' + appliedKeyword.value + '」…'
    return '「' + appliedKeyword.value + '」 · 共 ' + visibleItems.value.length + ' 件'
  }
  const label = mode.value === 'manga' ? '漫画推荐' : term.value === 'day' ? '插画日榜' : '插画周榜'
  if (status.value === 'loading') return '正在连接 ' + label + '…'
  if (!visibleItems.value.length) return label + ' · 暂无作品'
  return label + ' · 共 ' + visibleItems.value.length + ' 件'
})

const emptyNote = computed(() => {
  // 有原始数据但全被前端 R18 过滤掉了：说清楚原因，别让用户以为接口坏了
  if (items.value.length && !visibleItems.value.length) {
    return '这批作品都包含 R-18 内容，站点当前没有开启 R-18 预览。'
  }
  if (appliedKeyword.value) return '这个关键词暂时没有结果，换个词或用日文原名再试一次。'
  if (mode.value === 'manga') return '漫画推荐暂时是空的，稍后再刷新一次。'
  return '榜单暂时没有作品，稍后再刷新一次。'
})
</script>

<template>
  <div ref="rootRef" class="pxv-panel">
    <div class="pxv-toolbar">
      <div class="pxv-modes" role="group" aria-label="Pixiv 浏览模式">
        <button
          type="button"
          class="pxv-mode"
          :class="{ 'is-active': mode === 'illust' }"
          :aria-pressed="mode === 'illust'"
          @click="switchMode('illust')"
        >插画</button>
        <button
          type="button"
          class="pxv-mode"
          :class="{ 'is-active': mode === 'manga' }"
          :aria-pressed="mode === 'manga'"
          @click="switchMode('manga')"
        >漫画</button>
      </div>

      <form class="pxv-search" role="search" @submit.prevent="submitSearch">
        <svg class="pxv-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.2" />
          <path d="M15.2 15.2 20 20" />
        </svg>
        <input
          v-model="keyword"
          class="pxv-search-input"
          type="search"
          :placeholder="mode === 'manga' ? '搜索插画（漫画模式下会自动切回插画）' : '搜索插画 / 标签 / 画师'"
          aria-label="搜索 Pixiv 插画"
          autocomplete="off"
          spellcheck="false"
          @keydown.enter.prevent="submitSearch"
        />
        <button
          v-if="keyword"
          type="button"
          class="pxv-search-clear"
          aria-label="清空搜索"
          title="清空"
          @click="clearSearch"
        >×</button>
        <button type="submit" class="pxv-search-submit" :disabled="!keyword.trim()">搜索</button>
      </form>

      <div class="pxv-tools">
        <div v-if="mode === 'illust' && !appliedKeyword" class="pxv-terms" role="group" aria-label="榜单周期">
          <button
            type="button"
            class="pxv-term"
            :class="{ 'is-active': term === 'day' }"
            :aria-pressed="term === 'day'"
            @click="switchTerm('day')"
          >日榜</button>
          <button
            type="button"
            class="pxv-term"
            :class="{ 'is-active': term === 'week' }"
            :aria-pressed="term === 'week'"
            @click="switchTerm('week')"
          >周榜</button>
        </div>

        <button
          class="pxv-refresh"
          :class="{ 'is-spinning': refreshing }"
          type="button"
          :disabled="refreshing || disabled"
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

    <p class="pxv-stat">{{ statText }}</p>

    <div v-if="moreFailure && status === 'ready'" class="pxv-notice" role="status">
      {{ moreFailure }}
    </div>

    <div v-if="status === 'loading'" class="pxv-skeleton" aria-busy="true" aria-label="Pixiv 加载中">
      <div v-for="index in 8" :key="index" class="pxv-skeleton-card">
        <div class="pxv-skeleton-cover"></div>
        <div class="pxv-skeleton-line pxv-skeleton-line--title"></div>
        <div class="pxv-skeleton-line pxv-skeleton-line--short"></div>
      </div>
    </div>

    <div v-else-if="status === 'error'" class="pxv-state" role="alert">
      <p class="pxv-state-title">Pixiv 加载失败</p>
      <p class="pxv-state-desc">{{ failure || '请求失败，请稍后重试。' }}</p>
      <p v-if="config" class="pxv-state-meta">接口 {{ config.apiBase }}</p>
      <button type="button" @click="refresh">重试</button>
    </div>

    <div v-else-if="disabled" class="pxv-state">
      <p class="pxv-state-title">Pixiv 展示已在后台关闭</p>
      <p class="pxv-state-desc">管理员关掉了总开关（enabled = false），这里暂时没有内容。</p>
    </div>

    <template v-else-if="visibleItems.length">
      <div ref="gridRef" class="pxv-grid">
        <PixivCard
          v-for="illust in visibleItems"
          :key="illust.id"
          :illust="illust"
          data-masonry-item
          @open="openDetail"
        />
      </div>

      <div v-if="hasMore" ref="sentinelRef" class="pxv-sentinel" aria-hidden="true"></div>

      <div v-if="loadingMore" class="pxv-more" role="status">
        <span class="pxv-more-anim" aria-hidden="true"><span class="cover-loading-anim"></span></span>
        <span>正在加载更多…</span>
      </div>

      <div v-else-if="hasMore" class="pxv-loadmore">
        <button type="button" @click="loadMoreManual">加载更多</button>
        <span v-if="moreFuse" class="pxv-loadmore-hint">自动加载已暂停，点按钮继续</span>
      </div>

      <div v-else class="pxv-end">
        <p class="pxv-end-kicker">// END OF PIXIV FEED</p>
        <p class="pxv-end-desc">
          已展示 {{ visibleItems.length }} 件作品 · 数据经 papi 代理，refresh token 永不下发浏览器
        </p>
      </div>
    </template>

    <div v-else class="pxv-state">
      <p class="pxv-state-title">{{ appliedKeyword ? '没有搜到相关作品' : '暂时没有作品' }}</p>
      <p class="pxv-state-desc">{{ emptyNote }}</p>
      <button v-if="appliedKeyword" type="button" @click="clearSearch">清空搜索</button>
    </div>

    <PixivDetail
      v-if="detailOpen"
      :illust="detailIllust"
      :status="detailStatus"
      :error="detailError"
      :blocked-r18="detailBlocked"
      :related="relatedItems"
      :related-status="relatedStatus"
      :related-error="relatedError"
      @close="closeDetail"
      @select="openDetail"
      @retry="retryDetail"
      @retry-related="retryRelated"
      @open-user="openUser"
    />

    <PixivUser
      v-if="userOpen"
      :user-id="userId"
      :paused="detailOpen"
      @close="closeUser"
      @select="openDetail"
    />

    <Transition name="pxv-toast">
      <p
        v-if="cosToast"
        class="pxv-toast"
        :class="'pxv-toast--' + cosToast.tone"
        role="status"
      >{{ cosToast.message }}</p>
    </Transition>
  </div>
</template>
