/**
 * 请求体解析与字段校验。所有失败都返回契约里约定的 code，消息不暴露内部细节。
 */

import type { CommentStatus, SortOrder } from './types'

export const MAX_BODY_BYTES = 8192
export const DEFAULT_COMMENT_MAX_LENGTH = 2000
export const NAME_MAX_LENGTH = 24
export const EMAIL_MAX_LENGTH = 120
export const URL_MAX_LENGTH = 200
export const MAX_PAGE_SIZE = 50
export const ADMIN_PAGE_SIZE = 100

// eslint-disable-next-line no-control-regex -- 需要显式去掉控制字符
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/g
const EMAIL_PATTERN = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/
const SLUG_PATTERN = /^[A-Za-z0-9._/-]{1,120}$/
const COMMENT_ID_PATTERN = /^\d{1,15}$/

export type Failure = {
  ok: false
  code: string
  message: string
  status?: number
}

export type Result<T> = { ok: true; value: T } | Failure

function fail(code: string, message: string, status?: number): Failure {
  return { ok: false, code, message, status }
}

export function charLength(value: string): number {
  return Array.from(value).length
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 昵称：去掉控制字符后 trim，1~24 个字符。 */
export function cleanPostSlug(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const slug = value.trim()
  return SLUG_PATTERN.test(slug) ? slug : null
}

/** 浏览统计的匿名访客标识：1~64 位安全字符，由前端 localStorage 生成 */
export function cleanVisitorId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const id = value.trim()
  if (!id || id.length > 64) return null
  return /^[A-Za-z0-9._:-]+$/.test(id) ? id : null
}

export function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.replace(CONTROL_CHARACTERS, '').trim()
  if (!name) return null
  if (charLength(name) > NAME_MAX_LENGTH) return null
  return name
}

/** 邮箱：返回 null 表示未填，undefined 表示格式不合法。 */
export function cleanEmail(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') return undefined
  const email = value.trim().toLowerCase()
  if (!email) return null
  if (email.length > EMAIL_MAX_LENGTH) return undefined
  if (!EMAIL_PATTERN.test(email)) return undefined
  return email
}

/** 网址：返回 null 表示未填，undefined 表示不合法；只允许 http/https。 */
export function cleanUrl(value: unknown, maxLength = URL_MAX_LENGTH): string | null | undefined {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') return undefined
  const url = value.trim()
  if (!url) return null
  if (url.length > maxLength) return undefined
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    if (!parsed.hostname) return undefined
    return url
  } catch {
    return undefined
  }
}

/** 正文：保留换行，去掉 NUL，1~maxLength 个字符。 */
export function cleanContent(value: unknown, maxLength = DEFAULT_COMMENT_MAX_LENGTH): string | null {
  if (typeof value !== 'string') return null
  // eslint-disable-next-line no-control-regex -- 正文里不允许出现 NUL
  const content = value.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim()
  if (!content) return null
  if (charLength(content) > maxLength) return null
  return content
}

/** parentId：正整数字面量；null/'' 视为没有父级。 */
export function cleanParentId(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === '') return null
  const id = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  if (!Number.isInteger(id) || id <= 0) return undefined
  return id
}

export function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  const text = value.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim()
  return charLength(text) > maxLength ? text.slice(0, maxLength) : text
}

export interface CommentPayload {
  postSlug: string
  postTitle: string
  postUrl: string
  name: string
  email: string | null
  url: string | null
  content: string
  parentId: number | null
  turnstileToken: string | null
}

