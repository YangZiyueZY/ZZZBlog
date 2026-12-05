/**
 * 评论系统客户端（对接 Cloudflare Worker + D1 后端，契约见 docs/comments-api.md）。
 *
 * 站点是 SSG 静态产物，API 地址不能写死：优先读构建期环境变量
 * `VITE_COMMENTS_API`，否则运行时读 `/comments-config.json`（改完重新上传即可，
 * 不必重新构建），本地开发回落到 `http://127.0.0.1:8787`。
 */
import { withBase } from '../../src/config/site'

export interface CommentDTO {
  id: number
  parentId: number | null
  replyTo: string | null
  name: string
  url: string | null
  /** 自定义头像的邮箱哈希（Cravatar）；未填邮箱时为 null */
  avatarHash: string | null
  /** 默认头像文件名（如 "07.webp"）；仅未设置自定义头像时有值 */
  defaultAvatar: string | null
  contentHtml: string
  contentText: string
  isAdmin: boolean
  isPinned: boolean
  likes: number
  liked: boolean
  createdAt: string
  replies: CommentDTO[]
}

export interface CommentsPage {
  data: CommentDTO[]
  total: number
  page: number
  limit: number
  pages: number
  sort: 'new' | 'hot'
}

export interface CommentsRemoteConfig {
  siteName: string
  requireReview: boolean
  likeEnabled: boolean
  commentMaxLength: number
  turnstileSiteKey: string | null
}

export interface CommentsRuntimeConfig {
  apiBaseUrl: string
  /** 浏览统计服务地址；未单独配置时复用 apiBaseUrl */
  viewsApiBaseUrl: string
  avatarBaseUrl: string
  /** 默认头像目录（未设置自定义头像时使用） */
  defaultAvatarBaseUrl: string
}

export interface CommentIdentity {
  name: string
  email: string
  url: string
}

export interface NewComment {
  name: string
  email?: string
  url?: string
  content: string
  website?: string
  parentId?: number
  turnstileToken?: string
}

export type CommentSort = 'new' | 'hot'

/** 后端返回的业务错误；code 与契约一致，便于界面按类型提示 */
export class CommentsError extends Error {
  readonly code: string
  readonly status: number
  readonly retryAfter?: number

  constructor(message: string, code = 'unknown', status = 0, retryAfter?: number) {
    super(message)
    this.name = 'CommentsError'
    this.code = code
    this.status = status
    this.retryAfter = retryAfter
  }
}

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')
const isDev = typeof import.meta.env !== 'undefined' && import.meta.env.DEV

const envApiBase = (import.meta.env.VITE_COMMENTS_API ?? '').toString().trim()
const envViewsBase = (import.meta.env.VITE_VIEWS_API ?? '').toString().trim()
const envAvatarBase = (import.meta.env.VITE_COMMENTS_AVATAR ?? '').toString().trim()

export const DEFAULT_AVATAR_BASE = 'https://cravatar.cn/avatar/'

/** 默认头像图库目录（public/img/comments/default-avatars/），站内路径，渲染时经 withBase() */
export const DEFAULT_AVATAR_POOL_BASE = '/img/comments/default-avatars/'

/** 线上默认评论服务（Cloudflare Worker 自定义域名，国内可直连） */
export const DEFAULT_API_BASE = 'https://comments.ailian.kdns.fr'

/** 线上默认浏览统计服务 */
export const DEFAULT_VIEWS_BASE = 'https://views.ailian.kdns.fr'

let runtimeConfig: Promise<CommentsRuntimeConfig> | null = null

