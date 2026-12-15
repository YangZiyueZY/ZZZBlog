<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { CosFilterState, CosGameEntry } from '../../../src/types/cosgallery'

/**
 * 筛选面板（v3）：顶部「游戏 / 二游资讯 / Cos 画廊」用的是 .ent-tabs 的胶囊页签
 * （深色胶囊容器 + 黄色高亮胶囊 + 斜切）。筛选栏刻意走另一条路，避免页签套页签：
 *   · 细边框面板 + 行分隔线，行首是等宽 kicker「// 数据源」；
 *   · 选项是文字页签（默认灰 / hover 亮 / 激活白字 + 2px 酸性黄下划线），不做胶囊；
 *   · 折叠按钮是小号文字按钮「收起 ↑ / 展开 ↓」。
 *
 * 行为与上一版完全一致（CosGallery 依赖，不要改）：
 *  1) 组件契约：props { entries, filter } / emit update:filter；
 *  2) 只渲染当前游戏 meta 里真实支持的来源（含 search：五家均已支持，搜索词由 CosGallery 的搜索行负责）；
 *  3) 三级联动回落（保留榜单 → hot → 非 search 首项）；
 *  4) 每行 role="tablist" + roving tabindex + ←/→/Home/End（与 PublisherTabs 同一套键盘语义）。
 */

const props = defineProps<{
  /** 拉平后的「厂商 + 游戏」条目，顺序沿用 /api/meta */
  entries: CosGameEntry[]
  /** 当前筛选条件 */
  filter: CosFilterState
}>()

const emit = defineEmits<{ (event: 'update:filter', value: CosFilterState): void }>()

interface ProviderOption {
  id: string
  name: string
  games: CosGameEntry[]
}

/** 数据源行：按 meta 顺序去重聚合，同时缓存该源下的游戏 */
const providers = computed<ProviderOption[]>(() => {
  const list: ProviderOption[] = []
  for (const entry of props.entries) {
    let option = list.find((item) => item.id === entry.provider.id)
    if (!option) {
      option = { id: entry.provider.id, name: entry.provider.name, games: [] }
      list.push(option)
    }
    option.games.push(entry)
  }
  return list
})

const activeEntry = computed<CosGameEntry | null>(() => {
  const exact = props.entries.find(
    (entry) => entry.provider.id === props.filter.provider && entry.game.id === props.filter.game,
  )
  if (exact) return exact
  return props.entries.find((entry) => entry.game.id === props.filter.game) ?? null
})

/** 激活态归属：以实际命中的条目为准，命中不到才回落到 filter */
const activeProviderId = computed(() => activeEntry.value?.provider.id ?? props.filter.provider)

/** 游戏行：当前数据源下的全部游戏 */
const games = computed<CosGameEntry[]>(() =>
  providers.value.find((option) => option.id === activeProviderId.value)?.games ?? [],
)

/** 榜单行：全部来源都呈现（search 选中后由 CosGallery 显示搜索行，未填关键词不发请求） */
const visibleSources = (entry: CosGameEntry | null) => entry?.game.sources ?? []

const sources = computed(() => visibleSources(activeEntry.value))

/** 头部摘要：数据源 · 游戏 · 榜单，折叠时也能看清当前选的是什么 */
const summary = computed(() => {
  const entry = activeEntry.value
  if (!entry) return '暂无可用数据源'
  const label = visibleSources(entry).find((source) => source.id === props.filter.source)?.label ?? ''
  return [entry.provider.name, entry.game.name, label].filter(Boolean).join(' · ')
})

/** 换游戏 / 换数据源后的榜单回落顺序：保留当前榜单 → hot → 非 search 首项 → 首项 */
function pickSource(entry: CosGameEntry): string {
  const list = visibleSources(entry)
  // 切源 / 切游戏不保留 search（它会清空搜索词，留着只会落到「未填关键词」提示态）
  if (props.filter.source !== 'search' && list.some((source) => source.id === props.filter.source)) {
    return props.filter.source
  }
  const hot = list.find((source) => source.id === 'hot')
  const firstNonSearch = list.find((source) => source.id !== 'search')
  return (hot ?? firstNonSearch ?? list[0])?.id ?? ''
}

/** 只在真正变化时上抛：CosGallery 自己也会去重，但没必要制造多余渲染 */
function commit(next: CosFilterState) {
  const current = props.filter
  if (next.provider === current.provider && next.game === current.game && next.source === current.source) return
  emit('update:filter', next)
}

function chooseProvider(providerId: string) {
  const option = providers.value.find((item) => item.id === providerId)
  // 切数据源：落到该源第一款游戏，榜单按 pickSource 保留或回落
  const entry = option?.games[0]
  if (!entry) return
  commit({ provider: entry.provider.id, game: entry.game.id, source: pickSource(entry) })
}

function chooseGame(gameId: string) {
  const entry = games.value.find((item) => item.game.id === gameId)
  if (!entry) return
  commit({ provider: entry.provider.id, game: entry.game.id, source: pickSource(entry) })
}

function chooseSource(sourceId: string) {
  const entry = activeEntry.value
  if (!entry) return
  commit({ provider: entry.provider.id, game: entry.game.id, source: sourceId })
}

