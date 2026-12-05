/**
 * 文章评论区状态：加载 / 分页 / 排序 / 提交 / 点赞 / 身份记忆。
 * 仅客户端运行（SSG 阶段不请求接口），hydrate 前后初始状态一致。
 */
import { computed, onBeforeUnmount, reactive, ref, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import {
  CommentsError,
  createCommentsApi,
  loadCommentIdentity,
  resolveCommentsRuntimeConfig,
  saveCommentIdentity,
  avatarUrl,
  defaultAvatarUrl,
  DEFAULT_AVATAR_BASE,
  DEFAULT_AVATAR_POOL_BASE,
  type CommentDTO,
  type CommentIdentity,
  type CommentSort,
  type CommentsApi,
  type CommentsRemoteConfig,
  type NewComment,
} from '../lib/comments'

export interface CommentsNotice {
  type: 'success' | 'error' | 'info'
  text: string
}

export interface SubmitResult {
  ok: boolean
  pending?: boolean
  message?: string
}

export interface CommentsController {
  slug: string
  apiBase: Ref<string>
  avatarBase: Ref<string>
  defaultAvatarBase: Ref<string>
  remote: Ref<CommentsRemoteConfig | null>
  comments: Ref<CommentDTO[]>
  total: Ref<number>
  page: Ref<number>
  pages: Ref<number>
  sort: Ref<CommentSort>
  loading: Ref<boolean>
  refreshing: Ref<boolean>
  ready: Ref<boolean>
  unsupported: Ref<boolean>
  error: Ref<string>
  notice: Ref<CommentsNotice | null>
  submitting: Ref<boolean>
  identity: CommentIdentity
  likeBusyIds: Ref<number[]>
  maxLength: ComputedRef<number>
  likeEnabled: ComputedRef<boolean>
  requireReview: ComputedRef<boolean>
  commentAvatar: (comment: CommentDTO) => string | null
  init: () => Promise<void>
  load: (page?: number) => Promise<void>
  setSort: (sort: CommentSort) => Promise<void>
  submit: (payload: NewComment) => Promise<SubmitResult>
  toggleLike: (comment: CommentDTO) => Promise<void>
  rememberIdentity: (identity: CommentIdentity) => void
  findComment: (id: number) => CommentDTO | null
}

export const commentsKey: InjectionKey<CommentsController> = Symbol('article-comments')

const PAGE_SIZE = 10

export interface UseCommentsOptions {
  slug: string
  title: string
  url: string
}

export function useComments(options: UseCommentsOptions): CommentsController {
  const apiBase = ref('')
  const avatarBase = ref(DEFAULT_AVATAR_BASE)
  const defaultAvatarBase = ref(DEFAULT_AVATAR_POOL_BASE)
  const remote = ref<CommentsRemoteConfig | null>(null)
  const comments = ref<CommentDTO[]>([])
  const total = ref(0)
  const page = ref(1)
  const pages = ref(0)
  const sort = ref<CommentSort>('new')
  const loading = ref(true)
  const refreshing = ref(false)
  const ready = ref(false)
  const unsupported = ref(false)
  const error = ref('')
  const notice = ref<CommentsNotice | null>(null)
  const submitting = ref(false)
  const likeBusyIds = ref<number[]>([])
  const identity = reactive<CommentIdentity>({ name: '', email: '', url: '' })

  let api: CommentsApi | null = null
  let loadToken = 0
  let noticeTimer: number | null = null

  onBeforeUnmount(() => {
    if (noticeTimer !== null) window.clearTimeout(noticeTimer)
  })

  const maxLength = computed(() => remote.value?.commentMaxLength || 2000)
  const likeEnabled = computed(() => remote.value?.likeEnabled !== false)
  const requireReview = computed(() => remote.value?.requireReview === true)

  const showNotice = (type: CommentsNotice['type'], text: string, duration = 6000) => {
    notice.value = { type, text }
    if (noticeTimer !== null) window.clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => {
      notice.value = null
      noticeTimer = null
    }, duration)
  }

  const findComment = (id: number): CommentDTO | null => {
    const walk = (list: CommentDTO[]): CommentDTO | null => {
      for (const item of list) {
        if (item.id === id) return item
        const hit = walk(item.replies ?? [])
        if (hit) return hit
      }
      return null
    }
    return walk(comments.value)
  }

  // 优先级：用户邮箱对应的自定义头像（Cravatar）> Worker 分配的默认头像 > 昵称首字
  const commentAvatar = (comment: CommentDTO) =>
    avatarUrl(comment.avatarHash, avatarBase.value) ??
    defaultAvatarUrl(comment.defaultAvatar, defaultAvatarBase.value)

  const load = async (nextPage = page.value) => {
    if (!api) return
    const token = ++loadToken
    const isFirst = comments.value.length === 0 && nextPage === 1
    if (isFirst) loading.value = true
    refreshing.value = true
    error.value = ''

    try {
      const result = await api.list({ slug: options.slug, page: nextPage, limit: PAGE_SIZE, sort: sort.value })
      if (token !== loadToken) return
      comments.value = result.data ?? []
      total.value = result.total ?? 0
      page.value = result.page ?? nextPage
      pages.value = result.pages ?? 0
      sort.value = result.sort ?? sort.value
    } catch (err) {
      if (token !== loadToken) return
      error.value = err instanceof CommentsError ? err.message : '评论加载失败，请稍后重试'
      if (isFirst) comments.value = []
    } finally {
      if (token === loadToken) {
        loading.value = false
        refreshing.value = false
      }
    }
  }

  const setSort = async (nextSort: CommentSort) => {
    if (nextSort === sort.value) return
    sort.value = nextSort
    await load(1)
  }

  const submit = async (payload: NewComment): Promise<SubmitResult> => {
    if (!api) return { ok: false, message: '评论服务尚未配置' }
    if (submitting.value) return { ok: false, message: '正在提交，请稍候' }
    submitting.value = true
    notice.value = null

    try {
      const result = await api.create({
        ...payload,
        postSlug: options.slug,
        postTitle: options.title,
        postUrl: options.url,
      })
      if (result.pending) {
        showNotice('info', result.message || '评论已提交，审核后展示', 8000)
      } else {
        showNotice('success', result.message || '评论成功')
      }
      identity.name = payload.name
      identity.email = payload.email ?? ''
      identity.url = payload.url ?? ''
      await load(payload.parentId ? page.value : 1)
      return { ok: true, pending: result.pending, message: result.message }
    } catch (err) {
      const message = err instanceof CommentsError ? err.message : '评论提交失败，请稍后重试'
      showNotice('error', message, 8000)
      return { ok: false, message }
    } finally {
      submitting.value = false
    }
  }

  const toggleLike = async (comment: CommentDTO) => {
    if (!api || !likeEnabled.value || likeBusyIds.value.includes(comment.id)) return
    const previousLiked = comment.liked
    const previousLikes = comment.likes
    comment.liked = !previousLiked
    comment.likes = Math.max(0, previousLikes + (previousLiked ? -1 : 1))
    likeBusyIds.value = [...likeBusyIds.value, comment.id]

    try {
      const result = await api.like(comment.id, previousLiked)
      comment.liked = result.liked
      comment.likes = result.likes
    } catch (err) {
      comment.liked = previousLiked
      comment.likes = previousLikes
      showNotice('error', err instanceof CommentsError ? err.message : '点赞失败，请稍后重试', 5000)
    } finally {
      likeBusyIds.value = likeBusyIds.value.filter((id) => id !== comment.id)
    }
  }

  const rememberIdentity = (next: CommentIdentity) => {
    identity.name = next.name
    identity.email = next.email
    identity.url = next.url
    saveCommentIdentity(next)
  }

  const init = async () => {
    const stored = loadCommentIdentity()
    identity.name = stored.name
    identity.email = stored.email
    identity.url = stored.url

    const runtime = await resolveCommentsRuntimeConfig()
    apiBase.value = runtime.apiBaseUrl
    avatarBase.value = runtime.avatarBaseUrl
    defaultAvatarBase.value = runtime.defaultAvatarBaseUrl

    if (!runtime.apiBaseUrl) {
      unsupported.value = true
      loading.value = false
      ready.value = true
      return
    }

    api = createCommentsApi(runtime.apiBaseUrl)
    try {
      remote.value = await api.getConfig()
    } catch {
      // 配置接口失败不阻塞评论加载，前台使用默认值
      remote.value = null
    }
    await load(1)
    ready.value = true
  }

  return {
    slug: options.slug,
    apiBase,
    avatarBase,
    defaultAvatarBase,
    remote,
    comments,
    total,
    page,
    pages,
    sort,
    loading,
    refreshing,
    ready,
    unsupported,
    error,
    notice,
    submitting,
    identity,
    likeBusyIds,
    maxLength,
    likeEnabled,
    requireReview,
    commentAvatar,
    init,
    load,
    setSort,
    submit,
    toggleLike,
    rememberIdentity,
    findComment,
  }
}
