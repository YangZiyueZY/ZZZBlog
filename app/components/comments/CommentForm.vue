<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { commentsKey } from '../../composables/useComments'
import type { NewComment } from '../../lib/comments'

const props = withDefaults(
  defineProps<{
    parentId?: number
    parentName?: string
    compact?: boolean
  }>(),
  { parentId: undefined, parentName: '', compact: false },
)

const emit = defineEmits<{
  (event: 'submitted', payload: { pending: boolean }): void
  (event: 'cancel'): void
}>()

const comments = inject(commentsKey)
if (!comments) throw new Error('CommentForm 必须在评论区上下文中使用')
const controller = comments

const name = ref('')
const email = ref('')
const url = ref('')
const content = ref('')
const honeypot = ref('')
const remember = ref(true)
const formError = ref('')
const showEmoji = ref(false)
// SSG 阶段 useId 的计数器会跨页面累加、与客户端不一致，这里用父评论 id 生成稳定唯一值
const emojiPanelId = 'comment-emoji-' + (props.parentId ?? 'root')
const textarea = ref<HTMLTextAreaElement>()
const turnstileEl = ref<HTMLElement>()
const turnstileToken = ref('')
const turnstileWidgetId = ref<string | null>(null)
type VerifyState = 'idle' | 'verifying' | 'verified' | 'error'
const verifyState = ref<VerifyState>('idle')
const verifyWidgetVisible = ref(false)

const maxLength = computed(() => controller.maxLength.value)
const submitting = computed(() => controller.submitting.value)
const siteKey = computed(() => controller.remote.value?.turnstileSiteKey ?? '')
const contentLength = computed(() => Array.from(content.value).length)
const placeholder = computed(() =>
  props.parentName
    ? '回复 @' + props.parentName + '：说点什么…'
    : '说点什么吧…支持 **粗体**、`代码`、[链接](https://…)',
)
const verifyLabel = computed(() => {
  if (verifyState.value === 'verifying') return '正在验证…'
  if (verifyState.value === 'verified') return '已验证，可以发表'
  if (verifyState.value === 'error') return '验证未通过，点击重试'
  return '点击完成人机验证'
})

// 身份信息异步从 localStorage 恢复，恢复后只回填用户尚未改动的字段
const touched = reactive({ name: false, email: false, url: false })
watch(
  () => [controller.identity.name, controller.identity.email, controller.identity.url] as const,
  ([nextName, nextEmail, nextUrl]) => {
    if (!touched.name) name.value = nextName
    if (!touched.email) email.value = nextEmail
    if (!touched.url) url.value = nextUrl
  },
  { immediate: true },
)

function markTouched(field: 'name' | 'email' | 'url') {
  touched[field] = true
}

const EMOJIS = [
  '😀', '😂', '🥹', '😎', '🤔', '😭',
  '😴', '🤯', '🥳', '😇', '🙃', '😤',
  '👍', '👏', '🙏', '💪', '🤝', '✌️',
  '❤️', '🔥', '✨', '🎉', '⚡', '🌙',
]

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let turnstileLoader: Promise<void> | null = null

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string
  execute: (id: string) => void
  reset: (id: string) => void
  remove: (id: string) => void
}

const turnstileApi = () =>
  (window as Window & { turnstile?: TurnstileApi }).turnstile ?? null

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (turnstileApi()) return Promise.resolve()
  if (turnstileLoader) return turnstileLoader
  turnstileLoader = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Turnstile 加载失败'))
    document.head.appendChild(script)
  })
  return turnstileLoader
}

let turnstileRendering = false

/** 配置是异步拉的，siteKey 到达且 DOM 渲染出容器后再挂载 Turnstile */
async function renderTurnstile() {
  if (turnstileRendering || turnstileWidgetId.value) return
  const key = siteKey.value
  const el = turnstileEl.value
  if (!key || !el) return

  turnstileRendering = true
  try {
    await loadTurnstileScript()
    const turnstile = turnstileApi()
    if (!turnstile || !turnstileEl.value) return
    turnstileWidgetId.value = turnstile.render(turnstileEl.value, {
      sitekey: key,
      theme: 'dark',
      language: 'zh-cn',
      size: 'flexible',
      appearance: 'always',
      execution: 'execute',
      callback: (token: string) => {
        turnstileToken.value = token
        verifyState.value = 'verified'
        verifyWidgetVisible.value = false
      },
      'before-interactive-callback': () => {
        verifyWidgetVisible.value = true
      },
      'expired-callback': () => {
        turnstileToken.value = ''
        verifyState.value = 'idle'
        verifyWidgetVisible.value = false
      },
      'timeout-callback': () => {
        verifyState.value = 'error'
        verifyWidgetVisible.value = false
      },
      'error-callback': () => {
        turnstileToken.value = ''
        verifyState.value = 'error'
        verifyWidgetVisible.value = false
      },
    })
  } catch {
    formError.value = '人机验证加载失败，请刷新页面重试'
  } finally {
    turnstileRendering = false
  }
}