/* ===== 键盘：←/→ 环形移动，Home/End 直达首尾（与 PublisherTabs 一致） ===== */
function stepIndex(event: KeyboardEvent, length: number, index: number): number {
  if (event.key === 'ArrowRight') return (index + 1) % length
  if (event.key === 'ArrowLeft') return (index - 1 + length) % length
  if (event.key === 'Home') return 0
  if (event.key === 'End') return length - 1
  return -1
}

const providerRefs = ref<HTMLButtonElement[]>([])
const gameRefs = ref<HTMLButtonElement[]>([])
const sourceRefs = ref<HTMLButtonElement[]>([])

const onProviderKeydown = (event: KeyboardEvent, index: number) => {
  const list = providers.value
  const next = stepIndex(event, list.length, index)
  if (next < 0) return
  event.preventDefault()
  chooseProvider(list[next].id)
  requestAnimationFrame(() => providerRefs.value[next]?.focus())
}

const onGameKeydown = (event: KeyboardEvent, index: number) => {
  const list = games.value
  const next = stepIndex(event, list.length, index)
  if (next < 0) return
  event.preventDefault()
  chooseGame(list[next].game.id)
  requestAnimationFrame(() => gameRefs.value[next]?.focus())
}

const onSourceKeydown = (event: KeyboardEvent, index: number) => {
  const list = sources.value
  const next = stepIndex(event, list.length, index)
  if (next < 0) return
  event.preventDefault()
  chooseSource(list[next].id)
  requestAnimationFrame(() => sourceRefs.value[next]?.focus())
}

/* ===== 折叠 =====
   折叠动画走 max-height / opacity 过渡（不新增 keyframes）。v-show 管 display：
   展开时立刻显示，收起时等过渡跑完再 display:none——否则 display 一落地就整块消失，
   根本没有过渡可言。 */
const open = ref(true)
const rendered = ref(true)
let hideTimer: number | null = null

function clearHideTimer() {
  if (hideTimer !== null) {
    window.clearTimeout(hideTimer)
    hideTimer = null
  }
}

function toggleOpen() {
  clearHideTimer()
  open.value = !open.value
  if (open.value) {
    rendered.value = true
    return
  }
  hideTimer = window.setTimeout(() => {
    rendered.value = false
    hideTimer = null
  }, 260)
}

onBeforeUnmount(clearHideTimer)
</script>

<template>
  <section class="cos-nav" aria-label="Cos 画廊筛选">
    <div class="cos-nav-head">
      <span class="cos-nav-kicker">// 筛选</span>
      <p class="cos-nav-summary" :title="summary">{{ summary }}</p>
      <button
        class="cos-nav-toggle"
        type="button"
        :aria-expanded="open"
        aria-controls="cos-nav-body"
        :title="open ? '收起筛选' : '展开筛选'"
        @click="toggleOpen"
      >
        <span class="cos-nav-toggle-text">{{ open ? '收起' : '展开' }}</span>
        <span class="cos-nav-toggle-arrow" aria-hidden="true">{{ open ? '↑' : '↓' }}</span>
      </button>
    </div>

    <div id="cos-nav-body" v-show="rendered" class="cos-nav-body" :class="{ 'is-open': open }">
      <div class="cos-nav-rows">
        <div class="cos-nav-row">
          <span id="cos-nav-provider-label" class="cos-nav-row-label">数据源</span>
          <div class="cos-nav-track" role="tablist" aria-labelledby="cos-nav-provider-label">
            <button
              v-for="(provider, index) in providers"
              :id="'cos-nav-provider-' + provider.id"
              :key="provider.id"
              ref="providerRefs"
              type="button"
              role="tab"
              class="cos-nav-tab"
              :class="{ 'is-active': provider.id === activeProviderId }"
              :aria-selected="provider.id === activeProviderId"
              :tabindex="provider.id === activeProviderId ? 0 : -1"
              @click="chooseProvider(provider.id)"
              @keydown="onProviderKeydown($event, index)"
            >
              {{ provider.name }}
            </button>
          </div>
        </div>

        <div class="cos-nav-row">
          <span id="cos-nav-game-label" class="cos-nav-row-label">游戏</span>
          <div class="cos-nav-track" role="tablist" aria-labelledby="cos-nav-game-label">
            <button
              v-for="(entry, index) in games"
              :id="'cos-nav-game-' + entry.game.id"
              :key="entry.game.id"
              ref="gameRefs"
              type="button"
              role="tab"
              class="cos-nav-tab"
              :class="{ 'is-active': entry.game.id === filter.game }"
              :aria-selected="entry.game.id === filter.game"
              :tabindex="entry.game.id === filter.game ? 0 : -1"
              @click="chooseGame(entry.game.id)"
              @keydown="onGameKeydown($event, index)"
            >
              {{ entry.game.name }}
            </button>
          </div>
        </div>

        <div v-if="sources.length" class="cos-nav-row">
          <span id="cos-nav-source-label" class="cos-nav-row-label">榜单</span>
          <div class="cos-nav-track" role="tablist" aria-labelledby="cos-nav-source-label">
            <button
              v-for="(source, index) in sources"
              :id="'cos-nav-source-' + source.id"
              :key="source.id"
              ref="sourceRefs"
              type="button"
              role="tab"
              class="cos-nav-tab"
              :class="{ 'is-active': source.id === filter.source }"
              :aria-selected="source.id === filter.source"
              :tabindex="source.id === filter.source ? 0 : -1"
              @click="chooseSource(source.id)"
              @keydown="onSourceKeydown($event, index)"
            >
              {{ source.label }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
