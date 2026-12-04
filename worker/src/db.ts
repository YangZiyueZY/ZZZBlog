/**
 * D1 查询、组树、分页与点赞写入。
 * 所有 SQL 都走 prepare().bind()，不做字符串拼接注入用户输入。
 */

import type {
  AdminCommentDTO,
  CommentDTO,
  CommentInput,
  CommentRow,
  CommentStatus,
  D1Database,
  D1PreparedStatement,
  SortOrder
} from './types'
import { plainText } from './sanitize'

const RATE_LIMIT_MAX = 5
const RATE_LIMIT_WINDOW_SECONDS = 600
const RATE_LIMIT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

const LIKED_SUBQUERY = `(SELECT COUNT(*) FROM comment_likes l WHERE l.comment_id = c.id AND l.user_id = ?) AS liked`

function timestamp(value: string | null | undefined): number {
  if (!value) return 0
  const time = Date.parse(value)
  return Number.isNaN(time) ? 0 : time
}

export function rowToDTO(row: CommentRow, replyTo: string | null = null): CommentDTO {
  return {
    id: row.id,
    parentId: row.parent_id ?? null,
    replyTo,
    name: row.name,
    url: row.url ?? null,
    avatarHash: row.email_hash ?? null,
    contentHtml: row.content_html,
    contentText: plainText(row.content_html),
    isAdmin: row.is_admin === 1,
    isPinned: row.is_pinned === 1,
    likes: Number(row.likes ?? 0),
    liked: Number(row.liked ?? 0) > 0,
    createdAt: row.created_at,
    replies: []
  }
}

/** 管理端平铺 DTO：CommentDTO 去掉 replies，补上内部字段。 */
export function rowToAdminDTO(row: CommentRow): AdminCommentDTO {
  const dto = rowToDTO(row)
  return {
    id: dto.id,
    parentId: dto.parentId,
    replyTo: dto.replyTo,
    name: dto.name,
    url: dto.url,
    avatarHash: dto.avatarHash,
    contentHtml: dto.contentHtml,
    contentText: dto.contentText,
    isAdmin: dto.isAdmin,
    isPinned: dto.isPinned,
    likes: dto.likes,
    liked: dto.liked,
    createdAt: dto.createdAt,
    email: row.email,
    ipHash: row.ip_hash,
    ua: row.ua,
    status: row.status,
    postSlug: row.post_slug,
    postTitle: row.post_title,
    postUrl: row.post_url
  }
}

function compareReplies(a: CommentDTO, b: CommentDTO): number {
  const diff = timestamp(a.createdAt) - timestamp(b.createdAt)
  return diff !== 0 ? diff : a.id - b.id
}

function compareRoots(a: CommentDTO, b: CommentDTO, sort: SortOrder): number {
  if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
  if (sort === 'hot' && a.likes !== b.likes) return b.likes - a.likes
  const diff = timestamp(b.createdAt) - timestamp(a.createdAt)
  return diff !== 0 ? diff : b.id - a.id
}

/**
 * 把同一篇文章的已审核评论组装成树：
 * 顶层按「置顶 → 排序规则」排列，后代按时间正序嵌套，replyTo 取父级昵称。
 */
export function buildCommentTree(rows: CommentRow[], sort: SortOrder = 'new'): CommentDTO[] {
  const nodes = new Map<number, CommentDTO>()
  for (const row of rows) nodes.set(row.id, rowToDTO(row))

  const roots: CommentDTO[] = []
  for (const row of rows) {
    const node = nodes.get(row.id)
    if (!node) continue
    const parent = row.parent_id === null ? null : nodes.get(row.parent_id) ?? null
    if (parent) {
      node.replyTo = parent.name
      parent.replies.push(node)
    } else {
      node.replyTo = null
      roots.push(node)
    }
  }

  for (const node of nodes.values()) node.replies.sort(compareReplies)
  roots.sort((a, b) => compareRoots(a, b, sort))
  return roots
}

export function paginate<T>(items: T[], page: number, limit: number): T[] {
  const safePage = Math.max(1, page)
  const start = (safePage - 1) * limit
  return items.slice(start, start + limit)
}

export async function fetchApprovedRows(
  db: D1Database,
  postSlug: string,
  userId: string
): Promise<CommentRow[]> {
  const statement = db.prepare(
    `SELECT c.*, ${LIKED_SUBQUERY}
     FROM comments c
     WHERE c.post_slug = ? AND c.status = 'approved'
     ORDER BY c.created_at ASC, c.id ASC`
  ).bind(userId, postSlug)
  const result = await statement.all<CommentRow>()
  return result.results ?? []
}

