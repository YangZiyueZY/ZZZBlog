import type {
  CosFeed,
  CosFilterState,
  CosGameEntry,
  CosGameMeta,
  CosImage,
  CosMeta,
  CosPost,
  CosProviderMeta,
  CosSourceMeta,
  CosVideo,
} from '../../src/types/cosgallery'

/**
 * Cos 画廊数据层：CosGallery API v1 的只读客户端。
 *
 * - 只在客户端发请求：vite-ssg 预渲染时 typeof window === 'undefined'，直接抛
 *   CosApiError(ssr_unavailable)，页面在 onMounted 里再拉数据，不让 SSR 白发请求；
 * - dev 走 vite 代理 /cos-api（同源，绕开 CORS），生产直连 cos.ailian.kdns.fr，
 *   可用 VITE_COS_API_BASE 覆盖；
 * - 每次请求 12s 超时（AbortController，外部 signal 一起 abort），cache: 'no-store'
 *   —— 接口自带 max-age=60，靠浏览器缓存会让「刷新」按钮形同虚设；
 * - 失败统一成 CosApiError，message 是给用户看的中文，UI 只负责展示 display；
 * - /api/meta 本地缓存 24 小时（来源清单很少变），首屏 feed 缓存 30 分钟，
 *   翻页结果不缓存；缓存结构对不上就丢弃重拉，宁可多一次请求也不能把 UI 打崩；
 * - 缩略图只对白名单里的 CDN 主机拼 x-oss-process（其它主机拼了会 404）。
 *
 * API 契约见 src/types/cosgallery.ts 与 CosGallery 仓库 docs/API-CONTRACT.md。
 * 限流 120 req/60s/IP，429 带 Retry-After（秒）。
 */

/** dev 走 vite 代理（同源，避开 CORS）；生产直连，可用 VITE_COS_API_BASE 覆盖 */
export const COS_API_BASE = (import.meta.env?.DEV ? '/cos-api' : import.meta.env?.VITE_COS_API_BASE || 'https://cos.ailian.kdns.fr').replace(/\/+$/, '')

/** 首屏数据本地缓存有效期：30 分钟 */
export const COS_CACHE_TTL = 30 * 60 * 1000

/** localStorage 键前缀 */
export const COS_CACHE_PREFIX = 'zzzblog:cos-gallery:v1'

/** 单次请求超时：12 秒 */
const REQUEST_TIMEOUT = 12000
/** /api/meta 本地缓存有效期：24 小时 */
const META_CACHE_TTL = 24 * 60 * 60 * 1000
/** /api/meta 缓存键：zzzblog:cos-gallery:v1:meta */
// v2：上游新增 HoYoLAB / X 两个 provider，旧 meta 缓存必须失效重拉
const META_CACHE_KEY = `${COS_CACHE_PREFIX}:meta:v2`
/** 首屏 feed 缓存键后缀：zzzblog:cos-gallery:v1:feed:<provider|game|source> */
const FEED_CACHE_PATH = ':feed:'
/** 默认缩略图宽度 */
const THUMB_WIDTH = 640
/** 默认筛选：米游社 · 原神 · 热门（取不到时退到 meta 里的第一项） */
const DEFAULT_PROVIDER = 'miyoushe'
const DEFAULT_GAME = '原神'
const DEFAULT_SOURCE = 'hot'
/**
 * 只有这几家 CDN 支持「原图 + x-oss-process」动态缩放（米游社 / 库街区图床）。
 * 其它主机（B 站、微博等外链）加上参数只会 404，原样返回。
 */
const THUMB_HOSTS = new Set([
  'upload-bbs.miyoushe.com',
  'upload-bbs.mihoyo.com',
  'prod-alicdn-community.kurobbs.com',
  // HoYoLAB 图床同样支持 x-oss-process（实测 75KB → 45KB）
  'upload-os-bbs.hoyolab.com',
])
const THUMB_PROCESS_KEY = 'x-oss-process='
/** 来源色点：米游社黄 / 森空岛绿 / 库街区蓝 / HoYoLAB 青 / X 浅灰 */
const PROVIDER_ACCENTS: Record<string, string> = {
  miyoushe: '#f1d801',
  skland: '#6bbd00',
  kuro: '#4663fd',
  hoyolab: '#4cc2ff',
  x: '#e7e9ea',
}
const FALLBACK_ACCENT = '#f1d801'

