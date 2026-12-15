<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import EntTabs from '../components/EntTabs.vue'
import GameIcon from '../components/GameIcon.vue'
import type { EntertainmentTabKey } from '../constants/nav'
import { loadNews } from '../lib/gamenews'
import { loadCosMeta } from '../lib/cosgallery'
import { loadPixivConfig } from '../lib/pixiv'
import { siteConfig, withBase } from '../../src/config/site'

/** 资讯列表按需加载：只有切到「二游资讯」才下载组件与数据 */
const NewsFeed = defineAsyncComponent(() => import('../components/news/NewsFeed.vue'))
/** Cos 画廊同样按需加载：组件、卡片与数据层都在真正点开时才进包 */
const CosGallery = defineAsyncComponent(() => import('../components/cos/CosGallery.vue'))
/** Pixiv 页签同理：组件、卡片与数据层都在真正点开（或 hover 预热）时才进包 */
const PixivPanel = defineAsyncComponent(() => import('../components/pixiv/PixivPanel.vue'))

const route = useRoute()
/**
 * 首屏固定按「游戏」渲染，与服务端产物一致（避免 ?tab=news / ?tab=cos 深链时 hydration 属性不匹配），
 * 挂载后再根据 query 切到对应页签。
 */
const activeTab = ref<EntertainmentTabKey>('games')
/** 首次进入资讯页签后才挂载，之后保留 DOM（缓存、滚动位置都不丢） */
const newsMounted = ref(false)
/** Cos 画廊同理：lazy chunk + 自己的数据请求，只有用过才挂 */
const cosMounted = ref(false)
/** Pixiv 同理：只有用过才挂，之后保留 DOM（滚动位置与已加载的列表都不丢） */
const pixivMounted = ref(false)

/**
 * 地址栏里的初始页签：?tab=news / ?tab=cos / ?tab=pixiv 直达（容忍尾斜杠的旧链接）；
 * 旧的 #publisher=xxx 深链仍视为要打开二游资讯。
 */