async function readRuntimeConfig(): Promise<CommentsRuntimeConfig> {
  const fallback: CommentsRuntimeConfig = {
    apiBaseUrl: isDev ? 'http://127.0.0.1:8787' : DEFAULT_API_BASE,
    viewsApiBaseUrl: isDev ? 'http://127.0.0.1:8787' : DEFAULT_VIEWS_BASE,
    avatarBaseUrl: envAvatarBase || DEFAULT_AVATAR_BASE,
    defaultAvatarBaseUrl: DEFAULT_AVATAR_POOL_BASE,
  }

  if (typeof fetch !== 'function') return fallback

  try {
    const response = await fetch(withBase('/comments-config.json'), { cache: 'no-cache' })
    if (!response.ok) return fallback
    const data = (await response.json()) as Partial<CommentsRuntimeConfig>
    return {
      // 配置文件留空时回落到本地 mock / 线上默认地址
      apiBaseUrl: trimTrailingSlash((data.apiBaseUrl ?? '').toString().trim()) || fallback.apiBaseUrl,
      viewsApiBaseUrl:
        trimTrailingSlash((data.viewsApiBaseUrl ?? '').toString().trim()) || fallback.viewsApiBaseUrl,
      avatarBaseUrl: (data.avatarBaseUrl ?? '').toString().trim() || fallback.avatarBaseUrl,
      defaultAvatarBaseUrl:
        (data.defaultAvatarBaseUrl ?? '').toString().trim() || fallback.defaultAvatarBaseUrl,
    }
  } catch {
    return fallback
  }
}

/** 解析评论服务地址：构建期环境变量 > 运行时 JSON > 本地开发回落 */
export async function resolveCommentsRuntimeConfig(): Promise<CommentsRuntimeConfig> {
  if (!runtimeConfig) {
    runtimeConfig = (async () => {
      const runtime = await readRuntimeConfig()
      const apiBaseUrl = trimTrailingSlash(envApiBase) || runtime.apiBaseUrl
      return {
        apiBaseUrl,
        viewsApiBaseUrl: trimTrailingSlash(envViewsBase) || runtime.viewsApiBaseUrl || apiBaseUrl,
        avatarBaseUrl: runtime.avatarBaseUrl || DEFAULT_AVATAR_BASE,
        defaultAvatarBaseUrl: runtime.defaultAvatarBaseUrl || DEFAULT_AVATAR_POOL_BASE,
      }
    })()
  }
  return runtimeConfig
}

const COMMENT_USER_KEY = 'zzz-comments:uid'
const IDENTITY_KEY = 'zzz-comments:identity'

/** 匿名点赞标识（UUID），只用于点赞去重，不携带任何个人信息 */
export function getCommentUserId(): string {
  try {
    const existing = localStorage.getItem(COMMENT_USER_KEY)
    if (existing) return existing
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(COMMENT_USER_KEY, created)
    return created
  } catch {
    return 'anonymous'
  }
}

export function loadCommentIdentity(): CommentIdentity {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY)
    if (!raw) return { name: '', email: '', url: '' }
    const parsed = JSON.parse(raw) as Partial<CommentIdentity>
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      url: typeof parsed.url === 'string' ? parsed.url : '',
    }
  } catch {
    return { name: '', email: '', url: '' }
  }
}

export function saveCommentIdentity(identity: CommentIdentity): void {
  try {
    if (!identity.name && !identity.email && !identity.url) {
      localStorage.removeItem(IDENTITY_KEY)
      return
    }
    localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity))
  } catch {
    /* 隐私模式下 localStorage 不可用，忽略 */
  }
}

export function avatarUrl(hash: string | null | undefined, avatarBase: string): string | null {
  if (!hash) return null
  const base = avatarBase || DEFAULT_AVATAR_BASE
  return `${trimTrailingSlash(base)}/${hash}?d=retro&s=96`
}

/**
 * 默认头像地址：文件来自 Worker 随机分配，目录由 comments-config.json 的
 * `defaultAvatarBaseUrl` 决定。站内路径会自动补部署子路径（withBase）。
 */
export function defaultAvatarUrl(file: string | null | undefined, base: string): string | null {
  if (!file) return null
  const dir = trimTrailingSlash(base || DEFAULT_AVATAR_POOL_BASE)
  return withBase(`${dir}/${encodeURIComponent(file)}`)
}

/** 昵称首字：中文取首字，英文取首字母，最多两个字符 */
export function commentInitials(name: string): string {
  const clean = (name ?? '').trim()
  if (!clean) return '?'
  const chars = Array.from(clean)
  const latin = /^[A-Za-z]/.test(clean)
  if (latin) {
    const parts = clean.split(/\s+/).filter(Boolean)
    return (parts.length > 1 ? parts[0][0] + parts[1][0] : clean.slice(0, 2)).toUpperCase()
  }
  return chars.slice(0, 1).join('')
}