export interface CosApiErrorOptions {
  status: number
  code: string
  /** 服务端返回的 detail 原文 / 浏览器异常信息，仅用于排查 */
  detail?: string
  requestId?: string
  retryAfter?: number
}

/** 请求失败（网络 / CORS / HTTP / 限流）统一错误 */
export class CosApiError extends Error {
  readonly status: number
  readonly code: string
  readonly requestId: string
  readonly retryAfter: number

  constructor(message: string, options: CosApiErrorOptions) {
    super(message)
    this.name = 'CosApiError'
    this.status = options.status
    this.code = options.code
    this.requestId = options.requestId ?? ''
    this.retryAfter = options.retryAfter ?? 0
  }

  /** 给用户看的一句话（429 时补上重试建议） */
  get display(): string {
    if (this.status === 429 && this.retryAfter > 0) {
      return `${this.message}（约 ${this.retryAfter} 秒后可重试）`
    }
    return this.message
  }
}

/* ===== 基础校验工具 ===== */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** 非空字符串，否则回退默认值 */
const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' && value.trim() ? value : fallback

/** 非空字符串，否则 null（用于 cursor / next_cursor） */
const asNullableString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

/** 有限数字，否则 null */
const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : []

const pad2 = (value: number): string => String(value).padStart(2, '0')

/* ===== 请求 ===== */

/**
 * 请求被取消（组件卸载 / 切筛选 / 关灯箱）：仍然是 CosApiError（code 'aborted'），
 * 但 name 对齐 DOM 的 AbortError —— 展示层通常用 error.name === 'AbortError'
 * 判断「不是失败，别弹提示」，这样两边都能拦住。
 */
class CosAbortError extends CosApiError {
  constructor() {
    super('Cos 画廊请求已取消', { status: 0, code: 'aborted' })
    this.name = 'AbortError'
  }
}

const abortError = (): CosApiError => new CosAbortError()

/** 接口返回的 JSON 结构不对（缺字段 / 类型不符） */
const badPayload = (endpoint: string): CosApiError =>
  new CosApiError(`Cos 画廊 ${endpoint} 返回的数据结构异常`, { status: 0, code: 'bad_payload' })

function defaultHttpMessage(status: number): string {
  if (status === 429) return 'Cos 画廊接口请求过于频繁，请稍后再试'
  if (status === 404) return 'Cos 画廊接口不存在（404），请检查 API 基址'
  if (status >= 500) return `Cos 画廊接口暂时不可用（HTTP ${status}）`
  return `Cos 画廊接口返回 HTTP ${status}`
}

/** Retry-After 既可能是秒数，也可能是 HTTP 日期，两种都认 */
function parseRetryAfter(raw: string | null, now = Date.now()): number {
  if (!raw) return 0
  const text = raw.trim()
  if (!text) return 0
  const seconds = Number(text)
  if (Number.isFinite(seconds)) return seconds > 0 ? Math.ceil(seconds) : 0
  const at = Date.parse(text)
  if (Number.isFinite(at)) return Math.max(0, Math.ceil((at - now) / 1000))
  return 0
}

/** HTTP !ok → 读 body 的 detail / code / request_id，429 再带 Retry-After */
async function httpError(response: Response): Promise<CosApiError> {
  let detail = ''
  let code = ''
  let requestId = response.headers.get('x-request-id') ?? ''
  try {
    const body: unknown = await response.json()
    if (isRecord(body)) {
      detail = asString(body.detail) || asString(body.message)
      code = asString(body.code)
      requestId = asString(body.request_id) || requestId
    }
  } catch {
    // body 不是 JSON（网关错误页 / 空响应）：只用状态码兜底
  }
  return new CosApiError(detail || defaultHttpMessage(response.status), {
    status: response.status,
    code: code || `http_${response.status}`,
    requestId,
    retryAfter: parseRetryAfter(response.headers.get('Retry-After')),
  })
}

