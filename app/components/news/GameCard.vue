<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  formatDateShort,
  formatDateTime,
  typeLabel,
  type GameCard,
  type MediaItem,
} from '../../lib/gamenews'
import { assetCandidates, useImageCdn } from '../../lib/imageCdn'
import MediaPlayer from './MediaPlayer.vue'

const props = defineProps<{ game: GameCard }>()

const { cdn: imageCdn } = useImageCdn()

/* ===== 游戏图标：首字垫底，加载完成淡入；按当前图床生成候选地址 ===== */
const iconSources = computed(() => {
  const urls: string[] = []
  for (const source of props.game.icons) {
    for (const url of assetCandidates(source)) {
      if (!urls.includes(url)) urls.push(url)
    }
  }
  return urls
})

const iconIndex = ref(0)
const iconBroken = ref(false)
const iconLoaded = ref(false)
const icon = computed(() => (iconBroken.value ? '' : iconSources.value[iconIndex.value] ?? ''))

const onIconLoad = () => {
  iconLoaded.value = true
}
const onIconError = () => {
  iconLoaded.value = false
  if (iconIndex.value < iconSources.value.length - 1) {
    iconIndex.value += 1
    return
  }
  iconBroken.value = true
}

/* ===== 版本倒计时 ===== */
const nextAnnounced = computed(() => !/暂未公布|待定档|待公布/.test(props.game.nextVersion))

/* ===== 官方影像预览 ===== */
const previewMedia = ref<MediaItem | null>(null)
const posterIndex = ref<Record<string, number>>({})
const posterBroken = ref<Record<string, boolean>>({})
const posterLoaded = ref<Record<string, boolean>>({})

const onPosterLoad = (item: MediaItem) => {
  posterLoaded.value = { ...posterLoaded.value, [item.id]: true }
}

/** 影像封面同样按当前图床生成候选地址 */
const posterSources = (item: MediaItem): string[] => {
  const urls: string[] = []
  for (const source of item.posters) {
    for (const url of assetCandidates(source)) {
      if (!urls.includes(url)) urls.push(url)
    }
  }
  return urls
}

const posterFor = (item: MediaItem): string => {
  if (posterBroken.value[item.id]) return ''
  return posterSources(item)[posterIndex.value[item.id] ?? 0] ?? ''
}
const onPosterError = (item: MediaItem) => {
  const sources = posterSources(item)
  const index = posterIndex.value[item.id] ?? 0
  if (index < sources.length - 1) {
    posterIndex.value = { ...posterIndex.value, [item.id]: index + 1 }
    return
  }
  posterBroken.value = { ...posterBroken.value, [item.id]: true }
  posterLoaded.value = { ...posterLoaded.value, [item.id]: true }
}

// 切换图床后重置降级状态，让图片重新从新图床加载
watch(imageCdn, () => {
  iconIndex.value = 0
  iconBroken.value = false
  iconLoaded.value = false
  posterIndex.value = {}
  posterBroken.value = {}
  posterLoaded.value = {}
})

/* ===== 活动状态色 ===== */
const statusClass = (status: string): string => {
  if (status === '进行中') return 'is-live'
  if (status === '即将开始') return 'is-soon'
  // 「时间待定」没有确定日期，别按已结束上灰色，用中性色避免误导
  if (status === '时间待定') return 'is-pending'
  return 'is-ended'
}
</script>