/** 根据字符串稳定取一个主题色（黄 / 绿 / 橙三系） */
export function avatarTone(seed: string): number {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 997
  return hash % 3
}

/** 相对时间：仅在客户端渲染，避免 SSG 与 hydration 时间不一致 */
export function formatRelativeTime(value: string, now = Date.now()): string {
  const time = new Date(value).getTime()
  if (!Number.isFinite(time)) return ''
  const diff = Math.max(0, now - time)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour

  if (diff < minute) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 30 * day) return `${Math.floor(diff / day)} 天前`
  const date = new Date(time)
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}

export function formatAbsoluteTime(value: string): string {
  const time = new Date(value)
  if (!Number.isFinite(time.getTime())) return ''
  return `${time.getFullYear()}.${String(time.getMonth() + 1).padStart(2, '0')}.${String(time.getDate()).padStart(2, '0')} ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`
}

export interface RequestOptions extends RequestInit {
  /** 超时毫秒数，默认 15s */
  timeoutMs?: number
}

export async function requestJson<T>(base: string, path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs = 15_000, headers, ...rest } = options
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(`${base}${path}`, {
      ...rest,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(rest.body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
    })

    const text = await response.text()
    let payload: unknown = null
    if (text) {
      try {
        payload = JSON.parse(text)
      } catch {
        payload = null
      }
    }

    if (!response.ok) {
      const body = (payload ?? {}) as { message?: string; code?: string; retryAfter?: number }
      throw new CommentsError(
        body.message || `请求失败（${response.status}）`,
        body.code || 'http_error',
        response.status,
        body.retryAfter,
      )
    }

    return (payload ?? ({} as T)) as T
  } catch (error) {
    if (error instanceof CommentsError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new CommentsError('请求超时，请稍后重试', 'timeout', 0)
    }
    throw new CommentsError('无法连接评论服务，请检查网络后重试', 'network_error', 0)
  } finally {
    clearTimeout(timer)
  }
}

export interface CommentsApi {
  getConfig: () => Promise<CommentsRemoteConfig>
  list: (params: { slug: string; page?: number; limit?: number; sort?: CommentSort }) => Promise<CommentsPage>
  create: (payload: NewComment & { postSlug: string; postTitle?: string; postUrl?: string }) => Promise<{
    data: CommentDTO | null
    pending: boolean
    message: string
  }>
  like: (id: number, liked: boolean) => Promise<{ liked: boolean; likes: number }>
}

export function createCommentsApi(base: string): CommentsApi {
  const apiBase = trimTrailingSlash(base)
  const userHeaders = () => ({ 'X-Comment-User': getCommentUserId() })

  return {
    getConfig: () => requestJson<CommentsRemoteConfig>(apiBase, '/api/config'),

    list: ({ slug, page = 1, limit = 10, sort = 'new' }) => {
      const params = new URLSearchParams({
        post_slug: slug,
        page: String(page),
        limit: String(limit),
        sort,
      })
      return requestJson<CommentsPage>(apiBase, `/api/comments?${params.toString()}`, { headers: userHeaders() })
    },

    create: (payload) =>
      requestJson<{ data: CommentDTO | null; pending: boolean; message: string }>(apiBase, '/api/comments', {
        method: 'POST',
        body: JSON.stringify({
          postSlug: payload.postSlug,
          postTitle: payload.postTitle,
          postUrl: payload.postUrl,
          name: payload.name,
          email: payload.email,
          url: payload.url,
          content: payload.content,
          parentId: payload.parentId,
          website: payload.website,
          turnstileToken: payload.turnstileToken,
        }),
      }),

    like: (id, liked) =>
      requestJson<{ liked: boolean; likes: number }>(apiBase, `/api/comments/${id}/like`, {
        method: liked ? 'DELETE' : 'POST',
        headers: userHeaders(),
      }),
  }
}
