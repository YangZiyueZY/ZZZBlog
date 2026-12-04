<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { commentsKey } from '../../composables/useComments'
import { formatAbsoluteTime, formatRelativeTime, type CommentDTO } from '../../lib/comments'
import CommentAvatar from './CommentAvatar.vue'
import CommentForm from './CommentForm.vue'

const props = withDefaults(
  defineProps<{
    comment: CommentDTO
    depth?: number
  }>(),
  { depth: 0 },
)

const comments = inject(commentsKey)
if (!comments) throw new Error('CommentItem 必须在评论区上下文中使用')
const controller = comments

const replying = ref(false)
const now = ref(0)
let timer: number | undefined

onMounted(() => {
  now.value = Date.now()
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 60_000)
})

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer)
})

const timeLabel = computed(() =>
  now.value ? formatRelativeTime(props.comment.createdAt, now.value) : formatAbsoluteTime(props.comment.createdAt),
)
const timeTitle = computed(() => formatAbsoluteTime(props.comment.createdAt))
const depthClass = computed(() => 'comment-item--d' + Math.min(props.depth, 3))
const likeBusy = computed(() => controller.likeBusyIds.value.includes(props.comment.id))
const avatarSrc = computed(() => controller.commentAvatar(props.comment))

/** 双保险：后端已只允许 http/https，这里再挡一次 javascript:/data: 之类的历史脏数据 */
const safeUrl = computed(() => {
  const url = props.comment.url
  return url && /^https?:\/\//i.test(url) ? url : null
})

function toggleReply() {
  replying.value = !replying.value
}

function handleLiked() {
  if (likeBusy.value) return
  void controller.toggleLike(props.comment)
}
</script>

<template>
  <article :id="'comment-' + comment.id" class="comment-item" :class="depthClass">
    <CommentAvatar
      :name="comment.name"
      :src="avatarSrc"
      :is-admin="comment.isAdmin"
      :small="depth > 0"
    />

    <div class="comment-item__main">
      <header class="comment-head">
        <a
          v-if="safeUrl"
          class="comment-name"
          :href="safeUrl"
          target="_blank"
          rel="nofollow noopener noreferrer"
        >{{ comment.name }}</a>
        <span v-else class="comment-name">{{ comment.name }}</span>

        <span v-if="comment.isAdmin" class="comment-badge comment-badge--admin">站长</span>
        <span v-if="comment.isPinned" class="comment-badge">置顶</span>
        <span v-if="comment.replyTo" class="comment-replyto">↳ @{{ comment.replyTo }}</span>

        <time class="comment-time" :datetime="comment.createdAt" :title="timeTitle">{{ timeLabel }}</time>
      </header>

      <div class="comment-body" v-html="comment.contentHtml"></div>

      <footer class="comment-actions">
        <button
          v-if="controller.likeEnabled.value"
          class="comment-action"
          :class="{ 'is-liked': comment.liked, 'is-busy': likeBusy }"
          type="button"
          :aria-pressed="comment.liked"
          :aria-label="comment.liked ? '取消点赞' : '点赞'"
          :disabled="likeBusy"
          @click="handleLiked"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path
              d="M12 20.5s-7.5-4.6-7.5-9.6A4.4 4.4 0 0 1 12 7.9a4.4 4.4 0 0 1 7.5 3c0 5-7.5 9.6-7.5 9.6Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
            />
          </svg>
          <span>{{ comment.likes }}</span>
        </button>

        <button
          class="comment-action"
          type="button"
          :aria-expanded="replying"
          @click="toggleReply"
        >
          <span aria-hidden="true">↳</span>
          {{ replying ? '收起' : '回复' }}
        </button>
      </footer>

      <div v-if="replying" class="comment-replybox">
        <CommentForm
          compact
          :parent-id="comment.id"
          :parent-name="comment.name"
          @submitted="replying = false"
          @cancel="replying = false"
        />
      </div>

      <div v-if="comment.replies && comment.replies.length" class="comment-replies">
        <CommentItem
          v-for="reply in comment.replies"
          :key="reply.id"
          :comment="reply"
          :depth="depth + 1"
        />
      </div>
    </div>
  </article>
</template>