/**
 * GET JSON。
 * - SSR 不发请求，直接抛 CosApiError；
 * - 12 秒超时与外部 signal 共用一个 AbortController；
 * - 任何异常都收敛成 CosApiError，调用方不需要再判断 error 类型。
 */
async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  if (typeof window === 'undefined') {
    throw new CosApiError('Cos 画廊接口只能在浏览器端请求', { status: 0, code: 'ssr_unavailable' })
  }
  if (signal?.aborted) throw abortError()

  const controller = new AbortController()
  let timedOut = false
  const timer = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, REQUEST_TIMEOUT)
  const onAbort = () => controller.abort()
  if (signal) signal.addEventListener('abort', onAbort, { once: true })

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      // 接口对同一 URL 回 max-age=60，绕开浏览器缓存才能保证「刷新」真的重新拉
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) throw await httpError(response)
    try {
      return await response.json()
    } catch {
      throw new CosApiError('Cos 画廊接口返回的数据无法解析', {
        status: response.status,
        code: 'invalid_json',
        requestId: response.headers.get('x-request-id') ?? '',
      })
    }
  } catch (error) {
    if (error instanceof CosApiError) throw error
    // 用户切走页面 / 组件卸载：不算错误，给个可识别的 code 让 UI 安静退出
    if (signal?.aborted) throw abortError()
    if (timedOut) {
      throw new CosApiError(`Cos 画廊接口响应超时（${Math.round(REQUEST_TIMEOUT / 1000)} 秒）`, {
        status: 0,
        code: 'timeout',
      })
    }
    // 跨域被拦、断网、DNS 失败在这里长得一模一样，只能给一句笼统的提示
    throw new CosApiError('无法连接 Cos 画廊接口（可能是跨域限制或网络问题）', {
      status: 0,
      code: 'network_error',
      detail: error instanceof Error ? error.message : '',
    })
  } finally {
    globalThis.clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/* ===== /api/meta 解析 ===== */

function normalizeSources(raw: unknown): CosSourceMeta[] {
  if (!Array.isArray(raw)) return []
  const sources: CosSourceMeta[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const id = asString(entry.id)
    if (!id) continue
    sources.push({ id, label: asString(entry.label, id) })
  }
  return sources
}

function normalizeGame(raw: unknown): CosGameMeta | null {
  if (!isRecord(raw)) return null
  const id = asString(raw.id)
  if (!id) return null
  return {
    id,
    name: asString(raw.name, id),
    aliases: asStringArray(raw.aliases),
    sources: normalizeSources(raw.sources),
  }
}

/**
 * /api/meta 归一化：只保留 id 齐全的 provider / game，
 * 缺 aliases / label 的字段补齐默认值——UI 直接读这些字段，不能是 undefined。
 */
function normalizeMeta(raw: unknown): CosMeta {
  if (!isRecord(raw)) throw badPayload('/api/meta')

  const providers: CosProviderMeta[] = []
  const rawProviders = Array.isArray(raw.providers) ? raw.providers : []
  for (const entry of rawProviders) {
    if (!isRecord(entry)) continue
    const id = asString(entry.id)
    if (!id) continue
    const games = (Array.isArray(entry.games) ? entry.games : [])
      .map((game) => normalizeGame(game))
      .filter((game): game is CosGameMeta => game !== null)
    // 没有游戏可选的来源在筛选器里只是一行空白，直接丢掉
    if (!games.length) continue
    providers.push({ id, name: asString(entry.name, id), games })
  }
  if (!providers.length) throw badPayload('/api/meta')

  const rawLimits = raw.limits
  const maxCount = isRecord(rawLimits) ? asNumber(rawLimits.max_count) : null
  const meta: CosMeta = {
    app: asString(raw.app, 'Cos 画廊'),
    version: asString(raw.version),
    api_version: asString(raw.api_version),
    providers,
  }
  if (maxCount !== null) {
    meta.limits = {
      max_count: maxCount,
      default_count: isRecord(rawLimits) ? asNumber(rawLimits.default_count) : null,
    }
  }
  return meta
}

/* ===== /api/feed 解析 ===== */

function normalizeImages(raw: unknown): CosImage[] {
  if (!Array.isArray(raw)) return []
  const images: CosImage[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const url = asString(entry.url)
    if (!url) continue
    images.push({ url, width: asNumber(entry.width), height: asNumber(entry.height) })
  }
  return images
}

/** 视频元信息：feed 里没有 url / duration，详情里才有，缺字段一律给安全默认值 */
function normalizeVideo(raw: unknown): CosVideo | null {
  if (!isRecord(raw)) return null
  const id = asString(raw.id)
  if (!id) return null
  const width = asNumber(raw.width)
  const height = asNumber(raw.height)
  const duration = asNumber(raw.duration)
  const video: CosVideo = {
    id,
    cover: asString(raw.cover),
    width,
    height,
  }
  if (duration !== null && duration > 0) video.duration = duration
  const url = asString(raw.url)
  if (url) video.url = url
  return video
}

function normalizePost(raw: unknown, fallbackProvider: string): CosPost | null {
  if (!isRecord(raw)) return null
  const postId = asString(raw.post_id)
  if (!postId) return null
  const images = normalizeImages(raw.images)
  const postType = asNumber(raw.post_type)
  const video = normalizeVideo(raw.video)
  const post: CosPost = {
    post_id: postId,
    provider: asString(raw.provider, fallbackProvider),
    post_url: asString(raw.post_url),
    title: asString(raw.title),
    author: asString(raw.author),
    // 秒级时间戳：拿不到就 0，formatCosTime 会返回空串而不是 NaN
    created_at: asNumber(raw.created_at) ?? 0,
    // 库街区部分帖子没有封面：退到首图，展示层再退到占位图
    cover: asString(raw.cover) || images[0]?.url || '',
    images,
    image_count: asNumber(raw.image_count) ?? images.length,
  }
  if (postType !== null) post.post_type = postType
  if (video) post.video = video
  // v1.2 兼容加字段：标签与正文纯文本（供展示与服务端二步筛选）
  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((item) => asString(item).trim()).filter(Boolean)
    : []
  if (tags.length) post.tags = tags
  const text = asString(raw.text)
  if (text) post.text = text
  return post
}

/** 是否视频帖：新接口看 post_type=2 / video，老接口没有这些字段时按图片处理 */
export function isVideoPost(post: CosPost): boolean {
  return post.post_type === 2 || Boolean(post.video)
}

/** /api/feed 归一化：posts 必须是数组、has_more 必须是 boolean，否则判结构异常 */
function normalizeFeed(raw: unknown, params: CosFilterState): CosFeed {
  if (!isRecord(raw)) throw badPayload('/api/feed')
  if (!Array.isArray(raw.posts)) throw badPayload('/api/feed')
  if (typeof raw.has_more !== 'boolean') throw badPayload('/api/feed')

  const provider = asString(raw.provider, params.provider)
  const posts: CosPost[] = []
  for (const entry of raw.posts) {
    const post = normalizePost(entry, provider)
    // 没有 post_id 的条目点不进去也没法做 key，直接跳过
    if (post) posts.push(post)
  }

  const keyword = asString(raw.keyword)
  const base: CosFeed = {
    provider,
    game: asString(raw.game, params.game),
    source: asString(raw.source, params.source),
    cursor: asNullableString(raw.cursor),
    next_cursor: asNullableString(raw.next_cursor),
    has_more: raw.has_more,
    fetched_at: asString(raw.fetched_at),
    cache: asString(raw.cache),
    posts,
  }
  if (keyword) base.keyword = keyword
  if (Array.isArray(raw.keywords)) {
    const keywords = raw.keywords.map((item) => asString(item).trim()).filter(Boolean)
    if (keywords.length) base.keywords = keywords
  }
  return base
}

/* ===== localStorage 缓存 ===== */

/** 读缓存信封 { savedAt, data }；过期 / 结构不符 / 隐私模式一律当没缓存 */
function readCachedData(key: string, ttl: number): unknown {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return null
    const savedAt = asNumber(parsed.savedAt) ?? 0
    if (savedAt <= 0 || Date.now() - savedAt > ttl) return null
    return parsed.data ?? null
  } catch {
    return null
  }
}

