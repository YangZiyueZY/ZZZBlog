<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PixivIllust, PixivUserProfile } from '../../../src/types/pixiv'
import { loadUserIllusts, loadUserProfile, pixivAsset, PixivApiError } from '../../lib/pixiv'
import { getScroller } from '../../lib/scroll'
import { userUrl } from './format'
import PixivCard from './PixivCard.vue'

/**
 * Pixiv 用户主页（全屏层，z-index 低于作品详情 / 灯箱）。
 *
 * - 资料：/v1/user/detail?user_id=；作品：/v1/user/illusts?user_id=&type=illust|manga&offset=
 * - 头像 / 主页背景走 pixivAsset()（无尺寸段的 pximg 资源只换域名）；
 * - 打开时锁 #app-scroll，Esc / 关闭按钮退出，焦点还原；
 * - 点作品卡片 emit select，由 PixivPanel 在其上层打开作品详情（关闭详情后回到本页）。
 */
const props = defineProps<{
  userId: string
  /** 上层打开了作品详情 / 灯箱时，本层不再响应 Esc，避免一次按键关两层 */
  paused?: boolean
}>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'select', id: string): void
}>()

type LoadState = 'loading' | 'ready' | 'error'
type WorkType = 'illust' | 'manga'

const profile = ref<PixivUserProfile | null>(null)
const profileStatus = ref<LoadState>('loading')
const profileError = ref('')

const works = ref<PixivIllust[]>([])
const worksStatus = ref<LoadState>('loading')
const worksError = ref('')
const workType = ref<WorkType>('illust')
const hasMore = ref(false)
const loadingMore = ref(false)

let profileController: AbortController | null = null
let worksController: AbortController | null = null

const isAbort = (value: unknown) => (value as { name?: string } | null)?.name === 'AbortError'

function messageOf(value: unknown): string {
  if (value instanceof PixivApiError) return value.display || '用户信息加载失败'
  if (value instanceof Error) return value.message || '用户信息加载失败'
  return '用户信息加载失败'
}

const avatar = computed(() => (profile.value ? pixivAsset(profile.value.avatar) : ''))
const background = computed(() => (profile.value && profile.value.background ? pixivAsset(profile.value.background) : ''))
const source = computed(() => userUrl(props.userId))
const stats = computed(() => (profile.value ? profile.value.stats : null))

async function loadProfile() {
  const id = props.userId.trim()
  if (!id) return
  profileController?.abort()
  profileController = new AbortController()
  profileStatus.value = 'loading'
  profileError.value = ''
  try {
    const data = await loadUserProfile(id, { signal: profileController.signal })
    if (!data) {
      profileError.value = '用户资料结构不完整'
      profileStatus.value = 'error'
      return
    }
    profile.value = data
    profileStatus.value = 'ready'
  } catch (reason) {
    if (isAbort(reason)) return
    profileError.value = messageOf(reason)
    profileStatus.value = 'error'
  }
}

async function loadWorks(options: { append?: boolean } = {}) {
  const id = props.userId.trim()
  if (!id) return
  worksController?.abort()
  worksController = new AbortController()
  if (!options.append) {
    works.value = []
    worksStatus.value = 'loading'
    worksError.value = ''
  } else {
    loadingMore.value = true
  }
  try {
    const page = await loadUserIllusts(id, workType.value, {
      offset: options.append ? works.value.length : undefined,
      signal: worksController.signal,
    })
    const seen = new Set(works.value.map((item) => item.id))
    works.value = options.append ? [...works.value, ...page.illusts.filter((item) => !seen.has(item.id))] : page.illusts
    hasMore.value = Boolean(page.nextUrl)
    worksStatus.value = 'ready'
  } catch (reason) {
    if (isAbort(reason)) return
    if (options.append) worksError.value = messageOf(reason)
    else {
      worksError.value = messageOf(reason)
      worksStatus.value = 'error'
    }
  } finally {
    loadingMore.value = false
  }
}

function switchType(next: WorkType) {
  if (workType.value === next) return
  workType.value = next
  void loadWorks()
}

function retryProfile() { void loadProfile() }
function retryWorks() { void loadWorks() }

/* ===== 键盘 / 滚动锁 / 焦点 ===== */
const closeRef = ref<HTMLButtonElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)
let scrollEl: HTMLElement | null = null
let prevOverflow = ''
let lastActive: HTMLElement | null = null

function onKeydown(event: KeyboardEvent) {
  if (props.paused) return
  if (event.key !== 'Escape' && event.key !== 'Esc') return
  event.preventDefault()
  emit('close')
}

onMounted(() => {
  lastActive = document.activeElement instanceof HTMLElement ? document.activeElement : null
  scrollEl = getScroller()
  if (scrollEl) {
    prevOverflow = scrollEl.style.overflow
    scrollEl.style.overflow = 'hidden'
  }
  document.addEventListener('keydown', onKeydown)
  void nextTick(() => closeRef.value?.focus())
  void loadProfile()
  void loadWorks()
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  if (scrollEl) scrollEl.style.overflow = prevOverflow
  scrollEl = null
  profileController?.abort()
  worksController?.abort()
  lastActive?.focus()
  lastActive = null
})

watch(() => props.userId, () => {
  profile.value = null
  void loadProfile()
  void loadWorks()
  if (scrollRef.value) scrollRef.value.scrollTop = 0
})

const initial = (name: string) => (name || '?').slice(0, 1)
</script>

