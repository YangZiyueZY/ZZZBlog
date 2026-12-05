<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import EntTabs from '../components/EntTabs.vue'
import GameIcon from '../components/GameIcon.vue'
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
  /** 视觉框底部的英文代号 */
  code: string
  description: string
  href: string
  repo: string
  icon: string
  /** 原作（原作者 + GitHub 主页） */
  author: string
  authorUrl: string
  meta: Array<{ label: string; value: string; icon?: 'grid' | 'monitor' | 'users' }>
}

/** 外链统一在新标签页打开（ZButton 渲染为 <button>，不能直接带 href） */
const openExternal = (url: string) => {
  window.open(url, '_blank', 'noopener,noreferrer')
}

const games: GameEntry[] = [
  {
    key: 'hanoi',
    title: '齿轮汉诺塔',
    subtitle: '原神同人 · 桑多涅',
    code: 'GEAR HANOI',
    description: '把所有齿轮按大小顺序挪到另一侧，小齿轮必须始终压在大的上面。以「桑多涅」为主题的齿轮汉诺塔，打开网页即可开始。',
    href: 'https://yangziyuezy.github.io/GenshinSandroneHanoi/',
    repo: 'https://github.com/YangZiyueZY/GenshinSandroneHanoi',
    icon: '/img/tools/genshin-sandrone-hanoi.webp',
    author: 'YangZiyueZY',
    authorUrl: 'https://github.com/YangZiyueZY',
    meta: [
      { label: '类型', value: '齿轮解谜', icon: 'grid' },
      { label: '平台', value: '浏览器', icon: 'monitor' },
      { label: '性质', value: '同人 · 开源', icon: 'users' },
    ],
  },
  {
    key: 'ball-arena',
    title: '绝区零圆球碰碰擂台',
    subtitle: '绝区零同人 · 1–4 人对战',
    code: 'BALL ARENA',
    description: '绝区零同人圆球碰碰擂台：选好玩家数量与对战地图，1–4 人同场开碰，浏览器打开即玩。',
    href: 'https://yangziyuezy.github.io/Ball-Bumping-Arena-zzz/',
    repo: 'https://github.com/shakenetwork/Ball-Bumping-Arena-zzz',
    icon: '/img/tools/ball-bumping-arena.webp',
    author: 'shakenetwork（刹客网络）',
    authorUrl: 'https://github.com/shakenetwork',
    meta: [
      { label: '类型', value: '圆球对战', icon: 'grid' },
      { label: '平台', value: '浏览器', icon: 'monitor' },
      { label: '性质', value: '同人 · 开源', icon: 'users' },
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
        class="gf-list"
        role="tabpanel"
        aria-labelledby="ent-tab-games"
      >
        <article v-for="item in games" :key="item.key" class="gf-card">
          <div class="gf-cover">
            <ZPattern type="stripes" class="gf-texture" aria-hidden="true" />
            <span class="gf-shards" aria-hidden="true"></span>
            <span class="gf-glow" aria-hidden="true"></span>
            <img
              class="gf-art"
              :src="withBase(item.icon)"
              :alt="`${item.title} 图标`"
              loading="lazy"
              decoding="async"
            />
            <span class="gf-veil" aria-hidden="true"></span>

            <ZTag size="small" class="gf-status">
              <span class="gf-status-text">可在线游玩</span>
            </ZTag>

            <div class="gf-cover-copy">
              <span class="gf-kicker">
                <span class="gf-kicker-mark" aria-hidden="true">//</span>FEATURED GAME
              </span>
              <h2 class="gf-title">{{ item.title }}</h2>
              <p class="gf-sub">{{ item.subtitle }}</p>
            </div>
          </div>

          <div class="gf-body">
            <p class="gf-desc">{{ item.description }}</p>

            <ul class="gf-meta" aria-label="游戏信息">
              <li v-for="meta in item.meta" :key="meta.label">
                <ZTag size="small" class="gf-tag" :title="meta.label">
                  <GameIcon v-if="meta.icon" :name="meta.icon" class="gf-tag-icon" />
                  <span class="gf-sr">{{ meta.label }}</span>
                  <span class="gf-tag-value">{{ meta.value }}</span>
                </ZTag>
              </li>
              <li>
                <ZTag size="small" class="gf-tag gf-tag--author">
                  <span class="gf-tag-key">原作</span>
                  <ZLink
                    :href="item.authorUrl"
                    type="physical"
                    class="gf-author"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ item.author }}</ZLink>
                </ZTag>
              </li>
            </ul>

            <div class="gf-actions">
              <ZButton type="physical" size="large" class="gf-play" @click="openExternal(item.href)">
                开始游戏
                <ZIcon name="arrow-right" class="gf-action-icon" />
              </ZButton>
              <ZLink :href="item.repo" class="gf-repo" target="_blank" rel="noopener noreferrer">
                <ZIcon name="arrow-right" class="gf-action-icon" />
                查看源码
              </ZLink>
              <span class="gf-code" aria-hidden="true">{{ item.code }}</span>
            </div>
          </div>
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
