import { withBase } from '../../src/config/site'
import type {
  PixivCommentPage,
  PixivIllust,
  PixivIllustPage,
  PixivImageSize,
  PixivUserProfile,
} from '../../src/types/pixiv'
import {
  normalizeCommentPage,
  normalizeIllustDetail,
  normalizeIllustPage,
  normalizeUserProfile,
} from '../../src/types/pixiv'

/**
 * Pixiv 页签数据层：pixiv-app-api（经 papi 反代）的只读客户端。
 *
 * - 配置先读站点 `/comments-config.json` 的 apiBaseUrl，再取 `${apiBase}/api/pixiv/config`
 *   （Worker 的公开端点，refresh token 永不下发浏览器）；
 * - 请求一律 `${config.apiBase}/pixiv-app-api${path}`，浏览器不带 Authorization，
 *   Bearer 由 papi 在边缘注入；12 秒超时 + `cache: 'no-store'`；
 * - SSR（vite-ssg 预渲染）阶段不发请求：pixivJson 直接抛 `ssr_unavailable`，
 *   loadPixivConfig 则返回兜底配置，页面在挂载后再拉真实数据；
 * - 缓存写在 localStorage：首屏 feed 30 分钟（`zzzblog:pixiv:v1:feed:<mode>`），
 *   详情 6 小时（`zzzblog:pixiv:v1:detail:<id>`），相关作品 6 小时（`zzzblog:pixiv:v1:related:<id>`，
 *   与详情分开存：两者返回结构不同，共用一个键会互相覆盖），结构对不上就丢弃重拉；
 * - 图片只走 `pixivImage()`：i.pximg.net 重写到图片反代，按档位换尺寸段，
 *   `_webp` 变体兜底成 `_70`；
 * - 失败统一成 PixivApiError，message 是给用户看的中文，UI 只负责展示 display。
 *
 * 契约见 ZZZBlogDocs/pixiv-integration-spec.md 第 5 节；类型见 src/types/pixiv.ts。
 */

export interface PixivRuntimeConfig {
  enabled: boolean
  apiBase: string
  imageBase: string
  allowR18: boolean
}

/** papi 默认基址（与 Worker seed 的 pixiv_api_base 一致） */
const DEFAULT_API_BASE = 'https://papi.sumuxi.cfd'
/** 图片反代默认基址（与 Worker seed 的 pixiv_image_base 一致） */
const DEFAULT_IMAGE_BASE = 'https://pixiv.ailian.kdns.fr'
/** 反代挂载点：${apiBase}/pixiv-app-api/v1/... → app-api.pixiv.net/v1/... */
const API_MOUNT = '/pixiv-app-api'
/** 图片源站：只有它需要重写到反代 */
const PIXIV_IMAGE_HOST = 'i.pximg.net'

/** 单次请求超时：12 秒 */
const REQUEST_TIMEOUT = 12000

/** 首屏 feed 缓存有效期：30 分钟 */
export const PIXIV_FEED_TTL = 30 * 60 * 1000
/** 详情 / 相关作品缓存有效期：6 小时 */
export const PIXIV_DETAIL_TTL = 6 * 60 * 60 * 1000
/** localStorage 键前缀 */
export const PIXIV_CACHE_PREFIX = 'zzzblog:pixiv:v1'

/** 尺寸档位 → pixiv 的尺寸段（反代与原图链路只认 _70 后缀） */
const SIZE_SEGMENTS: Record<Exclude<PixivImageSize, 'original'>, string> = {
  thumb: '360x360_70',
  medium: '540x540_70',
  // 1200x1200 不能带 _90（实测 403），无后缀才是合法尺寸段
  large: '1200x1200',
}

/** 当前图片反代基址：配置加载完成后由 loadPixivConfig 更新，pixivImage 同步读取 */
let runtimeImageBase = DEFAULT_IMAGE_BASE

export interface PixivApiErrorOptions {
  status?: number
  /** 机器可读的原因：ssr_unavailable / timeout / network_error / bad_payload ... */
  code?: string
  /** 服务端返回的 detail 原文 / 浏览器异常信息，仅用于排查 */
  detail?: string
}

/** 请求失败（网络 / CORS / HTTP / 超时）统一错误 */
export class PixivApiError extends Error {
  readonly status: number
  readonly code: string
  readonly detail: string

  constructor(message: string, options: PixivApiErrorOptions = {}) {
    super(message)
    this.name = 'PixivApiError'
    this.status = options.status ?? 0
    this.code = options.code ?? 'unknown'
    this.detail = options.detail ?? ''
  }