<template>
  <Teleport to="body">
    <div class="pxv-user" role="dialog" aria-modal="true" :aria-label="`用户主页：${profile ? profile.name : props.userId}`">
      <header class="pxv-user-bar">
        <p class="pxv-detail-kicker">
          <span class="pxv-detail-mark" aria-hidden="true">//</span>
          <span class="pxv-detail-count">USER PROFILE</span>
          <template v-if="profile">
            <span class="pxv-detail-dot" aria-hidden="true"></span>
            <span class="pxv-detail-kind">{{ profile.name }}</span>
          </template>
        </p>
        <button
          ref="closeRef"
          class="pxv-detail-close"
          type="button"
          aria-label="关闭用户主页"
          title="关闭（Esc）"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6.5 6.5 17.5 17.5" />
            <path d="M17.5 6.5 6.5 17.5" />
          </svg>
        </button>
      </header>

      <div ref="scrollRef" class="pxv-user-scroll">
        <div v-if="profileStatus === 'loading'" class="pxv-user-hero pxv-user-hero--loading" aria-busy="true">
          <span class="pxv-user-avatar-skel"></span>
          <div class="pxv-user-copy-skel">
            <span class="pxv-user-line-skel"></span>
            <span class="pxv-user-line-skel pxv-user-line-skel--short"></span>
          </div>
        </div>

        <div v-else-if="profileStatus === 'error'" class="pxv-user-state" role="alert">
          <p>用户资料加载失败：{{ profileError }}</p>
          <button type="button" class="pxv-detail-retry" @click="retryProfile">重试</button>
        </div>

        <template v-else-if="profile">
          <section class="pxv-user-hero">
            <div v-if="background" class="pxv-user-cover" aria-hidden="true">
              <img :src="background" alt="" decoding="async" referrerpolicy="no-referrer" />
            </div>
            <div class="pxv-user-identity">
              <span class="pxv-user-avatar">
                <img v-if="avatar" :src="avatar" alt="" decoding="async" referrerpolicy="no-referrer" />
                <span v-else aria-hidden="true">{{ initial(profile.name) }}</span>
              </span>
              <div class="pxv-user-copy">
                <h2 class="pxv-user-name">{{ profile.name || '未命名用户' }}</h2>
                <p class="pxv-user-account">
                  <span v-if="profile.account">@{{ profile.account }}</span>
                  <span v-if="profile.isPremium" class="pxv-user-premium">PREMIUM</span>
                </p>
                <p v-if="profile.bio" class="pxv-user-bio">{{ profile.bio }}</p>
                <p v-else class="pxv-user-bio pxv-user-bio--empty">这位用户没有填写简介。</p>
              </div>
              <a
                v-if="source"
                class="pxv-detail-btn pxv-user-pixiv"
                :href="source"
                target="_blank"
                rel="noopener noreferrer"
              >在 Pixiv 打开</a>
            </div>

            <dl class="pxv-user-stats">
              <div class="pxv-user-stat"><dt>插画</dt><dd>{{ stats ? stats.illusts : 0 }}</dd></div>
              <div class="pxv-user-stat"><dt>漫画</dt><dd>{{ stats ? stats.manga : 0 }}</dd></div>
              <div class="pxv-user-stat"><dt>关注</dt><dd>{{ stats ? stats.following : 0 }}</dd></div>
              <div class="pxv-user-stat"><dt>公开收藏</dt><dd>{{ stats ? stats.bookmarksPublic : 0 }}</dd></div>
            </dl>

            <p v-if="profile.region || profile.birth || profile.job" class="pxv-user-facts">
              <span v-if="profile.region">{{ profile.region }}</span>
              <span v-if="profile.birth">{{ profile.birth }}</span>
              <span v-if="profile.job">{{ profile.job }}</span>
            </p>
          </section>

          <section class="pxv-user-works" aria-label="用户作品">
            <header class="pxv-user-works-head">
              <p class="pxv-kicker"><span class="pxv-kicker-mark" aria-hidden="true">//</span>WORKS</p>
              <div class="pxv-user-tabs" role="tablist" aria-label="作品类型">
                <button
                  type="button"
                  role="tab"
                  class="pxv-user-tab"
                  :class="{ 'is-active': workType === 'illust' }"
                  :aria-selected="workType === 'illust'"
                  @click="switchType('illust')"
                >插画</button>
                <button
                  type="button"
                  role="tab"
                  class="pxv-user-tab"
                  :class="{ 'is-active': workType === 'manga' }"
                  :aria-selected="workType === 'manga'"
                  @click="switchType('manga')"
                >漫画</button>
              </div>
            </header>

            <div v-if="worksStatus === 'loading'" class="pxv-user-grid pxv-user-grid--skeleton" aria-busy="true">
              <span v-for="index in 8" :key="index" class="pxv-user-card-skel"></span>
            </div>

            <div v-else-if="worksStatus === 'error'" class="pxv-user-state" role="alert">
              <p>作品加载失败：{{ worksError }}</p>
              <button type="button" class="pxv-detail-retry" @click="retryWorks">重试</button>
            </div>

            <p v-else-if="!works.length" class="pxv-user-empty">这位用户还没有公开的{{ workType === 'manga' ? '漫画' : '插画' }}。</p>

            <div v-else class="pxv-user-grid">
              <PixivCard v-for="item in works" :key="item.id" :illust="item" @open="emit('select', $event)" />
            </div>

            <div v-if="worksStatus === 'ready' && hasMore" class="pxv-comments-more">
              <button type="button" class="pxv-comments-more-btn" :disabled="loadingMore" @click="loadWorks({ append: true })">
                {{ loadingMore ? '加载中…' : '加载更多作品' }}
              </button>
            </div>
            <p v-if="worksError && worksStatus === 'ready'" class="pxv-user-more-error">{{ worksError }}</p>
          </section>
        </template>
      </div>
    </div>
  </Teleport>
</template>
