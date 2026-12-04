/**
 * Worker 运行时类型。
 * 仓库未安装 @cloudflare/workers-types，这里声明 D1 的最小接口，
 * 保证 worker/ 可以独立做类型检查而不依赖根 node_modules。
 */

export interface D1Meta {
  duration?: number
  changes?: number
  last_row_id?: number
  rows_read?: number
  rows_written?: number
  [key: string]: unknown
}

export interface D1Result<T = Record<string, unknown>> {
  results?: T[]
  success?: boolean
  meta?: D1Meta
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<Array<D1Result<T>>>
  exec(query: string): Promise<{ count: number; duration: number }>
}

export interface Env {
  DB: D1Database
  /** 管理接口令牌（wrangler secret put ADMIN_TOKEN） */
  ADMIN_TOKEN?: string
  /** 站长邮箱，逗号分隔；命中即管理员 */
  ADMIN_EMAILS?: string
  /** 管理员回复的默认昵称 */
  ADMIN_NAME?: string
  /** siteName */
  SITE_NAME?: string
  /** CORS 白名单，逗号分隔，支持 * */
  ALLOWED_ORIGINS?: string
  /** IP 哈希盐（建议用 wrangler secret put IP_SALT） */
  IP_SALT?: string
  /** 评论最大长度，默认 2000 */
  COMMENT_MAX_LENGTH?: string
  /** 点赞开关，默认 true */
  LIKE_ENABLED?: string
  /** 是否需要审核，默认 false */
  REQUIRE_REVIEW?: string
  /** Turnstile 公开 site key（可选） */
  TURNSTILE_SITE_KEY?: string
  /** Turnstile secret key（wrangler secret put TURNSTILE_SECRET_KEY） */
  TURNSTILE_SECRET_KEY?: string
}

export type CommentStatus = 'pending' | 'approved' | 'spam'
export type SortOrder = 'new' | 'hot'

/** comments 表的一行（外加按需 JOIN 出来的 liked） */
export interface CommentRow {
  id: number
  post_slug: string
  post_title: string
  post_url: string
  parent_id: number | null
  name: string
  email: string
  email_hash: string | null
  url: string | null
  content: string
  content_html: string
  ip_hash: string
  ua: string
  status: CommentStatus
  is_admin: number
  is_pinned: number
  likes: number
  created_at: string
  updated_at: string
  liked?: number | null
}

/** 契约里的 CommentDTO */
export interface CommentDTO {
  id: number
  parentId: number | null
  replyTo: string | null
  name: string
  url: string | null
  avatarHash: string | null
  contentHtml: string
  contentText: string
  isAdmin: boolean
  isPinned: boolean
  likes: number
  liked: boolean
  createdAt: string
  replies: CommentDTO[]
}

/** 管理端列表项：CommentDTO 的平铺版（不含 replies）+ 内部字段 */
export type AdminCommentDTO = Omit<CommentDTO, 'replies'> & {
  email: string
  ipHash: string
  ua: string
  status: CommentStatus
  postSlug: string
  postTitle: string
  postUrl: string
}

export interface CommentInput {
  postSlug: string
  postTitle: string
  postUrl: string
  parentId: number | null
  name: string
  email: string | null
  emailHash: string | null
  url: string | null
  content: string
  contentHtml: string
  ipHash: string
  ua: string
  status: CommentStatus
  isAdmin: boolean
  isPinned: boolean
}
