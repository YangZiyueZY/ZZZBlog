/**
 * zzzblog-comments：Cloudflare Workers + D1 评论后端。
 * 零运行时依赖，只用 Web 标准 API + D1 binding；路由是 method + path 正则。
 *
 * 注意：路由顺序有意义，/api/comments/count 必须排在 /api/comments/:id 之前。
 */

import type { CommentDTO, CommentRow, CommentStatus, Env } from './types'
import {
  checkRateLimit,
  countCommentsBySlugs,
  deleteCommentTree,
  getAdminPageViewTotals,
  getAdminStats,
  getCommentRow,
  getPageViews,
  listAdminPageViews,
  recordPageView,
  resetAdminPageView,
  setAdminPageView,
  insertComment,
  likeComment,
  listAdminComments,
  listComments,
  rowToAdminDTO,
  rowToDTO,
  updateCommentAdmin
} from './db'
import { constantTimeEqual, md5, renderMarkdown, sha256Hex } from './sanitize'
import {
  MAX_BODY_BYTES,
  cleanPostSlug,
  cleanVisitorId,
  parseCommentId,
  parseLimit,
  parsePage,
  parseSort,
  parseStatus,
  readJsonBody,
  validateAdminPatch,
  validateCommentPayload,
  validateReplyPayload
} from './validate'

const VERSION = '1.0.0'
const ADMIN_HOST = 'admin.sumuxi.cfd'
const DEFAULT_COMMENT_MAX_LENGTH = 2000
const DEFAULT_SITE_NAME = 'KingDove 的个人博客'
const DEFAULT_ADMIN_NAME = '博主'

class ApiError extends Error {
  status: number
  code: string
  extra: Record<string, unknown>

  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.extra = extra
  }
}

interface RouteContext {
  request: Request
  env: Env
  url: URL
  params: Record<string, string>
  respond: (body: unknown, status?: number) => Response
}

interface Route {
  method: string
  pattern: RegExp
  handler: (ctx: RouteContext) => Promise<Response>
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback
  const normalized = value.trim().toLowerCase()
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') return true
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off') return false
  return fallback
}

function commentMaxLength(env: Env): number {
  const value = Number(env.COMMENT_MAX_LENGTH ?? '')
  if (!Number.isInteger(value) || value < 1) return DEFAULT_COMMENT_MAX_LENGTH
  return Math.min(value, 10000)
}

function allowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function isOriginAllowed(origin: string, env: Env): boolean {
  const allowed = allowedOrigins(env)
  if (!allowed.length) return false
  if (allowed.includes('*')) return true
  if (allowed.includes(origin)) return true

  // 开发服务器常用局域网地址（IP 会随路由器变化，端口也可能临时改），
  // 只放行私有网段 / localhost 的 http 来源，方便本地联调浏览统计。
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:') return false
    const host = url.hostname
    if (host === 'localhost' || host === '127.0.0.1') return true
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host)) return true
  } catch {
    return false
  }

  return false
}

function buildCors(origin: string | null, env: Env): Headers {
  const headers = new Headers()
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Comment-User, Authorization')
  headers.set('Access-Control-Max-Age', '86400')
  headers.set('Vary', 'Origin')
  if (origin && isOriginAllowed(origin, env)) {
    headers.set('Access-Control-Allow-Origin', allowedOrigins(env).includes('*') ? '*' : origin)
  }
  return headers
}

function clientIp(request: Request): string {
  const cf = request.headers.get('CF-Connecting-IP')
  if (cf && cf.trim()) return cf.trim()
  const forwarded = request.headers.get('X-Forwarded-For')
  if (forwarded) {
    const first = forwarded.split(',')[0]
    if (first && first.trim()) return first.trim()
  }
  return '0.0.0.0'
}

function normaliseUser(value: string | null): string | null {
  if (!value) return null
  const user = value.trim()
  if (!user || user.length > 64) return null
  return user
}