function writeCachedData(key: string, data: unknown): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }))
  } catch {
    // 隐私模式 / 配额不足时忽略缓存，不影响本次展示
  }
}

function dropCachedData(key: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(key)
  } catch {
    // 忽略
  }
}

/** /api/meta 缓存：结构对不上（旧版本 / 手改过）就丢掉重拉 */
function readMetaCache(): CosMeta | null {
  const data = readCachedData(META_CACHE_KEY, META_CACHE_TTL)
  if (!isRecord(data)) return null
  const providers = data.providers
  if (!Array.isArray(providers) || !providers.length) {
    dropCachedData(META_CACHE_KEY)
    return null
  }
  const complete = providers.every(
    (provider) =>
      isRecord(provider) &&
      typeof provider.id === 'string' &&
      Array.isArray(provider.games) &&
      provider.games.every(
        (game) => isRecord(game) && typeof game.id === 'string' && Array.isArray(game.sources),
      ),
  )
  if (!complete) {
    dropCachedData(META_CACHE_KEY)
    return null
  }
  try {
    // 命中也走一遍归一化：旧缓存可能缺 aliases / label，补齐后 UI 才安全
    return normalizeMeta(data)
  } catch {
    dropCachedData(META_CACHE_KEY)
    return null
  }
}

/**
 * 首屏 feed 缓存键：
 * - 传 cosFilterKey(filter) 的结果（provider|game|source）即可，内部补前缀；
 * - 也接受已经带前缀的完整键，方便 UI 直接透传 / 调试。
 */