  /** 给用户看的一句话（UI 只展示这个，不拼 code / detail） */
  get display(): string {
    return this.message
  }
}

/**
 * 请求被取消（组件卸载 / 切筛选 / 关详情）：仍是 PixivApiError（code 'aborted'），
 * 但 name 对齐 DOM 的 AbortError，展示层用 error.name === 'AbortError' 即可静默退出。
 */
class PixivAbortError extends PixivApiError {
  constructor() {
    super('Pixiv 请求已取消', { status: 0, code: 'aborted' })
    this.name = 'AbortError'
  }
}

const abortError = (): PixivApiError => new PixivAbortError()

/* ===== 基础校验工具 ===== */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' && value.trim() ? value : fallback

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** 基址只接受 http(s)://，统一去掉尾斜杠，非法值回落默认 */
function trimBase(value: unknown, fallback: string): string {
  const raw = asString(value).trim().replace(/\/+$/, '')
  return /^https?:\/\//.test(raw) ? raw : fallback
}

/* ===== 运行时配置 ===== */

/** 兜底配置：配置端点不可用时页签仍可工作（enabled 兜底 true，避免整页空白） */
function fallbackConfig(): PixivRuntimeConfig {
  return {
    enabled: true,
    apiBase: DEFAULT_API_BASE,
    imageBase: DEFAULT_IMAGE_BASE,
    allowR18: false,
  }
}

let configPromise: Promise<PixivRuntimeConfig> | null = null

/** 真正拉配置：先拿评论服务基址，再取 Worker 的 /api/pixiv/config */
async function readRemoteConfig(): Promise<PixivRuntimeConfig> {
  const fallback = fallbackConfig()

  let apiBase = DEFAULT_API_BASE
  try {
    const response = await fetch(withBase('/comments-config.json'), { cache: 'no-cache' })
    if (response.ok) {
      const body: unknown = await response.json()
      // 配置端点挂在评论 Worker 上，基址与 comments-config.json 的 apiBaseUrl 保持一致
      apiBase = trimBase(isRecord(body) ? body.apiBaseUrl : '', DEFAULT_API_BASE)
    }
  } catch {
    // 站点配置读不到：继续用默认评论服务基址
  }

  const response = await fetch(`${apiBase}/api/pixiv/config`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`pixiv config HTTP ${response.status}`)
  const body: unknown = await response.json()
  if (!isRecord(body)) throw new Error('pixiv config bad payload')

  return {
    // 只有显式 false 才算关闭，字段缺失按可用处理
    enabled: body.enabled !== false,
    apiBase: trimBase(body.apiBase, fallback.apiBase),
    imageBase: trimBase(body.imageBase, fallback.imageBase),
    allowR18: body.allowR18 === true,
  }
}

/**
 * 读取运行时配置（模块级缓存，失败不缓存）。
 * - 契约签名是无参版本；这里多给一个 `force` 选项，管理端改完配置后可用于强制重取；
 * - SSR 阶段直接返回兜底配置，不让预渲染去发请求。
 */
export async function loadPixivConfig(options?: { force?: boolean }): Promise<PixivRuntimeConfig> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return fallbackConfig()
  if (options?.force) configPromise = null
  if (configPromise) return configPromise

  const pending = readRemoteConfig()
  configPromise = pending
  try {
    const config = await pending
    runtimeImageBase = config.imageBase
    return config
  } catch {
    // 失败不缓存：下次进入页签会重试
    if (configPromise === pending) configPromise = null
    return fallbackConfig()
  }
}

/* ===== 请求 ===== */

function defaultHttpMessage(status: number, code: string): string {
  if (code === 'r18_blocked') return '该作品包含 R18 内容，已在服务端屏蔽'
  if (code === 'origin_not_allowed') return '当前站点未被 Pixiv 代理放行（origin_not_allowed）'
  if (code === 'pixiv_disabled') return 'Pixiv 功能暂未启用'
  if (status === 429) return 'Pixiv 接口请求过于频繁，请稍后再试'
  if (status === 404) return 'Pixiv 接口不存在（404），请检查 API 基址'
  if (status >= 500) return `Pixiv 接口暂时不可用（HTTP ${status}）`
  return `Pixiv 接口返回 HTTP ${status}`
}