function isAdminEmail(env: Env, email: string | null): boolean {
  if (!email) return false
  const target = email.trim().toLowerCase()
  if (!target) return false
  return (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .some((item) => constantTimeEqual(item, target))
}

function requireAdmin(request: Request, env: Env): void {
  const expected = (env.ADMIN_TOKEN ?? '').trim()
  if (!expected) throw new ApiError(401, 'unauthorized', '管理令牌未配置')
  const header = request.headers.get('Authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  const token = match ? (match[1] ?? '').trim() : ''
  if (!token || !constantTimeEqual(token, expected)) {
    throw new ApiError(401, 'unauthorized', '未授权')
  }
}

async function verifyTurnstile(env: Env, token: string | null, ip: string): Promise<boolean> {
  const secret = (env.TURNSTILE_SECRET_KEY ?? '').trim()
  if (!secret) return true
  if (!token) return false

  const body = new FormData()
  body.append('secret', secret)
  body.append('response', token)
  if (ip && ip !== '0.0.0.0') body.append('remoteip', ip)

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body
    })
    if (!response.ok) return false
    const data = (await response.json()) as { success?: boolean }
    return data.success === true
  } catch {
    return false
  }
}

async function handleConfig(ctx: RouteContext): Promise<Response> {
  const { env, respond } = ctx
  return respond({
    siteName: (env.SITE_NAME ?? '').trim() || DEFAULT_SITE_NAME,
    requireReview: parseBoolean(env.REQUIRE_REVIEW, false),
    likeEnabled: parseBoolean(env.LIKE_ENABLED, true),
    commentMaxLength: commentMaxLength(env),
    turnstileSiteKey: (env.TURNSTILE_SITE_KEY ?? '').trim() || null
  })
}

async function handleHealth(ctx: RouteContext): Promise<Response> {
  return ctx.respond({ ok: true, version: VERSION, time: new Date().toISOString() })
}

async function handleCount(ctx: RouteContext): Promise<Response> {
  const raw = ctx.url.searchParams.get('post_slug') ?? ''
  const slugs = Array.from(new Set(raw.split(',').map((item) => item.trim()).filter(Boolean)))
  if (!slugs.length) throw new ApiError(400, 'invalid_slug', '缺少 post_slug 参数')
  if (slugs.length > 50) throw new ApiError(400, 'invalid_slug', '最多查询 50 个 slug')
  const counts = await countCommentsBySlugs(ctx.env.DB, slugs)
  return ctx.respond({ counts })
}

async function handleViewsGet(ctx: RouteContext): Promise<Response> {
  const raw = ctx.url.searchParams.get('post_slug') ?? ''
  const slugs = Array.from(new Set(raw.split(',').map((item) => item.trim()).filter(Boolean)))
  if (!slugs.length) throw new ApiError(400, 'invalid_slug', '缺少 post_slug 参数')
  if (slugs.length > 100) throw new ApiError(400, 'invalid_slug', '最多查询 100 个 slug')

  for (const slug of slugs) {
    if (!cleanPostSlug(slug)) throw new ApiError(400, 'invalid_slug', '文章标识不合法')
  }

  const counts = await getPageViews(ctx.env.DB, slugs)
  return ctx.respond({ counts })
}

async function handleViewsPost(ctx: RouteContext): Promise<Response> {
  const body = await readJsonBody(ctx.request, MAX_BODY_BYTES)
  if (!body.ok) throw new ApiError(body.status ?? 400, body.code, body.message)

  const postSlug = cleanPostSlug(body.value.postSlug)
  if (!postSlug) throw new ApiError(400, 'invalid_slug', '文章标识不合法')

  const visitorId = cleanVisitorId(body.value.visitorId)
  if (!visitorId) throw new ApiError(400, 'invalid_visitor', '访客标识不合法')

  const views = await recordPageView(ctx.env.DB, postSlug, visitorId)
  return ctx.respond({ views })
}

async function handleList(ctx: RouteContext): Promise<Response> {
  const postSlug = (ctx.url.searchParams.get('post_slug') ?? '').trim()
  if (!postSlug) throw new ApiError(400, 'invalid_slug', '缺少 post_slug 参数')

  const page = parsePage(ctx.url.searchParams.get('page'))
  const limit = parseLimit(ctx.url.searchParams.get('limit'), 10, 50)
  const sort = parseSort(ctx.url.searchParams.get('sort'))
  const user = normaliseUser(ctx.request.headers.get('X-Comment-User'))

  const result = await listComments(ctx.env.DB, {
    postSlug,
    page,
    limit,
    sort,
    userId: user
  })
  return ctx.respond(result)
}