export interface ListCommentsOptions {
  postSlug: string
  page: number
  limit: number
  sort: SortOrder
  userId: string | null
}

export interface ListCommentsResult {
  data: CommentDTO[]
  total: number
  page: number
  limit: number
  pages: number
  sort: SortOrder
}

export async function listComments(
  db: D1Database,
  options: ListCommentsOptions
): Promise<ListCommentsResult> {
  const rows = await fetchApprovedRows(db, options.postSlug, options.userId ?? '')
  const tree = buildCommentTree(rows, options.sort)
  // total 统计全部已审核评论（含回复），分页按顶层评论计算
  const total = rows.length
  return {
    data: paginate(tree, options.page, options.limit),
    total,
    page: options.page,
    limit: options.limit,
    pages: Math.ceil(tree.length / options.limit),
    sort: options.sort
  }
}

export async function getCommentRow(
  db: D1Database,
  id: number,
  userId = ''
): Promise<CommentRow | null> {
  return db.prepare(
    `SELECT c.*, ${LIKED_SUBQUERY}
     FROM comments c
     WHERE c.id = ?`
  ).bind(userId, id).first<CommentRow>()
}

export async function insertComment(
  db: D1Database,
  input: CommentInput,
  now: Date,
  recordRateLimit = false
): Promise<number> {
  const iso = now.toISOString()
  const insert = db.prepare(
    `INSERT INTO comments (
       post_slug, post_title, post_url, parent_id, name, email, email_hash, url,
       content, content_html, ip_hash, ua, status, is_admin, is_pinned, likes,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).bind(
    input.postSlug,
    input.postTitle,
    input.postUrl,
    input.parentId,
    input.name,
    input.email ?? '',
    input.emailHash,
    input.url,
    input.content,
    input.contentHtml,
    input.ipHash,
    input.ua,
    input.status,
    input.isAdmin ? 1 : 0,
    input.isPinned ? 1 : 0,
    iso,
    iso
  )

  if (!recordRateLimit) {
    const result = await insert.run()
    return Number(result.meta?.last_row_id ?? 0)
  }

  const statements: D1PreparedStatement[] = [
    insert,
    db.prepare(
      `INSERT INTO rate_limits (ip_hash, post_slug, created_at) VALUES (?, ?, ?)`
    ).bind(input.ipHash, input.postSlug, iso),
    db.prepare(`DELETE FROM rate_limits WHERE created_at < ?`).bind(
      new Date(now.getTime() - RATE_LIMIT_RETENTION_MS).toISOString()
    )
  ]
  const results = await db.batch(statements)
  return Number(results[0]?.meta?.last_row_id ?? 0)
}

export interface RateLimitCheck {
  allowed: boolean
  retryAfter: number
}

export async function checkRateLimit(
  db: D1Database,
  ipHash: string,
  postSlug: string,
  now: Date,
  max = RATE_LIMIT_MAX,
  windowSeconds = RATE_LIMIT_WINDOW_SECONDS
): Promise<RateLimitCheck> {
  const since = new Date(now.getTime() - windowSeconds * 1000).toISOString()
  const row = await db.prepare(
    `SELECT COUNT(*) AS total, MIN(created_at) AS oldest
     FROM rate_limits
     WHERE ip_hash = ? AND post_slug = ? AND created_at >= ?`
  ).bind(ipHash, postSlug, since).first<{ total: number; oldest: string | null }>()

  const total = Number(row?.total ?? 0)
  if (total < max) return { allowed: true, retryAfter: 0 }

  const oldest = row?.oldest ? Date.parse(row.oldest) : now.getTime()
  const remaining = Math.ceil((oldest + windowSeconds * 1000 - now.getTime()) / 1000)
  return { allowed: false, retryAfter: Math.max(1, Math.min(windowSeconds, remaining)) }
}

export async function countCommentsBySlugs(
  db: D1Database,
  slugs: string[]
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const slug of slugs) counts[slug] = 0
  if (!slugs.length) return counts

  const placeholders = slugs.map(() => '?').join(', ')
  const result = await db.prepare(
    `SELECT post_slug, COUNT(*) AS total
     FROM comments
     WHERE status = 'approved' AND post_slug IN (${placeholders})
     GROUP BY post_slug`
  ).bind(...slugs).all<{ post_slug: string; total: number }>()

  for (const row of result.results ?? []) counts[row.post_slug] = Number(row.total)
  return counts
}

export async function likeComment(
  db: D1Database,
  commentId: number,
  userId: string,
  liked: boolean
): Promise<number | null> {
  const existing = await db.prepare(
    `SELECT id FROM comments WHERE id = ? AND status = 'approved'`
  ).bind(commentId).first<{ id: number }>()
  if (!existing) return null

  const mutation = liked
    ? db.prepare(
        `INSERT OR IGNORE INTO comment_likes (comment_id, user_id, created_at)
         VALUES (?, ?, ?)`
      ).bind(commentId, userId, new Date().toISOString())
    : db.prepare(
        `DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?`
      ).bind(commentId, userId)

  const recount = db.prepare(
    `UPDATE comments
     SET likes = (SELECT COUNT(*) FROM comment_likes WHERE comment_id = ?)
     WHERE id = ?`
  ).bind(commentId, commentId)

  await db.batch([mutation, recount])

  const updated = await db.prepare(
    `SELECT likes FROM comments WHERE id = ?`
  ).bind(commentId).first<{ likes: number }>()
  return Number(updated?.likes ?? 0)
}

export interface PageViewRow {
  post_slug: string
  views: number
  updated_at: string
}

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000

/**
 * 记录一次文章浏览：每次访问都 +1（PV）。
 * page_view_visits 只用于管理后台的「今日访客」去重，不影响总浏览数。
 */
export async function recordPageView(
  db: D1Database,
  postSlug: string,
  visitorId: string,
  now = new Date()
): Promise<number> {
  const visitDay = new Date(now.getTime() + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10)
  const iso = now.toISOString()

  // 一次 batch 完成「访客去重记录 + 总浏览 +1 + 读回最新值」，减少 D1 往返
  const results = await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO page_view_visits (post_slug, visitor_id, visit_day, created_at)
       VALUES (?, ?, ?, ?)`
    ).bind(postSlug, visitorId, visitDay, iso),
    db.prepare(
      `INSERT INTO page_views (post_slug, views, updated_at)
       VALUES (?, 1, ?)
       ON CONFLICT(post_slug) DO UPDATE SET views = views + 1, updated_at = excluded.updated_at`
    ).bind(postSlug, iso),
    db.prepare(`SELECT views FROM page_views WHERE post_slug = ?`).bind(postSlug),
  ])

  const row = results[2]?.results?.[0] as { views: number } | undefined
  return Number(row?.views ?? 0)
}