function resolveFeedCacheKey(key: string): string {
  const trimmed = key.trim()
  if (!trimmed) return ''
  return trimmed.startsWith(COS_CACHE_PREFIX) ? trimmed : `${COS_CACHE_PREFIX}${FEED_CACHE_PATH}${trimmed}`
}

/** 把 /api/meta 的 providers[].games[] 拉平成筛选器条目（保持接口顺序） */
export function cosGameEntries(meta: CosMeta): CosGameEntry[] {
  return meta.providers.flatMap((provider) => provider.games.map((game) => ({ provider, game })))
}

/** 默认筛选：米游社 · 原神 · 热门（取不到时退到 meta 里的第一项） */
export function defaultCosFilter(meta: CosMeta): CosFilterState {
  const first = cosGameEntries(meta)[0]
  if (!first) return { provider: '', game: '', source: '' }

  // 偏好的来源必须是「有游戏可选」的，否则会拼出 provider 与 game 不匹配的组合
  const provider =
    meta.providers.find((item) => item.id === DEFAULT_PROVIDER && item.games.length > 0) ?? first.provider
  const game = provider.games.find((item) => item.id === DEFAULT_GAME) ?? provider.games[0]
  if (!game) return { provider: provider.id, game: '', source: '' }
  const source = game.sources.find((item) => item.id === DEFAULT_SOURCE) ?? game.sources[0]
  return { provider: provider.id, game: game.id, source: source?.id ?? '' }
}

/**
 * 二步筛选关键词归一化：支持逗号 / 中文逗号一次拆多个，
 * trim、去前导 #、忽略空串、大小写不敏感去重（保留首次出现的写法与顺序）。
 */
export function normalizeCosKeywords(input: string[] | string | undefined): string[] {
  const raw = Array.isArray(input) ? input : input ? [input] : []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    for (const part of String(item ?? '').split(/[,，]/)) {
      const word = part.trim().replace(/^#+/, '').trim()
      if (!word) continue
      const lower = word.toLowerCase()
      if (seen.has(lower)) continue
      seen.add(lower)
      out.push(word)
    }
  }
  return out
}

/**
 * 缓存键 / 去重键：provider|game|source，带搜索词 / 二步筛选时追加。
 * keywords 参与缓存键（与上游一致），否则同一榜单的不同筛选会互相覆盖。
 */