async function handleCreate(ctx: RouteContext): Promise<Response> {
  const { request, env, respond } = ctx

  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (!body.ok) throw new ApiError(body.status ?? 400, body.code, body.message)

  const honeypot = body.value.website
  if (typeof honeypot === 'string' && honeypot.trim() !== '') {
    throw new ApiError(400, 'spam', '提交被拒绝')
  }

  const parsed = validateCommentPayload(body.value, commentMaxLength(env))
  if (!parsed.ok) throw new ApiError(400, parsed.code, parsed.message)
  const payload = parsed.value

  const ip = clientIp(request)
  const ipHash = await sha256Hex(ip + (env.IP_SALT ?? ''))

  const verified = await verifyTurnstile(env, payload.turnstileToken, ip)
  if (!verified) throw new ApiError(403, 'turnstile_failed', '人机验证失败，请刷新后重试')

  let parent: CommentRow | null = null
  if (payload.parentId !== null) {
    parent = await getCommentRow(env.DB, payload.parentId)
    if (!parent || parent.post_slug !== payload.postSlug) {
      throw new ApiError(400, 'invalid_parent', '被回复的评论不存在')
    }
  }

  const now = new Date()
  const rate = await checkRateLimit(env.DB, ipHash, payload.postSlug, now)
  if (!rate.allowed) {
    throw new ApiError(429, 'rate_limited', '评论过于频繁，请稍后再试', { retryAfter: rate.retryAfter })
  }

  const admin = isAdminEmail(env, payload.email)
  const approved = admin || !parseBoolean(env.REQUIRE_REVIEW, false)
  const status: CommentStatus = approved ? 'approved' : 'pending'
  const contentHtml = renderMarkdown(payload.content)
  const emailHash = payload.email ? md5(payload.email.trim().toLowerCase()) : null

  const id = await insertComment(
    env.DB,
    {
      postSlug: payload.postSlug,
      postTitle: payload.postTitle,
      postUrl: payload.postUrl,
      parentId: payload.parentId,
      name: payload.name,
      email: payload.email,
      emailHash,
      url: payload.url,
      content: payload.content,
      contentHtml,
      ipHash,
      ua: (request.headers.get('User-Agent') ?? '').slice(0, 300),
      status,
      isAdmin: admin,
      isPinned: false
    },
    now,
    true
  )

  if (!approved) {
    return respond({ data: null, pending: true, message: '评论已提交，审核后展示' }, 201)
  }

  const row = await getCommentRow(env.DB, id)
  const dto = row ? rowToDTO(row, parent ? parent.name : null) : null
  return respond({ data: dto, pending: false, message: '评论成功' }, 201)
}

async function toggleLike(ctx: RouteContext, liked: boolean): Promise<Response> {
  const { env, request, params, respond } = ctx
  if (!parseBoolean(env.LIKE_ENABLED, true)) {
    throw new ApiError(403, 'like_disabled', '点赞功能已关闭')
  }

  const id = parseCommentId(params.id)
  if (id === null) throw new ApiError(404, 'not_found', '评论不存在')

  const user = normaliseUser(request.headers.get('X-Comment-User'))
  if (!user) throw new ApiError(401, 'missing_user', '缺少 X-Comment-User 请求头')

  const likes = await likeComment(env.DB, id, user, liked)
  if (likes === null) throw new ApiError(404, 'not_found', '评论不存在')
  return respond({ liked, likes })
}

async function handleLike(ctx: RouteContext): Promise<Response> {
  return toggleLike(ctx, true)
}

async function handleUnlike(ctx: RouteContext): Promise<Response> {
  return toggleLike(ctx, false)
}

async function handleAdminStats(ctx: RouteContext): Promise<Response> {
  requireAdmin(ctx.request, ctx.env)
  const stats = await getAdminStats(ctx.env.DB)
  return ctx.respond(stats)
}

async function handleAdminViewsGet(ctx: RouteContext): Promise<Response> {
  requireAdmin(ctx.request, ctx.env)
  const [rows, totals] = await Promise.all([
    listAdminPageViews(ctx.env.DB, 200),
    getAdminPageViewTotals(ctx.env.DB),
  ])
  return ctx.respond({
    rows: rows.map((row) => ({
      postSlug: row.post_slug,
      views: row.views,
      updatedAt: row.updated_at,
    })),
    totals,
  })
}