/** HTTP !ok → 读 papi 的 { error: { message } }，拿不到就用状态码兜底 */
async function httpError(response: Response): Promise<PixivApiError> {
  let code = ''
  let detail = ''
  try {
    const body: unknown = await response.json()
    if (isRecord(body)) {
      const error = isRecord(body.error) ? body.error : {}
      code = asString(error.message) || asString(body.message)
      detail = asString(body.detail)
    }
  } catch {
    // body 不是 JSON（网关错误页 / 空响应）：只用状态码兜底
  }
  return new PixivApiError(code && detail ? `${defaultHttpMessage(response.status, code)}：${detail}` : defaultHttpMessage(response.status, code), {
    status: response.status,
    code: code || `http_${response.status}`,
    detail,
  })
}

export interface PixivJsonOptions {
  /** 组件卸载 / 切筛选时中止请求 */
  signal?: AbortSignal
  /** 跳过本地缓存（刷新按钮） */
  refresh?: boolean
}

/** 拼接查询串：undefined / 空字符串直接丢掉，数字原样转字符串 */
function buildQuery(params?: Record<string, string | number | undefined>): string {
  if (!params) return ''
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    const text = String(value).trim()
    if (!text) continue
    search.set(key, text)
  }
  const query = search.toString()
  return query ? `?${query}` : ''
}

/** 缓存计划：键与 TTL 按契约第 5 节；不可缓存的接口返回 null */
interface CachePlan {
  key: string
  ttl: number
  /** 校验用：列表 / 详情 / 相关作品的返回结构各不相同，同一个键不能混装 */
  kind: 'feed' | 'detail' | 'related'
}

/** 首屏列表类接口（榜单 / 推荐 / 搜索）：30 分钟，键 zzzblog:pixiv:v1:feed:<mode> */
function feedPlan(clean: string, query: Record<string, string | number | undefined>): CachePlan | null {
  const mode = String(query.mode ?? '').trim() || 'day'
  const isManga = clean.includes('/manga/')

  if (/\/(illust|manga)\/ranking$/.test(clean)) {
    // 漫画榜单单独占一个槽，避免和插画榜单（mode 同名）互相覆盖
    const suffix = isManga ? `manga:${mode}` : mode
    return { key: `${PIXIV_CACHE_PREFIX}:feed:${suffix}`, ttl: PIXIV_FEED_TTL, kind: 'feed' }
  }
  if (/\/(illust|manga)\/recommended$/.test(clean)) {
    const suffix = isManga ? 'manga:recommended' : 'recommended'
    return { key: `${PIXIV_CACHE_PREFIX}:feed:${suffix}`, ttl: PIXIV_FEED_TTL, kind: 'feed' }
  }
  if (/\/search\/illust$/.test(clean)) {
    const word = String(query.word ?? '').trim()
    if (!word) return null
    // search_target / sort 会改变结果集，一并进键，避免换排序后读到旧列表
    const target = String(query.search_target ?? '').trim()
    const sort = String(query.sort ?? '').trim()
    const suffix = [word, target, sort].filter(Boolean).join(':')
    return { key: `${PIXIV_CACHE_PREFIX}:feed:search:${suffix}`, ttl: PIXIV_FEED_TTL, kind: 'feed' }
  }
  return null
}

function planCache(
  path: string,
  params?: Record<string, string | number | undefined>,
): CachePlan | null {
  const query = params ?? {}
  const clean = path.trim().replace(/\/+$/, '')

  // 详情：6 小时，键 zzzblog:pixiv:v1:detail:<id>
  if (/\/illust\/detail$/.test(clean)) {
    const id = String(query.illust_id ?? '').trim()
    if (!id) return null
    return { key: `${PIXIV_CACHE_PREFIX}:detail:${id}`, ttl: PIXIV_DETAIL_TTL, kind: 'detail' }
  }
  // 相关作品：6 小时，但必须和详情分开存 —— 详情返回 { illust }、相关返回 { illusts }，
  // 契约里的 detail:<id> 单槽装不下两种结构，会互相覆盖（相关命中详情 → 显示「没有相关作品」；
  // 详情命中相关 → normalizeIllustDetail 拿到 null），所以这里用 :related:<id>。
  if (/\/illust\/related$/.test(clean)) {
    const id = String(query.illust_id ?? '').trim()
    if (!id) return null
    return { key: `${PIXIV_CACHE_PREFIX}:related:${id}`, ttl: PIXIV_DETAIL_TTL, kind: 'related' }
  }

  return feedPlan(clean, query)
}

/** 只有首屏（没有 offset / page / cursor）才进缓存，翻页结果一律走网络 */
function isFirstPage(params?: Record<string, string | number | undefined>): boolean {
  const query = params ?? {}
  return query.offset === undefined && query.page === undefined && query.cursor === undefined
}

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