// 只预加载脚本；真正的 Turnstile 组件等用户点击后再渲染，
// 避免在隐藏容器里初始化导致 iframe 尺寸为 0。
onMounted(() => {
  if (siteKey.value) void loadTurnstileScript().catch(() => undefined)
})

watch(siteKey, (key) => {
  if (key) void loadTurnstileScript().catch(() => undefined)
})

onBeforeUnmount(() => {
  const turnstile = turnstileApi()
  if (turnstile && turnstileWidgetId.value) turnstile.remove(turnstileWidgetId.value)
})

function resetTurnstile() {
  const turnstile = turnstileApi()
  turnstileToken.value = ''
  verifyState.value = 'idle'
  verifyWidgetVisible.value = false
  if (turnstile && turnstileWidgetId.value) turnstile.reset(turnstileWidgetId.value)
}

/** 自定义验证条：点击后才 execute，Turnstile 需要交互时再展开官方 iframe */
async function startVerification() {
  if (verifyState.value === 'verified' || verifyState.value === 'verifying') return
  formError.value = ''
  verifyState.value = 'verifying'
  // 先展开官方组件容器：需要交互时用户能直接看到验证框
  verifyWidgetVisible.value = true
  await nextTick()

  try {
    if (!turnstileWidgetId.value) await renderTurnstile()
    const turnstile = turnstileApi()
    if (!turnstile || !turnstileWidgetId.value) throw new Error('Turnstile widget is not ready')
    turnstile.execute(turnstileWidgetId.value)
  } catch {
    verifyState.value = 'error'
    verifyWidgetVisible.value = false
    formError.value = '人机验证加载失败，请刷新页面重试'
  }
}

function insertEmoji(emoji: string) {
  const el = textarea.value
  if (!el) {
    content.value += emoji
    return
  }
  const start = el.selectionStart ?? content.value.length
  const end = el.selectionEnd ?? start
  content.value = content.value.slice(0, start) + emoji + content.value.slice(end)
  nextTick(() => {
    el.focus()
    const position = start + emoji.length
    el.setSelectionRange(position, position)
  })
}

function validate(): string {
  const cleanName = name.value.trim()
  const cleanEmail = email.value.trim()
  const cleanUrl = url.value.trim()
  const cleanContent = content.value.trim()

  if (!cleanName) return '请填写昵称'
  if (Array.from(cleanName).length > 24) return '昵称最多 24 个字符'
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) return '邮箱格式不正确'
  if (cleanUrl && !/^https?:\/\/\S+$/i.test(cleanUrl)) return '网址需以 http:// 或 https:// 开头'
  if (!cleanContent) return '说点什么再发送吧'
  if (Array.from(cleanContent).length > maxLength.value) return '评论最多 ' + maxLength.value + ' 个字符'
  if (siteKey.value && !turnstileToken.value) return '请先完成人机验证'
  return ''
}

async function handleSubmit() {
  formError.value = validate()
  if (formError.value) return

  const payload: NewComment = {
    name: name.value.trim(),
    email: email.value.trim() || undefined,
    url: url.value.trim() || undefined,
    content: content.value.trim(),
    website: honeypot.value,
    parentId: props.parentId,
    turnstileToken: turnstileToken.value || undefined,
  }

  const result = await controller.submit(payload)
  if (!result.ok) {
    formError.value = result.message ?? '提交失败，请稍后重试'
    resetTurnstile()
    return
  }

  if (remember.value) {
    controller.rememberIdentity({ name: payload.name, email: payload.email ?? '', url: payload.url ?? '' })
  }

  content.value = ''
  showEmoji.value = false
  formError.value = ''
  resetTurnstile()
  emit('submitted', { pending: Boolean(result.pending) })
}

function handleKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault()
    void handleSubmit()
  }
}
</script>