async function handleAdminViewsPut(ctx: RouteContext): Promise<Response> {
  requireAdmin(ctx.request, ctx.env)

  const body = await readJsonBody(ctx.request, MAX_BODY_BYTES)
  if (!body.ok) throw new ApiError(body.status ?? 400, body.code, body.message)

  const postSlug = cleanPostSlug(body.value.postSlug)
  if (!postSlug) throw new ApiError(400, 'invalid_slug', '文章标识不合法')

  const views = Number(body.value.views)
  if (!Number.isInteger(views) || views < 0 || views > 1_000_000_000) {
    throw new ApiError(400, 'invalid_views', '浏览数必须是 0 ~ 1000000000 的整数')
  }

  const row = await setAdminPageView(ctx.env.DB, postSlug, views)
  return ctx.respond({
    data: { postSlug: row.post_slug, views: row.views, updatedAt: row.updated_at },
  })
}

async function handleAdminViewsDelete(ctx: RouteContext): Promise<Response> {
  requireAdmin(ctx.request, ctx.env)
  const postSlug = cleanPostSlug(ctx.url.searchParams.get('post_slug'))
  if (!postSlug) throw new ApiError(400, 'invalid_slug', '文章标识不合法')

  const deleted = await resetAdminPageView(ctx.env.DB, postSlug)
  return ctx.respond({ ok: true, deleted })
}

async function handleAdminList(ctx: RouteContext): Promise<Response> {
  requireAdmin(ctx.request, ctx.env)
  const status = parseStatus(ctx.url.searchParams.get('status'))
  const page = parsePage(ctx.url.searchParams.get('page'))
  const limit = parseLimit(ctx.url.searchParams.get('limit'), 20, 100)
  const search = (ctx.url.searchParams.get('q') ?? '').trim().slice(0, 100)

  const { rows, total } = await listAdminComments(ctx.env.DB, { status, page, limit, search })
  return ctx.respond({
    data: rows.map((row) => rowToAdminDTO(row)),
    total,
    page,
    pages: Math.ceil(total / limit)
  })
}

async function handleAdminUpdate(ctx: RouteContext): Promise<Response> {
  const { env, request, params, respond } = ctx
  requireAdmin(request, env)

  const id = parseCommentId(params.id)
  if (id === null) throw new ApiError(404, 'not_found', '评论不存在')

  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (!body.ok) throw new ApiError(body.status ?? 400, body.code, body.message)

  const patch = validateAdminPatch(body.value)
  if (!patch.ok) throw new ApiError(400, patch.code, patch.message)

  const row = await updateCommentAdmin(env.DB, id, patch.value, new Date())
  if (!row) throw new ApiError(404, 'not_found', '评论不存在')
  return respond({ data: rowToAdminDTO(row) })
}

async function handleAdminDelete(ctx: RouteContext): Promise<Response> {
  const { env, request, params, respond } = ctx
  requireAdmin(request, env)

  const id = parseCommentId(params.id)
  if (id === null) throw new ApiError(404, 'not_found', '评论不存在')

  const existing = await getCommentRow(env.DB, id)
  if (!existing) throw new ApiError(404, 'not_found', '评论不存在')

  const deleted = await deleteCommentTree(env.DB, id)
  return respond({ ok: true, deleted })
}

async function handleAdminReply(ctx: RouteContext): Promise<Response> {
  const { env, request, params, respond } = ctx
  requireAdmin(request, env)

  const id = parseCommentId(params.id)
  if (id === null) throw new ApiError(404, 'not_found', '评论不存在')

  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (!body.ok) throw new ApiError(body.status ?? 400, body.code, body.message)

  const parsed = validateReplyPayload(body.value, commentMaxLength(env))
  if (!parsed.ok) throw new ApiError(400, parsed.code, parsed.message)

  const parent = await getCommentRow(env.DB, id)
  if (!parent) throw new ApiError(404, 'not_found', '评论不存在')

  const name = parsed.value.name ?? ((env.ADMIN_NAME ?? '').trim() || DEFAULT_ADMIN_NAME)
  const now = new Date()
  const contentHtml = renderMarkdown(parsed.value.content)

  const newId = await insertComment(env.DB, {
    postSlug: parent.post_slug,
    postTitle: parent.post_title,
    postUrl: parent.post_url,
    parentId: parent.id,
    name,
    email: '',
    emailHash: null,
    url: null,
    content: parsed.value.content,
    contentHtml,
    ipHash: '',
    ua: (request.headers.get('User-Agent') ?? '').slice(0, 300),
    status: 'approved',
    isAdmin: true,
    isPinned: false
  }, now)

  const row = await getCommentRow(env.DB, newId)
  const dto: CommentDTO | null = row ? rowToDTO(row, parent.name) : null
  return respond({ data: dto })
}