/** 缓存结构校验：列表必须有 illusts/rankingItems 数组，详情必须有 illust 对象 */
function isValidCached(plan: CachePlan, data: unknown): boolean {
  if (!isRecord(data)) return false
  if (plan.kind === 'detail') return isRecord(data.illust)
  return Array.isArray(data.illusts) || Array.isArray(data.rankingItems)
}

/** 读缓存：结构对不上（旧版本 / 手改过）就丢掉，宁可多一次请求也不能把 UI 打崩 */
function readCache<T>(plan: CachePlan): T | null {
  const data = readCachedData(plan.key, plan.ttl)
  if (data === null) return null
  if (!isValidCached(plan, data)) {
    dropCachedData(plan.key)
    return null
  }
  return data as T
}

/**
 * GET JSON（${apiBase}/pixiv-app-api${path}）。
 * - SSR 不发请求，直接抛 PixivApiError(ssr_unavailable)；
 * - 12 秒超时与外部 signal 共用一个 AbortController；
 * - 任何异常都收敛成 PixivApiError，调用方不需要再判断 error 类型；
 * - 首屏 feed / 详情 / 相关作品自动走 localStorage 缓存（见 planCache）。
 */
export async function pixivJson<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
  options?: PixivJsonOptions,
): Promise<T> {
  if (typeof window === 'undefined') {
    throw new PixivApiError('Pixiv 接口只能在浏览器端请求', { code: 'ssr_unavailable' })
  }
  if (options?.signal?.aborted) throw abortError()

  const config = await loadPixivConfig()
  if (!config.enabled) {
    throw new PixivApiError('Pixiv 功能暂未启用', { status: 0, code: 'pixiv_disabled' })
  }

  const clean = `/${path.trim().replace(/^\/+/, '')}`
  const plan = planCache(clean, params)
  const cacheable = plan !== null && isFirstPage(params)
  if (cacheable && !options?.refresh) {
    const cached = readCache<T>(plan)
    if (cached !== null) return cached
  }

  const url = `${config.apiBase}${API_MOUNT}${clean}${buildQuery(params)}`
  const signal = options?.signal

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
      // 反代/浏览器可能给缓存，绕开才能保证「刷新」真的重新拉
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) throw await httpError(response)

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new PixivApiError('Pixiv 接口返回的数据无法解析', {
        status: response.status,
        code: 'invalid_json',
      })
    }
    if (!isRecord(payload)) {
      throw new PixivApiError('Pixiv 接口返回的数据结构异常', {
        status: response.status,
        code: 'bad_payload',
      })
    }

    if (cacheable) writeCachedData(plan.key, payload)
    return payload as T
  } catch (error) {
    if (error instanceof PixivApiError) throw error
    // 用户切走页面 / 组件卸载：不算错误，给个可识别的 code 让 UI 安静退出
    if (signal?.aborted) throw abortError()
    if (timedOut) {
      throw new PixivApiError(`Pixiv 接口响应超时（${Math.round(REQUEST_TIMEOUT / 1000)} 秒）`, {
        status: 0,
        code: 'timeout',
      })
    }
    // 跨域被拦、断网、DNS 失败在这里长得一模一样，只能给一句笼统的提示
    throw new PixivApiError('无法连接 Pixiv 接口（可能是跨域限制或网络问题）', {
      status: 0,
      code: 'network_error',
      detail: error instanceof Error ? error.message : '',
    })
  } finally {
    globalThis.clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/* ===== 图片 ===== */

/**
 * 尺寸段重写：/c/1200x1200_70/img-master/... 只换尺寸段，其余路径原样保留；
 * original 档直接去掉 /c/<尺寸>/ 前缀（原图路径没有尺寸段）。
 */
function rewriteSizeSegment(pathname: string, size: PixivImageSize): string {
  const match = /^\/c\/([^/]+)\//.exec(pathname)
  const tail = match ? pathname.slice(match[0].length) : pathname.replace(/^\/+/, '')
  if (size === 'original') return `/${tail}`
  return `/c/${SIZE_SEGMENTS[size]}/${tail}`
}

/**
 * i.pximg.net 原图地址 → 图片反代地址，并按档位换尺寸段。
 * - 非 i.pximg.net（已是反代地址 / 其它图床）原样返回，重复调用是安全的；
 * - `_webp` 变体直接去掉标记（保留原尺寸段，实测 `_webp` 段去掉后仍是合法 jpeg 段；
 *   若改写成 `_70` 会拼出 `600x1200_90_70` 这类 Pixiv 不认的段，反代 403）；
 * - 反代基址来自运行时配置，pixivImage 同步读取，调用前先 await loadPixivConfig()。
 */
export function pixivImage(url: string, size: PixivImageSize = 'thumb'): string {
  if (!url) return ''
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    // 相对路径 / 非法地址：不是图片源站，原样放过
    return url
  }
  if (parsed.hostname.toLowerCase() !== PIXIV_IMAGE_HOST) return url

  // _webp 变体去掉标记：保留原尺寸段（如 600x1200_90_webp → 600x1200_90），
  // 不能替换成 _70，否则会拼出 600x1200_90_70 这种 Pixiv 拒绝的段。
  const normalized = parsed.pathname.replace(/_webp(?=\/|$)/g, '')
  const pathname = rewriteSizeSegment(normalized, size)
  return `${runtimeImageBase}/${PIXIV_IMAGE_HOST}${pathname}${parsed.search}${parsed.hash}`
}