<template>
  <form class="comment-form" :class="{ 'comment-form--compact': compact }" novalidate @submit.prevent="handleSubmit">
    <p v-if="parentName" class="comment-form__replyto"><span aria-hidden="true">↳</span> 回复 <strong>@{{ parentName }}</strong></p>

    <div class="comment-form__identity">
      <label class="comment-field">
        <span class="comment-field__label">昵称 <em>必填</em></span>
        <input
          v-model="name"
          type="text"
          name="name"
          maxlength="24"
          autocomplete="nickname"
          placeholder="怎么称呼你？"
          @input="markTouched('name')"
        />
      </label>
      <label class="comment-field">
        <span class="comment-field__label">邮箱 <small>选填，不填使用默认头像</small></span>
        <input
          v-model="email"
          type="email"
          name="email"
          maxlength="120"
          autocomplete="email"
          placeholder="you@example.com"
          @input="markTouched('email')"
        />
      </label>
      <label class="comment-field">
        <span class="comment-field__label">网址 <small>选填</small></span>
        <input
          v-model="url"
          type="url"
          name="url"
          maxlength="200"
          autocomplete="url"
          placeholder="https://"
          @input="markTouched('url')"
        />
      </label>
    </div>

    <div class="comment-editor">
      <textarea
        ref="textarea"
        v-model="content"
        class="comment-editor__input"
        name="content"
        rows="4"
        aria-label="评论内容"
        :maxlength="maxLength"
        :placeholder="placeholder"
        @keydown="handleKeydown"
      ></textarea>

      <div class="comment-editor__bar">
        <button
          class="comment-tool"
          type="button"
          :aria-expanded="showEmoji"
          :aria-controls="emojiPanelId"
          @click="showEmoji = !showEmoji"
        >
          <span aria-hidden="true">☺</span> 表情</button>
        <span class="comment-editor__hint">Ctrl / ⌘ + Enter 发送</span>
        <span class="comment-editor__count" :class="{ 'is-over': contentLength > maxLength }">
          {{ contentLength }} / {{ maxLength }}
        </span>
      </div>

      <div v-if="showEmoji" :id="emojiPanelId" class="comment-emoji" role="group" aria-label="插入表情">
        <button v-for="emoji in EMOJIS" :key="emoji" type="button" class="comment-emoji__item" @click="insertEmoji(emoji)">
          {{ emoji }}
        </button>
      </div>
    </div>

    <div v-if="siteKey" class="comment-verify" :class="'comment-verify--' + verifyState">
      <span v-if="verifyWidgetVisible" class="comment-verify__kicker" aria-hidden="true">// HUMAN CHECK</span>
      <button
        v-show="!verifyWidgetVisible"
        class="comment-verify__control"
        type="button"
        :disabled="verifyState === 'verifying' || verifyState === 'verified'"
        :aria-busy="verifyState === 'verifying'"
        @click="startVerification"
      >
        <span class="comment-verify__box" aria-hidden="true">
          <svg v-if="verifyState === 'verified'" viewBox="0 0 24 24" width="13" height="13">
            <path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span v-else-if="verifyState === 'verifying'" class="comment-verify__spinner"></span>
        </span>
        <span class="comment-verify__copy" aria-live="polite">
          <strong>{{ verifyLabel }}</strong>
          <small>Cloudflare Turnstile · 防刷评论</small>
        </span>
        <span class="comment-verify__brand" aria-hidden="true">TURNSTILE</span>
      </button>
      <div ref="turnstileEl" class="comment-verify__widget" :class="{ 'is-visible': verifyWidgetVisible }"></div>
    </div>

    <p v-if="formError" class="comment-form__error" role="alert">{{ formError }}</p>

    <div class="comment-form__footer">
      <label class="comment-remember">
        <input v-model="remember" type="checkbox" />
        <span>记住我的信息</span>
      </label>
      <div class="comment-form__actions">
        <button v-if="compact" class="comment-btn comment-btn--ghost" type="button" @click="emit('cancel')">取消</button>
        <button class="comment-btn comment-btn--primary" type="submit" :disabled="submitting">
          {{ submitting ? '发送中…' : compact ? '发送回复' : '发表评论' }}
        </button>
      </div>
    </div>

    <!-- 蜜罐：真人不填。字段名刻意避开浏览器自动填充的 website，避免误伤正常访客 -->
    <input
      v-model="honeypot"
      class="comment-honeypot"
      type="text"
      name="comment-hp"
      tabindex="-1"
      autocomplete="new-password"
      data-lpignore="true"
      aria-hidden="true"
    />
  </form>
</template>