<template>
  <article class="game-card" :style="{ '--vendor-color': game.publisherColor }">
    <!-- 身份 -->
    <header class="game-head">
      <span class="game-icon" :class="{ 'is-loaded': iconLoaded, 'is-broken': iconBroken }">
        <span class="game-icon-letter" aria-hidden="true">{{ game.name.slice(0, 1) }}</span>
        <span class="cover-loading" aria-hidden="true">
          <span class="cover-loading-anim"></span>
        </span>
        <img
          v-if="icon"
          :src="icon"
          alt=""
          loading="lazy"
          decoding="async"
          referrerpolicy="no-referrer"
          @load="onIconLoad"
          @error="onIconError"
        />
      </span>

      <div class="game-heading">
        <h3 class="game-name">{{ game.name }}</h3>
        <p class="game-sub">
          <span class="game-publisher">{{ game.publisherName }}</span>
          <span class="game-stage" :class="{ 'is-prelaunch': game.stage === 'prelaunch' }">{{ game.stageLabel }}</span>
        </p>
      </div>

      <a
        v-if="game.officialUrl"
        class="game-official"
        :href="game.officialUrl"
        target="_blank"
        rel="noopener noreferrer"
      >官方号 ↗</a>
    </header>

    <!-- 版本速览 -->
    <div class="game-stats">
      <div class="game-stat">
        <span class="game-stat-label">当前版本</span>
        <strong class="game-stat-value">{{ game.currentVersion }}</strong>
        <span v-if="game.currentVersionDays" class="game-stat-note">已开 {{ game.currentVersionDays }} 天</span>
      </div>
      <div class="game-stat">
        <span class="game-stat-label">下个节点</span>
        <strong class="game-stat-value">{{ game.nextNodeLabel || '—' }}</strong>
        <span v-if="game.nextNodeAt" class="game-stat-note">{{ formatDateShort(game.nextNodeAt) }}</span>
      </div>
      <div class="game-stat">
        <span class="game-stat-label">下一版本</span>
        <template v-if="nextAnnounced && game.daysToNextVersion !== null">
          <strong class="game-stat-value game-stat-value--accent">{{ game.daysToNextVersion }} 天后</strong>
          <span class="game-stat-note">{{ game.nextVersion }}</span>
        </template>
        <template v-else>
          <strong class="game-stat-value">{{ game.nextVersion }}</strong>
          <span class="game-stat-note">待公布</span>
        </template>
      </div>
    </div>

    <!-- 前瞻 -->
    <component
      :is="game.previewReplayUrl ? 'a' : 'div'"
      v-if="game.previewTitle"
      class="game-preview"
      :href="game.previewReplayUrl || undefined"
      :target="game.previewReplayUrl ? '_blank' : undefined"
      :rel="game.previewReplayUrl ? 'noopener noreferrer' : undefined"
    >
      <span class="game-preview-mark" aria-hidden="true">▣</span>
      <span class="game-preview-body">
        <strong class="game-preview-title">{{ game.previewTitle }}</strong>
        <span v-if="game.previewAt" class="game-preview-time">{{ formatDateTime(game.previewAt) }}</span>
      </span>
      <span v-if="game.previewReplayUrl" class="game-preview-link" aria-hidden="true">回放 ↗</span>
    </component>

    <!-- 官方影像 -->
    <section v-if="game.media.length" class="game-section">
      <header class="game-section-head">
        <h4>官方影像</h4>
        <span>共 {{ game.mediaCount }} 部</span>
      </header>

      <div class="game-media-grid">
        <button
          v-for="item in game.media"
          :key="item.id"
          class="game-media"
          type="button"
          @click="previewMedia = item"
        >
          <span class="game-media-thumb" :class="{ 'is-loaded': posterLoaded[item.id] || !posterFor(item) }">
            <span class="cover-loading" aria-hidden="true">
              <span class="cover-loading-anim"></span>
            </span>
            <img
              v-if="posterFor(item)"
              :src="posterFor(item)"
              :alt="item.title"
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
              @load="onPosterLoad(item)"
              @error="onPosterError(item)"
            />
            <span v-else class="game-media-fallback">{{ item.categoryLabel }}</span>
            <span v-if="item.duration" class="game-media-duration">{{ item.duration }}</span>
            <span class="game-media-play" aria-hidden="true">▶</span>
          </span>
          <span class="game-media-meta">
            <em>{{ item.categoryLabel }}</em>
            <time>{{ formatDateTime(item.publishedAt) }}</time>
          </span>
          <span class="game-media-title">{{ item.title }}</span>
        </button>
      </div>
    </section>

    <!-- 限定卡池 -->
    <section v-if="game.banners.length" class="game-section">
      <header class="game-section-head">
        <h4>限定卡池</h4>
        <span>{{ game.banners.length }} 个</span>
      </header>

      <div v-for="(banner, index) in game.banners" :key="`${banner.poolName}-${index}`" class="game-banner">
        <div class="game-banner-main">
          <span class="game-banner-type">{{ banner.typeLabel || '卡池' }}</span>
          <span class="game-banner-chars">{{ banner.characters.join('、') || banner.poolName }}</span>
          <span v-if="banner.daysRemaining !== null" class="game-banner-days">剩 {{ banner.daysRemaining }} 天</span>
        </div>
        <div class="game-banner-sub">
          <span class="game-banner-pool">{{ banner.poolName }}</span>
          <span v-if="banner.endAt">至 {{ formatDateShort(banner.endAt) }}</span>
        </div>
      </div>
    </section>

    <!-- 协定卡池（异环「限定棋盘」）：与角色限定池分开渲染，避免混排 -->
    <section v-if="game.pactBanners.length" class="game-section">
      <header class="game-section-head">
        <h4>协定卡池</h4>
        <span>{{ game.pactBanners.length }} 个</span>
      </header>

      <div v-for="(banner, index) in game.pactBanners" :key="`pact-${banner.poolName}-${index}`" class="game-banner">
        <div class="game-banner-main">
          <span class="game-banner-type">{{ banner.typeLabel || '协定' }}</span>
          <span class="game-banner-chars">{{ banner.characters.join('、') || banner.poolName }}</span>
          <span v-if="banner.daysRemaining !== null" class="game-banner-days">剩 {{ banner.daysRemaining }} 天</span>
        </div>
        <div class="game-banner-sub">
          <span class="game-banner-pool">{{ banner.poolName }}</span>
          <span v-if="banner.endAt">至 {{ formatDateShort(banner.endAt) }}</span>
        </div>
      </div>
    </section>

    <!-- 限定卡池（当季奇物）：星布谷地「星海唤舟 / 奇兑」，抽兑的是外观而不是角色 -->
    <section v-if="game.curios.length" class="game-section">
      <header class="game-section-head">
        <h4>限定卡池（当季奇物）</h4>
        <span>{{ game.curios.length }} 个</span>
      </header>

      <div v-for="curio in game.curios" :key="curio.id" class="game-banner">
        <div class="game-banner-main">
          <span class="game-banner-type">{{ curio.kindLabel || '奇物' }}</span>
          <span class="game-banner-chars">{{ curio.items.join('、') || curio.poolName }}</span>
          <span v-if="curio.daysRemaining !== null" class="game-banner-days">剩 {{ curio.daysRemaining }} 天</span>
        </div>
        <div class="game-banner-sub">
          <span class="game-banner-pool">
            {{ curio.poolName }}<template v-if="curio.channelLabel"> · {{ curio.channelLabel }}</template>
          </span>
          <span v-if="curio.endAt">至 {{ formatDateShort(curio.endAt) }}</span>
        </div>
      </div>
    </section>

    <!-- 当前活动 -->
    <section v-if="game.events.length" class="game-section">
      <header class="game-section-head">
        <h4>当前活动</h4>
        <span>{{ game.events.length }} 项</span>
      </header>

      <div v-for="event in game.events" :key="event.title" class="game-event">
        <span class="game-event-status" :class="statusClass(event.status)">{{ event.status }}</span>
        <span class="game-event-body">
          <a
            v-if="event.url"
            class="game-event-title"
            :href="event.url"
            target="_blank"
            rel="noopener noreferrer"
          >{{ event.title }}</a>
          <strong v-else class="game-event-title">{{ event.title }}</strong>
          <span v-if="event.note" class="game-event-note">{{ event.note }}</span>
        </span>
        <span v-if="event.daysRemaining !== null" class="game-event-days">剩 {{ event.daysRemaining }} 天</span>
      </div>
    </section>

    <!-- 角色生日 -->
    <section v-if="game.birthdays.length" class="game-section">
      <header class="game-section-head">
        <h4>角色生日</h4>
        <span>{{ game.birthdays.length }} 位</span>
      </header>

      <div v-for="birthday in game.birthdays" :key="`${birthday.character}-${birthday.monthDay}`" class="game-birthday">
        <strong class="game-birthday-name">{{ birthday.character }}</strong>
        <span class="game-birthday-date">{{ birthday.monthDay }}</span>
        <span class="game-birthday-note">{{ birthday.note }}</span>
        <a
          v-if="birthday.url"
          class="game-birthday-link"
          :href="birthday.url"
          target="_blank"
          rel="noopener noreferrer"
        >贺图 ↗</a>
      </div>
    </section>

    <!-- 最新动态（列表可滚动） -->
    <section class="game-section game-section--news">
      <header class="game-section-head">
        <h4>最新动态</h4>
        <span>{{ game.news.length }} 条</span>
      </header>

      <div class="game-news-list" tabindex="0" aria-label="官方动态列表">
        <a
          v-for="item in game.news"
          :key="item.id"
          class="game-news-item"
          :href="item.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span class="game-news-type" :class="`is-${item.type}`">{{ typeLabel(item.type) }}</span>
          <span class="game-news-title">{{ item.title }}</span>
          <time class="game-news-time">{{ formatDateTime(item.publishedAt) }}</time>
        </a>
        <p v-if="!game.news.length" class="game-news-empty">近期暂无官方动态</p>
      </div>
    </section>

    <MediaPlayer v-if="previewMedia" :item="previewMedia" @close="previewMedia = null" />
  </article>
</template>