export function cosFilterKey(
  filter: CosFilterState,
  extras?: { keyword?: string; keywords?: string[] },
): string {
  const parts = [filter.provider, filter.game, filter.source]
  const keyword = (extras?.keyword ?? '').trim()
  if (keyword) parts.push('k=' + keyword)
  const keywords = normalizeCosKeywords(extras?.keywords)
  if (keywords.length) parts.push('f=' + keywords.join(','))
  return parts.join('|')
}

/** GET /api/meta（带本地缓存） */
export async function loadCosMeta(options?: { signal?: AbortSignal; force?: boolean }): Promise<CosMeta> {
  if (options?.signal?.aborted) throw abortError()
  if (!options?.force) {
    const cached = readMetaCache()
    if (cached) return cached
  }
  const raw = await fetchJson(`${COS_API_BASE}/api/meta`, options?.signal)
  const meta = normalizeMeta(raw)
  writeCachedData(META_CACHE_KEY, meta)
  return meta
}

/**
 * GET /api/posts/{post_id}?provider= —— 单帖详情。
 * 视频帖的播放直链只在这里给（mp4 优先，只有 HLS 时是 m3u8），
 * 解析失败时接口仍返回 200、video.url 为空串，由 UI 回退到封面 + 原帖。
 */
export async function loadCosPostVideo(
  provider: string,
  postId: string,
  signal?: AbortSignal,
): Promise<CosVideo | null> {
  const id = postId.trim()
  if (!id) return null
  const query = new URLSearchParams()
  if (provider) query.set('provider', provider)
  const url = `${COS_API_BASE}/api/posts/${encodeURIComponent(id)}${query.toString() ? '?' + query.toString() : ''}`
  const raw = await fetchJson(url, signal)
  if (!isRecord(raw)) return null
  return normalizeVideo(raw.video)
}

/** GET /api/feed（cursor 翻页；首屏结果缓存 30 分钟） */
export async function loadCosFeed(params: {
  provider: string
  game: string
  source: string
  /** source=search 的 API 级搜索词 */
  keyword?: string
  /** 二步筛选关键词（服务端 AND 匹配，逗号分隔传给 keywords） */
  keywords?: string[]
  cursor?: string | null
  refresh?: boolean
  signal?: AbortSignal
}): Promise<CosFeed> {
  if (params.signal?.aborted) throw abortError()

  const provider = params.provider.trim()
  const game = params.game.trim()
  const source = params.source.trim()
  if (!provider || !game || !source) {
    throw new CosApiError('请先选择数据来源、游戏与榜单', { status: 0, code: 'invalid_params' })
  }

  const keyword = (params.keyword ?? '').trim()
  if (source === 'search' && !keyword) {
    throw new CosApiError('搜索需要先输入关键词', { status: 0, code: 'invalid_params' })
  }
  const keywords = normalizeCosKeywords(params.keywords)
  const filter: CosFilterState = { provider, game, source }
  const cacheKey = cosFilterKey(filter, { keyword, keywords })

  const cursor = params.cursor?.trim() ?? ''
  const firstPage = cursor === ''

  // 首屏优先吃本地缓存；翻页一律走网络（cursor 是服务端一次性的）
  if (firstPage && !params.refresh) {
    const cached = readCosFeedCache(cacheKey)
    if (cached) return cached
  }

  const query = new URLSearchParams({ provider, game, source })
  if (keyword) query.set('keyword', keyword)
  if (keywords.length) query.set('keywords', keywords.join(','))
  if (cursor) query.set('cursor', cursor)
  // refresh=1 让服务端跳过它自己的 60s 缓存
  if (params.refresh) query.set('refresh', '1')

  const raw = await fetchJson(`${COS_API_BASE}/api/feed?${query.toString()}`, params.signal)
  const feed = normalizeFeed(raw, filter)
  if (firstPage) writeCosFeedCache(cacheKey, feed)
  return feed
}

/** 原图 → 640w webp 缩略图（仅白名单 CDN 主机支持 x-oss-process） */
/**
 * X（Twitter）媒体：直连 pbs.twimg.com 或经 X-Proxy 的 /media/pbs.twimg.com/ 路径。
 * 列表缩略图把 `name=large` 换成 `name=small`（上游同策略），灯箱仍用原图 URL。
 */
function isXMediaUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.hostname.toLowerCase() === 'pbs.twimg.com') return true
    return parsed.pathname.includes('/media/pbs.twimg.com/')
  } catch {
    return false
  }
}

export function thumbUrl(url: string, width?: number): string {
  if (!url) return ''
  const requested = typeof width === 'number' && Number.isFinite(width) ? width : THUMB_WIDTH
  const target = Math.max(1, Math.round(requested))
  if (isXMediaUrl(url) && target <= 720) {
    return url.replace(/([?&])name=[^&#]*/, '$1name=small')
  }
  if (!THUMB_HOSTS.has(hostOf(url))) return url
  return withOssProcess(url, `image/resize,w_${target}/format,webp`)
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    // 相对路径 / 协议相对地址：不可能是图片 CDN，原样放过
    return ''
  }
}

/**
 * 覆盖（而不是追加）已有的 x-oss-process，同时保留其它 query 与 hash 的原始写法：
 * 参数值里的 `/` `,` 不能用 URLSearchParams 拼——它会把它们转义成 %2F %2C，
 * 虽然 OSS 一般也认，但没必要给自己添一层不确定性。
 */
function withOssProcess(url: string, process: string): string {
  const hashAt = url.indexOf('#')
  const hash = hashAt >= 0 ? url.slice(hashAt) : ''
  const noHash = hashAt >= 0 ? url.slice(0, hashAt) : url
  const queryAt = noHash.indexOf('?')
  const path = queryAt >= 0 ? noHash.slice(0, queryAt) : noHash
  const search = queryAt >= 0 ? noHash.slice(queryAt + 1) : ''
  const kept = search
    .split('&')
    .filter((part) => part.length > 1 && !part.toLowerCase().startsWith(THUMB_PROCESS_KEY))
  kept.push(`${THUMB_PROCESS_KEY}${process}`)
  return `${path}?${kept.join('&')}${hash}`
}

/** 卡片封面：cover 优先，退到首图，都没有返回空串 */
export function coverOf(post: CosPost): string {
  return post.cover || post.images?.[0]?.url || ''
}

/** 秒级时间戳 → 「今天 / 昨天 / MM-DD / YYYY-MM-DD」 */
export function formatCosTime(createdAt: number): string {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return ''
  const date = new Date(createdAt * 1000)
  if (Number.isNaN(date.getTime())) return ''

  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  // 按「日历日」差算，而不是 (now - createdAt) / 86400000：
  // 夏令时切换那天只有 23 小时，用毫秒差会把「昨天」算成「今天」
  const diffDays = Math.round((todayStart - dayStart) / 86400000)
  if (diffDays === 0) return '今天'
  if (diffDays === 1) return '昨天'

  const monthDay = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  return date.getFullYear() === now.getFullYear() ? monthDay : `${date.getFullYear()}-${monthDay}`
}

/** 来源色点：米游社黄 / 森空岛绿 / 库街区蓝 / HoYoLAB 青 / X 浅灰 */
export function providerAccent(providerId: string): string {
  return PROVIDER_ACCENTS[providerId] ?? FALLBACK_ACCENT
}

/** 读取首屏缓存（过期/结构不符返回 null） */
export function readCosFeedCache(key: string): CosFeed | null {
  const cacheKey = resolveFeedCacheKey(key)
  if (!cacheKey) return null
  const data = readCachedData(cacheKey, COS_CACHE_TTL)
  // 结构校验：posts 必须是数组、has_more 必须是 boolean
  if (!isRecord(data) || !Array.isArray(data.posts) || typeof data.has_more !== 'boolean') {
    return null
  }
  try {
    return normalizeFeed(data, {
      provider: asString(data.provider),
      game: asString(data.game),
      source: asString(data.source),
    })
  } catch {
    return null
  }
}

/** 写入首屏缓存（只缓存 cursor 为空的首页，翻页结果不进缓存） */
export function writeCosFeedCache(key: string, feed: CosFeed): void {
  const cacheKey = resolveFeedCacheKey(key)
  if (!cacheKey) return
  if (feed.cursor) return
  writeCachedData(cacheKey, feed)
}
