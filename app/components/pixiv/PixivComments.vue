<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PixivComment } from '../../../src/types/pixiv'
import { loadIllustComments, pixivAsset, PixivApiError } from '../../lib/pixiv'

/**
 * 作品评论区（只读）。
 *
 * - 数据：/v3/illust/comments?illust_id=&offset=（v1/v2 已 404，实测只有 v3 可用）；
 * - 站内不能发评论，只展示 Pixiv 上已有评论；翻页用「加载更多」；
 * - 评论者头像走 pixivAsset()（s.pximg.net / i.pximg.net 都重写到图片反代）；
 * - 点头像 / 昵称 → emit open-user，由 PixivPanel 打开用户主页。
 */
const props = defineProps<{ illustId: string }>()
const emit = defineEmits<{ (event: 'open-user', id: string): void }>()

const comments = ref<PixivComment[]>([])
const status = ref<'loading' | 'ready' | 'error'>('loading')
const error = ref('')
const hasMore = ref(false)
const loadingMore = ref(false)

let controller: AbortController | null = null
const isAbort = (value: unknown) => (value as { name?: string } | null)?.name === 'AbortError'

function messageOf(value: unknown): string {
  if (value instanceof PixivApiError) return value.display || '评论加载失败'
  if (value instanceof Error) return value.message || '评论加载失败'
  return '评论加载失败'
}

async function loadFirst() {
  const id = props.illustId.trim()
  if (!id) {
    comments.value = []
    status.value = 'ready'
    return
  }
  controller?.abort()
  controller = new AbortController()
  status.value = 'loading'
  error.value = ''
  try {
    const page = await loadIllustComments(id, { signal: controller.signal })
    comments.value = page.comments
    hasMore.value = Boolean(page.nextUrl) || page.comments.length >= 30
    status.value = 'ready'
  } catch (reason) {
    if (isAbort(reason)) return
    error.value = messageOf(reason)
    status.value = 'error'
  }
}

async function loadMore() {
  if (loadingMore.value || !hasMore.value || status.value !== 'ready') return
  const id = props.illustId.trim()
  if (!id) return
  loadingMore.value = true
  controller?.abort()
  controller = new AbortController()
  try {
    const page = await loadIllustComments(id, {
      offset: comments.value.length,
      signal: controller.signal,
    })
    const seen = new Set(comments.value.map((item) => item.id))
    comments.value = [...comments.value, ...page.comments.filter((item) => !seen.has(item.id))]
    hasMore.value = Boolean(page.nextUrl)
  } catch (reason) {
    if (!isAbort(reason)) error.value = messageOf(reason)
  } finally {
    loadingMore.value = false
  }
}

watch(() => props.illustId, () => { void loadFirst() })
onMounted(() => { void loadFirst() })
onBeforeUnmount(() => { controller?.abort() })

const loadedCount = computed(() => comments.value.length)
const initial = (name: string) => (name || '?').slice(0, 1)

function formatCommentDate(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}
</script>

<template>
  <section class="pxv-comments" aria-label="Pixiv 评论（只读）">
    <header class="pxv-comments-head">
      <p class="pxv-kicker"><span class="pxv-kicker-mark" aria-hidden="true">//</span>COMMENTS</p>
      <p class="pxv-comments-meta">
        <span v-if="status === 'ready'">已加载 {{ loadedCount }} 条</span>
        <span class="pxv-comments-readonly">只读 · 站内不能发布评论</span>
      </p>
    </header>

    <div v-if="status === 'loading'" class="pxv-comments-skeleton" aria-busy="true">
      <p v-for="index in 3" :key="index" class="pxv-comment-skel"></p>
    </div>

    <div v-else-if="status === 'error'" class="pxv-comments-state" role="alert">
      <p>评论加载失败：{{ error }}</p>
      <button type="button" class="pxv-comments-retry" @click="loadFirst">重试</button>
    </div>

    <p v-else-if="!comments.length" class="pxv-comments-empty">
      这件作品还没有评论。去 <a :href="'https://www.pixiv.net/artworks/' + props.illustId" target="_blank" rel="noopener noreferrer">Pixiv 原帖</a> 看看吧。
    </p>

    <ul v-else class="pxv-comment-list">
      <li v-for="comment in comments" :key="comment.id" class="pxv-comment">
        <button
          class="pxv-comment-avatar"
          type="button"
          :aria-label="'查看 ' + (comment.user.name || '评论者') + ' 的主页'"
          @click="emit('open-user', comment.user.id)"
        >
          <img
            v-if="comment.user.avatar"
            :src="pixivAsset(comment.user.avatar)"
            alt=""
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
          />
          <span v-else class="pxv-comment-avatar-fallback" aria-hidden="true">{{ initial(comment.user.name) }}</span>
        </button>

        <div class="pxv-comment-main">
          <p class="pxv-comment-head">
            <button class="pxv-comment-name" type="button" @click="emit('open-user', comment.user.id)">
              {{ comment.user.name || '匿名用户' }}
            </button>
            <span v-if="comment.user.account" class="pxv-comment-account">@{{ comment.user.account }}</span>
            <time class="pxv-comment-time">{{ formatCommentDate(comment.date) }}</time>
          </p>
          <p class="pxv-comment-text">{{ comment.text }}</p>
          <p v-if="comment.hasReplies" class="pxv-comment-note">// 这条评论有回复，站内暂不展开</p>
        </div>
      </li>
    </ul>

    <div v-if="status === 'ready' && (hasMore || loadingMore)" class="pxv-comments-more">
      <button type="button" class="pxv-comments-more-btn" :disabled="loadingMore" @click="loadMore">
        {{ loadingMore ? '加载中…' : '加载更多评论' }}
      </button>
    </div>
  </section>
</template>