/** 头像 / 主页背景等「没有尺寸段」的 pximg 资源：只换域名，路径原样保留 */
export function pixivAsset(url: string): string {
  if (!url) return ''
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  const host = parsed.hostname.toLowerCase()
  if (host !== PIXIV_IMAGE_HOST && host !== 's.pximg.net') return url
  return `${runtimeImageBase}/${host}${parsed.pathname}${parsed.search}${parsed.hash}`
}

/* ===== 便捷封装（归一化后的数据） ===== */

/** 拉取作品列表（榜单 / 搜索 / 推荐 / 相关作品）并归一化 */
export async function loadIllustFeed(
  path: string,
  params?: Record<string, string | number | undefined>,
  options?: PixivJsonOptions,
): Promise<PixivIllustPage> {
  const raw = await pixivJson<unknown>(path, params, options)
  return normalizeIllustPage(raw)
}

/** 拉取作品详情（/v1/illust/detail）并归一化 */
export async function loadIllustDetail(
  illustId: string,
  options?: PixivJsonOptions,
): Promise<PixivIllust | null> {
  const id = illustId.trim()
  if (!id) return null
  const raw = await pixivJson<unknown>('/v1/illust/detail', { illust_id: id }, options)
  return normalizeIllustDetail(raw)
}

/** 作品评论（只读，/v3/illust/comments）：offset 翻页，不做本地缓存，保证看到最新评论 */
export async function loadIllustComments(
  illustId: string,
  options: PixivJsonOptions & { offset?: number } = {},
): Promise<PixivCommentPage> {
  const id = illustId.trim()
  if (!id) return { comments: [], nextUrl: null }
  const raw = await pixivJson<unknown>(
    '/v3/illust/comments',
    { illust_id: id, offset: options.offset ?? undefined },
    options,
  )
  return normalizeCommentPage(raw)
}

/** 用户资料（/v1/user/detail），模块级缓存 10 分钟，避免反复点头像打接口 */
const userProfileCache = new Map<string, { data: PixivUserProfile; savedAt: number }>()
const USER_PROFILE_TTL = 10 * 60 * 1000

export async function loadUserProfile(
  userId: string,
  options: PixivJsonOptions = {},
): Promise<PixivUserProfile | null> {
  const id = userId.trim()
  if (!id) return null
  const cached = userProfileCache.get(id)
  if (!options.refresh && cached && Date.now() - cached.savedAt < USER_PROFILE_TTL) return cached.data
  const raw = await pixivJson<unknown>('/v1/user/detail', { user_id: id }, options)
  const profile = normalizeUserProfile(raw)
  if (profile) userProfileCache.set(id, { data: profile, savedAt: Date.now() })
  return profile
}

/** 用户作品（/v1/user/illusts）：type=illust|manga，offset 翻页；首屏不做缓存 */
export async function loadUserIllusts(
  userId: string,
  type: 'illust' | 'manga',
  options: PixivJsonOptions & { offset?: number } = {},
): Promise<PixivIllustPage> {
  const id = userId.trim()
  if (!id) return { illusts: [], nextUrl: null }
  const raw = await pixivJson<unknown>(
    '/v1/user/illusts',
    { user_id: id, type, offset: options.offset ?? undefined },
    options,
  )
  return normalizeIllustPage(raw)
}

/** 清空本页签的所有本地缓存（管理端改配置 / 强制刷新时用） */
export function clearPixivCache(): void {
  userProfileCache.clear()
  if (typeof window === 'undefined') return
  try {
    const keys: string[] = []
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (key && key.startsWith(PIXIV_CACHE_PREFIX)) keys.push(key)
    }
    for (const key of keys) window.localStorage.removeItem(key)
  } catch {
    // 隐私模式 / 配额异常：忽略
  }
}