// 顺序敏感：count 必须在 :id 之前
const routes: Route[] = [
  { method: 'GET', pattern: /^\/api\/config\/?$/, handler: handleConfig },
  { method: 'GET', pattern: /^\/api\/health\/?$/, handler: handleHealth },
  { method: 'GET', pattern: /^\/api\/comments\/count\/?$/, handler: handleCount },
  { method: 'GET', pattern: /^\/api\/views\/?$/, handler: handleViewsGet },
  { method: 'POST', pattern: /^\/api\/views\/?$/, handler: handleViewsPost },
  { method: 'GET', pattern: /^\/api\/comments\/?$/, handler: handleList },
  { method: 'POST', pattern: /^\/api\/comments\/?$/, handler: handleCreate },
  { method: 'POST', pattern: /^\/api\/comments\/(\d+)\/like\/?$/, handler: handleLike },
  { method: 'DELETE', pattern: /^\/api\/comments\/(\d+)\/like\/?$/, handler: handleUnlike },
  { method: 'GET', pattern: /^\/api\/admin\/stats\/?$/, handler: handleAdminStats },
  { method: 'GET', pattern: /^\/api\/admin\/views\/?$/, handler: handleAdminViewsGet },
  { method: 'PUT', pattern: /^\/api\/admin\/views\/?$/, handler: handleAdminViewsPut },
  { method: 'DELETE', pattern: /^\/api\/admin\/views\/?$/, handler: handleAdminViewsDelete },
  { method: 'POST', pattern: /^\/api\/admin\/comments\/(\d+)\/reply\/?$/, handler: handleAdminReply },
  { method: 'GET', pattern: /^\/api\/admin\/comments\/?$/, handler: handleAdminList },
  { method: 'PUT', pattern: /^\/api\/admin\/comments\/(\d+)\/?$/, handler: handleAdminUpdate },
  { method: 'DELETE', pattern: /^\/api\/admin\/comments\/(\d+)\/?$/, handler: handleAdminDelete }
]

interface MatchedRoute {
  handler: Route['handler']
  params: Record<string, string>
}

function matchRoute(method: string, pathname: string): MatchedRoute | null {
  for (const route of routes) {
    if (route.method !== method) continue
    const match = route.pattern.exec(pathname)
    if (!match) continue
    const params: Record<string, string> = {}
    if (match[1] !== undefined) params.id = match[1]
    return { handler: route.handler, params }
  }
  return null
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const origin = request.headers.get('Origin')
  const cors = buildCors(origin, env)

  // 管理后台已拆分为独立的 Cloudflare Pages 项目，评论/统计域名只做跳转
  if (url.pathname === '/admin' || url.pathname === '/admin/') {
    return Response.redirect(`https://${ADMIN_HOST}/`, 302)
  }

  const respond = (body: unknown, status = 200): Response => {
    const headers = new Headers(cors)
    headers.set('Content-Type', 'application/json; charset=utf-8')
    headers.set('Cache-Control', 'no-store')
    headers.set('X-Content-Type-Options', 'nosniff')
    return new Response(JSON.stringify(body), { status, headers })
  }

  if (origin && !isOriginAllowed(origin, env)) {
    return respond({ code: 'origin_denied', message: '来源不被允许' }, 403)
  }

  if (request.method === 'OPTIONS') {
    const headers = new Headers(cors)
    headers.set('X-Content-Type-Options', 'nosniff')
    return new Response(null, { status: 204, headers })
  }

  try {
    const matched = matchRoute(request.method, url.pathname)
    if (!matched) throw new ApiError(404, 'not_found', '接口不存在')
    return await matched.handler({ request, env, url, params: matched.params, respond })
  } catch (error) {
    if (error instanceof ApiError) {
      return respond({ code: error.code, message: error.message, ...error.extra }, error.status)
    }
    console.error('[zzzblog-comments] unhandled error', error)
    return respond({ code: 'internal_error', message: '服务器内部错误' }, 500)
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env)
  }
}