const resolveInitialTab = (): EntertainmentTabKey => {
  const tab = String(route.query.tab ?? '').replace(/\/+$/, '')
  if (tab === 'news' || tab === 'cos' || tab === 'pixiv') return tab
  return /(?:^|[#&])publisher=/.test(window.location.hash) ? 'news' : 'games'
}

onMounted(() => {
  const initial = resolveInitialTab()
  if (initial !== 'games') {
    activeTab.value = initial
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

// 深链：?tab=news / ?tab=cos / ?tab=pixiv 直达对应页签；切换页签时同步地址栏（replaceState，不产生历史记录）
watch(activeTab, (tab) => {
  if (tab === 'news') newsMounted.value = true
  if (tab === 'cos') cosMounted.value = true
  if (tab === 'pixiv') pixivMounted.value = true
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (tab === 'cos') {
    // Cos 页签：CosGallery 自己会写 ?game= ?source=，这里只保证 tab 正确；
    // 从 Pixiv 切过来时清掉它留下的深链参数
    url.searchParams.set('tab', 'cos')
    url.searchParams.delete('view')
    url.searchParams.delete('id')
    url.searchParams.delete('q')
  } else if (tab === 'pixiv') {
    // Pixiv 页签：PixivPanel 自己维护 ?view= ?id= ?q=，这里只保证 tab 正确并清掉 Cos 的筛选参数
    url.searchParams.set('tab', 'pixiv')
    url.searchParams.delete('game')
    url.searchParams.delete('source')
    url.searchParams.delete('keyword')
    url.searchParams.delete('keywords')
  } else {
    // 其它页签：清掉 tab、Cos 画廊的筛选参数与 Pixiv 的深链参数，避免留下无意义的链接；
    // 回第一页签时连 #publisher= 深链残留一起清掉
    url.searchParams.delete('tab')
    url.searchParams.delete('game')
    url.searchParams.delete('source')
    url.searchParams.delete('view')
    url.searchParams.delete('id')
    url.searchParams.delete('q')
    url.searchParams.delete('keyword')
    url.searchParams.delete('keywords')
    if (tab === 'games') url.hash = ''
  }
  window.history.replaceState(window.history.state, '', url)
})

/** Cos 元信息只预热一次；失败静默（正式进入时 CosGallery 会重试并给出错误提示） */
let cosMetaWarmed = false
const warmCosMeta = () => {
  if (cosMetaWarmed) return
  cosMetaWarmed = true
  void loadCosMeta().catch(() => {
    // 预热失败无需打扰用户
  })
}

/** Pixiv 只预热一次：先取异步 chunk 与运行时配置（papi 基址 / 图片反代），点开时首屏能直接出图 */
let pixivWarmed = false
const warmPixiv = () => {
  if (pixivWarmed) return
  pixivWarmed = true
  // 预取 chunk 与配置；失败静默（正式进入时 PixivPanel 会重试并给出错误提示）
  void import('../components/pixiv/PixivPanel.vue').catch(() => {
    // chunk 拉取失败无需打扰用户
  })
  void loadPixivConfig().catch(() => {
    // 预热失败无需打扰用户
  })
}

/** EntTabs 是子组件，不额外加 emits：在容器上做事件代理判断是否落在 Cos / Pixiv 页签上 */
const isTabTarget = (target: EventTarget | null, id: string): boolean =>
  target instanceof Element && target.closest(id) !== null

const onTabsPointerOver = (event: Event) => {
  if (!cosMetaWarmed && isTabTarget(event.target, '#ent-tab-cos')) warmCosMeta()
  if (!pixivWarmed && isTabTarget(event.target, '#ent-tab-pixiv')) warmPixiv()
}

const onTabsFocusIn = (event: Event) => {
  if (!cosMetaWarmed && isTabTarget(event.target, '#ent-tab-cos')) warmCosMeta()
  if (!pixivWarmed && isTabTarget(event.target, '#ent-tab-pixiv')) warmPixiv()
}

interface GameEntry {
  key: string
  title: string
  subtitle: string
  /** 视觉框底部的英文代号 */
  code: string
  description: string
  href: string
  /** 源码仓库；闭源作品不填，模板里会隐藏「查看源码」 */
  repo?: string
  icon: string
  /** 原作（原作者 + GitHub 主页） */
  author: string
  /** 作者主页；没有公开主页时留空，只显示名字 */
  authorUrl?: string
  /** 闭源作品：不展示仓库链接 */
  closedSource?: boolean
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
  {
    key: 'brave-dont-romance',
    title: '勇者请别攻略队友！',
    subtitle: 'AI 视觉小说 · 网页移植版',
    code: 'BRAVE DONT ROMANCE',
    description:
      '免费非官方同人视觉小说：11,585 个剧情节点、41 个选择点、90 条分支，剧本与美术由 AI 辅助制作、配乐由 Suno 生成；网页移植版首屏约 5 MB，打开即玩。',
    href: 'https://aigalgame.ailian.kdns.fr/',
    closedSource: true,
    icon: '/img/tools/brave-dont-romance.webp',
    author: 'XplayerMY',
    meta: [
      { label: '类型', value: '视觉小说', icon: 'grid' },
      { label: '平台', value: '浏览器', icon: 'monitor' },
      { label: '性质', value: '同人 · 闭源', icon: 'users' },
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

      <!-- 首次 hover / focus Cos / Pixiv 页签时预取数据：点开时能立刻出内容 -->
      <div @mouseover="onTabsPointerOver" @focusin="onTabsFocusIn">
        <EntTabs v-model:active="activeTab" />
      </div>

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
                    v-if="item.authorUrl"
                    :href="item.authorUrl"
                    type="physical"
                    class="gf-author"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ item.author }}</ZLink>
                  <span v-else class="gf-author">{{ item.author }}</span>
                </ZTag>
              </li>
            </ul>

            <div class="gf-actions">
              <ZButton type="physical" size="large" class="gf-play" @click="openExternal(item.href)">
                开始游戏
                <ZIcon name="arrow-right" class="gf-action-icon" />
              </ZButton>
              <ZLink
                v-if="item.repo && !item.closedSource"
                :href="item.repo"
                class="gf-repo"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ZIcon name="arrow-right" class="gf-action-icon" />
                查看源码
              </ZLink>
              <span v-else-if="item.closedSource" class="gf-repo gf-repo--closed">闭源作品</span>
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

      <!-- ===== 页签三：Cos 画廊（数据来自 CosGallery 公开只读 API） ===== -->
      <section
        v-show="activeTab === 'cos'"
        id="ent-panel-cos"
        class="ent-section"
        role="tabpanel"
        aria-labelledby="ent-tab-cos"
      >
        <CosGallery v-if="cosMounted" />
      </section>

      <!-- ===== 页签四：Pixiv（数据来自 pixiv-app-api，经 papi 反代） ===== -->
      <section
        v-show="activeTab === 'pixiv'"
        id="ent-panel-pixiv"
        class="ent-section"
        role="tabpanel"
        aria-labelledby="ent-tab-pixiv"
      >
        <PixivPanel v-if="pixivMounted" />
      </section>
    </div>
  </DefaultLayout>
</template>
