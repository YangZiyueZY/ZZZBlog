<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import EntTabs from '../components/EntTabs.vue'
import type { EntertainmentTabKey } from '../constants/nav'
import { loadNews } from '../lib/gamenews'
import { siteConfig, withBase } from '../../src/config/site'

/** 资讯列表按需加载：只有切到「二游资讯」才下载组件与数据 */
const NewsFeed = defineAsyncComponent(() => import('../components/news/NewsFeed.vue'))

const route = useRoute()
/**
 * 首屏固定按「游戏」渲染，与服务端产物一致（避免 ?tab=news 深链时 hydration 属性不匹配），
 * 挂载后再根据 query 切到「二游资讯」。
 */
const activeTab = ref<EntertainmentTabKey>('games')
/** 首次进入资讯页签后才挂载，之后保留 DOM（缓存、滚动位置都不丢） */
const newsMounted = ref(false)

/** ?tab=news 或 #publisher=xxx 都视为要打开二游资讯 */
const wantsNews = (): boolean => {
  const tab = String(route.query.tab ?? '').replace(/\/+$/, '')
  return tab === 'news' || /(?:^|[#&])publisher=/.test(window.location.hash)
}

onMounted(() => {
  if (wantsNews()) {
    activeTab.value = 'news'
    return
  }

  // 空闲时预热资讯数据：真正切到「二游资讯」时基本无需等待
  const warm = () => {
    void loadNews().catch(() => {
      // 预热失败无需打扰用户，正式进入时会重试并给出错误提示
    })
  }
  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
  }
  if (idleWindow.requestIdleCallback) idleWindow.requestIdleCallback(warm, { timeout: 3000 })
  else window.setTimeout(warm, 2000)
})

// 深链：?tab=news 直达二游资讯；切换页签时同步地址栏（replaceState，不产生历史记录）
watch(activeTab, (tab) => {
  if (tab === 'news') newsMounted.value = true
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (tab === 'news') {
    url.searchParams.set('tab', 'news')
  } else {
    url.searchParams.delete('tab')
    url.hash = ''
  }
  window.history.replaceState(window.history.state, '', url)
})

interface GameEntry {
  key: string
  title: string
  subtitle: string
  description: string
  href: string
  repo: string
  icon: string
  meta: Array<{ label: string; value: string }>
}

const games: GameEntry[] = [
  {
    key: 'hanoi',
    title: '齿轮汉诺塔',
    subtitle: '原神同人 · 桑多涅',
    description: '把所有齿轮按大小顺序挪到另一侧，小齿轮必须始终压在大的上面。以「桑多涅」为主题的齿轮汉诺塔，打开网页即可开始。',
    href: 'https://yangziyuezy.github.io/GenshinSandroneHanoi/',
    repo: 'https://github.com/YangZiyueZY/GenshinSandroneHanoi',
    icon: '/img/tools/genshin-sandrone-hanoi.webp',
    meta: [
      { label: '类型', value: '齿轮解谜' },
      { label: '平台', value: '浏览器' },
      { label: '性质', value: '同人 · 开源' },
    ],
  },
  {
    key: 'ball-arena',
    title: '绝区零圆球碰碰擂台',
    subtitle: '绝区零同人 · 1–4 人对战',
    description: '绝区零同人圆球碰碰擂台：选好玩家数量与对战地图，1–4 人同场开碰，浏览器打开即玩。',
    href: 'https://yangziyuezy.github.io/Ball-Bumping-Arena-zzz/',
    repo: 'https://github.com/YangZiyueZY/Ball-Bumping-Arena-zzz',
    icon: '/img/tools/ball-bumping-arena.webp',
    meta: [
      { label: '类型', value: '圆球对战' },
      { label: '平台', value: '浏览器' },
      { label: '性质', value: '同人 · 开源' },
    ],
  },
]
</script>

<template>
  <DefaultLayout :title="`娱乐 - ${siteConfig.blogName}`" :description="`${siteConfig.blogName} 的游戏与二游资讯`">
    <div class="ent-page">
      <header class="ent-hero">
        <span class="ent-hero-en" aria-hidden="true">ENTERTAINMENT</span>
        <h1>娱乐</h1>
        <p>自己做的游戏，以及二次元游戏的新动向。</p>
      </header>

      <EntTabs v-model:active="activeTab" />

      <!-- ===== 页签一：游戏（每个游戏一个专题面板） ===== -->
      <section
        v-show="activeTab === 'games'"
        id="ent-panel-games"
        class="game-list"
        role="tabpanel"
        aria-labelledby="ent-tab-games"
      >
        <article v-for="(item, index) in games" :key="item.key" class="game-feature">
          <div class="game-main">
            <div class="game-topline">
              <span class="game-kicker">
                <span class="game-kicker-mark" aria-hidden="true">//</span>FEATURED GAME {{ String(index + 1).padStart(2, '0') }}
              </span>
              <span class="game-status"><span class="game-status-dot" aria-hidden="true"></span>可在线游玩</span>
            </div>

            <h2 class="game-title">{{ item.title }}</h2>
            <p class="game-sub">{{ item.subtitle }}</p>
            <p class="game-desc">{{ item.description }}</p>

            <dl class="game-meta">
              <div v-for="meta in item.meta" :key="meta.label">
                <dt>{{ meta.label }}</dt>
                <dd>{{ meta.value }}</dd>
              </div>
            </dl>

            <div class="game-actions">
              <a class="game-play" :href="item.href" target="_blank" rel="noopener noreferrer">
                开始游戏
                <span class="game-play-arrow" aria-hidden="true">↗</span>
              </a>
              <a v-if="item.repo" class="game-repo" :href="item.repo" target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m9 8-4 4 4 4"></path>
                  <path d="m15 8 4 4-4 4"></path>
                </svg>
                查看源码
              </a>
            </div>
          </div>

          <figure class="game-visual">
            <img :src="withBase(item.icon)" :alt="`${item.title} 图标`" loading="lazy" decoding="async" />
          </figure>
        </article>
      </section>

      <!-- ===== 页签二：二游资讯（数据来自 GameNewsPull 静态 API） ===== -->
      <section
        v-show="activeTab === 'news'"
        id="ent-panel-news"
        class="ent-section"
        role="tabpanel"
        aria-labelledby="ent-tab-news"
      >
        <NewsFeed v-if="newsMounted" />
      </section>
    </div>
  </DefaultLayout>
</template>