export function validateCommentPayload(
  input: Record<string, unknown>,
  maxLength = DEFAULT_COMMENT_MAX_LENGTH
): Result<CommentPayload> {
  const postSlug = typeof input.postSlug === 'string' ? input.postSlug.trim() : ''
  if (!SLUG_PATTERN.test(postSlug)) return fail('invalid_slug', '文章标识不合法')

  const name = cleanName(input.name)
  if (!name) return fail('invalid_name', '昵称需为 1~24 个字符')

  const email = cleanEmail(input.email)
  if (email === undefined) return fail('invalid_email', '邮箱格式不正确')

  const url = cleanUrl(input.url)
  if (url === undefined) return fail('invalid_url', '网址仅支持 http/https 且不超过 200 字符')

  const content = cleanContent(input.content, maxLength)
  if (content === null) return fail('invalid_content', '正文需为 1~' + maxLength + ' 个字符')

  const parentId = cleanParentId(input.parentId)
  if (parentId === undefined) return fail('invalid_parent', '回复目标不合法')

  const postTitle = cleanText(input.postTitle, 200)
  const postUrl = cleanUrl(input.postUrl, 500) ?? ''
  const token = typeof input.turnstileToken === 'string' ? input.turnstileToken.trim() : ''
  const turnstileToken = token ? token.slice(0, 4096) : null

  return {
    ok: true,
    value: {
      postSlug,
      postTitle,
      postUrl,
      name,
      email,
      url,
      content,
      parentId,
      turnstileToken
    }
  }
}

export function validateReplyPayload(
  input: Record<string, unknown>,
  maxLength = DEFAULT_COMMENT_MAX_LENGTH
): Result<{ content: string; name: string | null }> {
  const content = cleanContent(input.content, maxLength)
  if (content === null) return fail('invalid_content', '正文需为 1~' + maxLength + ' 个字符')

  if (input.name === undefined || input.name === null || input.name === '') {
    return { ok: true, value: { content, name: null } }
  }
  const name = cleanName(input.name)
  if (!name) return fail('invalid_name', '昵称需为 1~24 个字符')
  return { ok: true, value: { content, name } }
}

export function validateAdminPatch(
  input: Record<string, unknown>
): Result<{ status?: CommentStatus; isPinned?: boolean }> {
  const patch: { status?: CommentStatus; isPinned?: boolean } = {}
  if (input.status !== undefined && input.status !== null) {
    if (input.status !== 'approved' && input.status !== 'pending' && input.status !== 'spam') {
      return fail('invalid_status', '状态不合法')
    }
    patch.status = input.status
  }
  if (input.isPinned !== undefined && input.isPinned !== null) {
    if (typeof input.isPinned !== 'boolean') return fail('invalid_payload', 'isPinned 必须是布尔值')
    patch.isPinned = input.isPinned
  }
  if (patch.status === undefined && patch.isPinned === undefined) {
    return fail('invalid_payload', '没有可更新的字段')
  }
  return { ok: true, value: patch }
}

/** 读取 JSON 请求体，超过 maxBytes 返回 413。 */
export async function readJsonBody(
  request: Request,
  maxBytes = MAX_BODY_BYTES
): Promise<Result<Record<string, unknown>>> {
  const declared = Number(request.headers.get('Content-Length') ?? '')
  if (Number.isFinite(declared) && declared > maxBytes) {
    return fail('payload_too_large', '请求体不能超过 8KB', 413)
  }

  let raw = ''
  try {
    raw = await request.text()
  } catch {
    return fail('invalid_body', '请求体读取失败')
  }

  if (new TextEncoder().encode(raw).length > maxBytes) {
    return fail('payload_too_large', '请求体不能超过 8KB', 413)
  }
  if (!raw.trim()) return fail('invalid_body', '请求体不能为空')

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return fail('invalid_body', '请求体必须是合法 JSON')
  }
  if (!isPlainObject(parsed)) return fail('invalid_body', '请求体必须是 JSON 对象')
  return { ok: true, value: parsed }
}

export function parsePage(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page > 0 ? page : 1
}

export function parseLimit(value: string | null, fallback: number, max: number): number {
  const limit = Number(value)
  if (!Number.isInteger(limit) || limit <= 0) return fallback
  return Math.min(limit, max)
}

export function parseSort(value: string | null): SortOrder {
  return value === 'hot' ? 'hot' : 'new'
}

export function parseStatus(value: string | null): CommentStatus | 'all' {
  if (value === 'pending' || value === 'approved' || value === 'spam') return value
  return 'all'
}

export function parseCommentId(value: string | null | undefined): number | null {
  if (!value || !COMMENT_ID_PATTERN.test(value)) return null
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}