/** 批量读取文章浏览数；不存在的 slug 返回 0 */
export async function getPageViews(
  db: D1Database,
  slugs: string[]
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const slug of slugs) counts[slug] = 0
  if (!slugs.length) return counts

  const placeholders = slugs.map(() => '?').join(', ')
  const result = await db.prepare(
    `SELECT post_slug, views FROM page_views WHERE post_slug IN (${placeholders})`
  ).bind(...slugs).all<{ post_slug: string; views: number }>()

  for (const row of result.results ?? []) counts[row.post_slug] = Number(row.views)
  return counts
}

export interface AdminListOptions {
  status: CommentStatus | 'all'
  page: number
  limit: number
  /** 关键词：昵称 / 邮箱 / 正文 / 文章标识 */
  search?: string
}

export interface AdminListResult {
  rows: CommentRow[]
  total: number
}

export async function listAdminComments(
  db: D1Database,
  options: AdminListOptions
): Promise<AdminListResult> {
  const conditions: string[] = []
  const params: unknown[] = []
  if (options.status !== 'all') {
    conditions.push('status = ?')
    params.push(options.status)
  }
  const search = (options.search ?? '').trim()
  if (search) {
    const like = '%' + search + '%'
    conditions.push('(name LIKE ? OR email LIKE ? OR content LIKE ? OR post_slug LIKE ?)')
    params.push(like, like, like, like)
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

  const countRow = await db.prepare(
    `SELECT COUNT(*) AS total FROM comments ${where}`
  ).bind(...params).first<{ total: number }>()

  const offset = Math.max(0, (options.page - 1) * options.limit)
  const result = await db.prepare(
    `SELECT * FROM comments ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`
  ).bind(...params, options.limit, offset).all<CommentRow>()

  return { rows: result.results ?? [], total: Number(countRow?.total ?? 0) }
}

export interface AdminPageViewRow {
  post_slug: string
  views: number
  updated_at: string
}

export async function listAdminPageViews(db: D1Database, limit = 200): Promise<AdminPageViewRow[]> {
  const result = await db.prepare(
    `SELECT post_slug, views, updated_at FROM page_views
     ORDER BY views DESC, updated_at DESC
     LIMIT ?`
  ).bind(limit).all<AdminPageViewRow>()
  return result.results ?? []
}

export async function getAdminPageViewTotals(
  db: D1Database,
  now = new Date()
): Promise<{ articles: number; views: number; today: number }> {
  const offset = 8 * 60 * 60 * 1000
  const today = new Date(now.getTime() + offset).toISOString().slice(0, 10)
  const row = await db.prepare(
    `SELECT
       COUNT(*) AS articles,
       COALESCE(SUM(views), 0) AS views,
       (SELECT COUNT(*) FROM page_view_visits WHERE visit_day = ?) AS today
     FROM page_views`
  ).bind(today).first<{ articles: number; views: number; today: number }>()
  return {
    articles: Number(row?.articles ?? 0),
    views: Number(row?.views ?? 0),
    today: Number(row?.today ?? 0),
  }
}

/** 管理员直接修正某篇文章的浏览数（不存在则创建） */
export async function setAdminPageView(
  db: D1Database,
  postSlug: string,
  views: number,
  now = new Date()
): Promise<AdminPageViewRow> {
  const iso = now.toISOString()
  await db.prepare(
    `INSERT INTO page_views (post_slug, views, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(post_slug) DO UPDATE SET views = excluded.views, updated_at = excluded.updated_at`
  ).bind(postSlug, views, iso).run()

  const row = await db.prepare(
    `SELECT post_slug, views, updated_at FROM page_views WHERE post_slug = ?`
  ).bind(postSlug).first<AdminPageViewRow>()

  return row ?? { post_slug: postSlug, views, updated_at: iso }
}

/** 清空某篇文章的浏览记录（总数 + 访客去重记录） */
export async function resetAdminPageView(db: D1Database, postSlug: string): Promise<number> {
  await db.prepare(`DELETE FROM page_view_visits WHERE post_slug = ?`).bind(postSlug).run()
  const result = await db.prepare(`DELETE FROM page_views WHERE post_slug = ?`).bind(postSlug).run()
  return Number(result.meta?.changes ?? 0)
}

export interface AdminStats {
  total: number
  pending: number
  approved: number
  spam: number
  today: number
}

/** 管理看板统计：各状态数量 + 今日新增（按站点时区 Asia/Shanghai 的日界） */
export async function getAdminStats(db: D1Database, now = new Date()): Promise<AdminStats> {
  const offset = 8 * 60 * 60 * 1000
  const shifted = new Date(now.getTime() + offset)
  const startOfDay = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - offset
  ).toISOString()
  const row = await db.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
       SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
       SUM(CASE WHEN status = 'spam' THEN 1 ELSE 0 END) AS spam,
       SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today
     FROM comments`
  ).bind(startOfDay).first<{ total: number; pending: number; approved: number; spam: number; today: number }>()

  return {
    total: Number(row?.total ?? 0),
    pending: Number(row?.pending ?? 0),
    approved: Number(row?.approved ?? 0),
    spam: Number(row?.spam ?? 0),
    today: Number(row?.today ?? 0)
  }
}

export async function updateCommentAdmin(
  db: D1Database,
  id: number,
  patch: { status?: CommentStatus; isPinned?: boolean },
  now: Date
): Promise<CommentRow | null> {
  const existing = await getCommentRow(db, id)
  if (!existing) return null

  const sets: string[] = []
  const values: unknown[] = []
  if (patch.status) {
    sets.push('status = ?')
    values.push(patch.status)
  }
  if (typeof patch.isPinned === 'boolean') {
    sets.push('is_pinned = ?')
    values.push(patch.isPinned ? 1 : 0)
  }
  if (!sets.length) return existing

  sets.push('updated_at = ?')
  values.push(now.toISOString())

  await db.prepare(
    `UPDATE comments SET ${sets.join(', ')} WHERE id = ?`
  ).bind(...values, id).run()

  return getCommentRow(db, id)
}

/** 删除评论及其全部后代，同时清理点赞记录；返回删除的评论条数。 */
export async function deleteCommentTree(db: D1Database, id: number): Promise<number> {
  const tree = `WITH RECURSIVE tree(id) AS (
    SELECT id FROM comments WHERE id = ?
    UNION ALL
    SELECT c.id FROM comments c JOIN tree t ON c.parent_id = t.id
  )`

  // 先数出整棵子树：ON DELETE CASCADE 的级联删除不会计入 changes()
  const counted = await db.prepare(
    tree + ' SELECT COUNT(*) AS total FROM tree'
  ).bind(id).first<{ total: number }>()
  const total = Number(counted?.total ?? 0)
  if (total === 0) return 0

  await db.batch([
    db.prepare(
      tree + ' DELETE FROM comment_likes WHERE comment_id IN (SELECT id FROM tree)'
    ).bind(id),
    db.prepare(
      tree + ' DELETE FROM comments WHERE id IN (SELECT id FROM tree)'
    ).bind(id)
  ])

  return total
}
