import type {
  BannerInfo,
  BirthdayInfo,
  CurioInfo,
  EventInfo,
  GameCard,
  GameNews,
  MediaItem,
  NewsData,
  PublisherGroup,
} from '../../src/types/gamenews'
import { apiBaseCandidates, useImageCdn } from './imageCdn'

export type * from '../../src/types/gamenews'

/**
 * 二游资讯数据层：读取 GitHub 仓库 GameNewsPull 的静态 API。
 *
 * - games.json 提供每款游戏的版本 / 卡池 / 活动 / 生日 / 官方号；
 * - news/latest.json 提供最新 50 条官方动态，按 game_key 挂到对应游戏卡片上；
 * - 数据源跟「图床」设置走：页面里选哪个 CDN（默认哔33），API 就从哪个 CDN 取，
 *   其余镜像只做兜底；首选之外的成功结果再比 generated_at，避免某个边缘节点的
 *   旧副本因为「先回」而胜出；
 * - 请求带 cache: 'no-store'：jsDelivr 系镜像对 @main 回 max-age=604800，不绕开
 *   的话浏览器会把同一份 JSON 压 7 天，「刷新」按钮形同虚设；
 * - 缓存有效期 18 小时，起点记在 cookie（zzzblog_news_exp）里，数据本身放
 *   localStorage；未过期时直接读本地、一个请求都不发，过期才拉 API；
 * - 拉取失败时回退旧缓存并标记 stale（缓存已过期也照用，总比空白页强）；
 * - 只在客户端执行，SSR 不触发网络。
 */
// v6：卡片新增 pact_banners / seasonal_curios（协定卡池、当季奇物），
// 旧缓存里没有这两个字段，换键强制重拉，避免命中旧结构导致整块内容缺失
const CACHE_KEY = 'zzzblog:gamenews:v6'
/** 资讯缓存有效期：18 小时 */
const CACHE_TTL = 18 * 60 * 60 * 1000
/** cookie 只存「过期时刻」，数据在 localStorage（单条 cookie 上限约 4KB，装不下） */
const CACHE_COOKIE = 'zzzblog_news_exp'
const FALLBACK_COLOR = '#f1d801'
const REQUEST_TIMEOUT = 10000
/**
 * 兜底镜像的错峰间隔。首选图床正常时一次冷启动只发 3 个请求；
 * 只有它 2.5s 还没回（挂了 / 被墙 / 卡住）才会去敲下一个镜像，
 * 避免「明明首选很快，还白拉两份 100KB 的 media.json」。
 */
const MIRROR_STAGGER = 2500
/** 首选图床之外的镜像再等这么久，挑 generated_at 最新的那个；首选成功则不等 */
const FRESH_GRACE = 1000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' && value ? value : fallback

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const timestamp = (iso: string): number => {
  const value = Date.parse(iso)
  return Number.isFinite(value) ? value : 0
}

async function fetchJson(url: string, timeout = REQUEST_TIMEOUT, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), timeout)
  // 竞速里有人先赢时，用它把还在飞的请求掐掉，别让兜底镜像白下一份数据
  const onAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      // 每次都要新副本：镜像的 max-age 动辄 7 天，靠浏览器缓存永远等不到更新
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    globalThis.clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/* ===== games.json ===== */

function parseBanners(raw: unknown, limit = 4): BannerInfo[] {
  if (!Array.isArray(raw)) return []
  const banners: BannerInfo[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const status = asString(entry.status)
    if (status && status !== '进行中') continue
    // 武器池不展示：API 契约里由 UI 自行过滤 pool_type === 'weapon'
    if (asString(entry.pool_type) === 'weapon') continue
    const characters = Array.isArray(entry.characters)
      ? entry.characters.filter((value): value is string => typeof value === 'string' && value.length > 0)
      : []
    banners.push({
      // 协定卡池（异环）只有 label（期次），pool_name 可能缺失
      poolName: asString(entry.pool_name) || asString(entry.label, '卡池'),
      typeLabel: asString(entry.pool_type_label),
      characters,
      daysRemaining: asNumber(entry.days_remaining),
      startAt: asString(entry.start_at),
      endAt: asString(entry.end_at),
    })
    if (banners.length >= limit) break
  }
  return banners
}

/**
 * 当季奇物（外观池）：星布谷地「星海唤舟 / 奇兑」抽兑的是外观而不是角色。
 * 结构对齐 up_banners，但没有 characters，靠 items + kind_label / channel_label 展示；
 * 没有登记奇物信源的游戏该字段恒为 []，卡片整块隐藏。
 */
function parseCurios(raw: unknown, limit = 6): CurioInfo[] {
  if (!Array.isArray(raw)) return []
  const curios: CurioInfo[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const status = asString(entry.status)
    if (status && status !== '进行中') continue
    const poolName = asString(entry.pool_name)
    if (!poolName) continue
    const items = Array.isArray(entry.items)
      ? entry.items.filter((value): value is string => typeof value === 'string' && value.length > 0)
      : []
    curios.push({
      id: asString(entry.id) || `curio:${poolName}`,
      poolName,
      kind: asString(entry.kind),
      kindLabel: asString(entry.kind_label),
      channelLabel: asString(entry.channel_label),
      items,
      daysRemaining: asNumber(entry.days_remaining),
      startAt: asString(entry.start_at),
      endAt: asString(entry.end_at),
    })
    if (curios.length >= limit) break
  }
  return curios
}

function parseEvents(raw: unknown): EventInfo[] {
  if (!Array.isArray(raw)) return []
  const events: EventInfo[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    events.push({
      title: asString(entry.title),
      status: asString(entry.status),
      daysRemaining: asNumber(entry.days_remaining),
      note: asString(entry.note),
      url: asString(entry.url),
    })
  }
  // 进行中的排前面，其余按剩余天数升序；最多 4 条
  events.sort((a, b) => {
    const live = Number(b.status === '进行中') - Number(a.status === '进行中')
    if (live !== 0) return live
    return (a.daysRemaining ?? Number.MAX_SAFE_INTEGER) - (b.daysRemaining ?? Number.MAX_SAFE_INTEGER)
  })
  return events.filter((event) => event.title).slice(0, 4)
}

type BirthdayRecord = BirthdayInfo & { daysUntil: number | null; daysSince: number | null }

function parseBirthdays(raw: unknown): BirthdayInfo[] {
  if (!Array.isArray(raw)) return []

  const birthdays: BirthdayRecord[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const character = asString(entry.character)
    const monthDay = asString(entry.month_day)
    if (!character || !monthDay) continue

    const until = asNumber(entry.days_until)
    const since = asNumber(entry.days_since)
    let note = ''
    if (until !== null && until <= 30) note = until === 0 ? '今天' : `还有 ${until} 天`
    else if (since !== null && since <= 30) note = since === 0 ? '今天' : `${since} 天前`

    birthdays.push({
      character,
      monthDay,
      note,
      url: asString(entry.url),
      daysUntil: until,
      daysSince: since,
    })
  }

  // 按「离今天最近」排序：刚过完的生日应该排在一年后的前面
  const closeness = (item: BirthdayRecord) =>
    Math.min(item.daysUntil ?? Number.MAX_SAFE_INTEGER, item.daysSince ?? Number.MAX_SAFE_INTEGER)
  birthdays.sort((a, b) => closeness(a) - closeness(b))

  return birthdays.slice(0, 6).map(({ character, monthDay, note, url }) => ({ character, monthDay, note, url }))
}

type GameBase = Omit<GameCard, 'news' | 'newsCount' | 'media' | 'mediaCount'>

/** 用「刚刚成功返回 JSON 的那个镜像」拼图标地址，避免图标命中不可用的 CDN */
function mirrorIcon(assetBase: string, localPath: string): string {
  if (!assetBase || !localPath) return ''
  const clean = localPath.replace(/^\.?\//, '')
  return `${assetBase.replace(/\/$/, '')}/${clean}`
}

function normalizeGames(raw: unknown, assetBase: string): Map<string, GameBase> {
  const items = isRecord(raw) && Array.isArray(raw.items) ? raw.items : null
  if (!items) throw new Error('games.json 结构异常')

  const games = new Map<string, GameBase>()
  for (const entry of items) {
    if (!isRecord(entry)) continue
    const key = asString(entry.key)
    const name = asString(entry.game_name)
    if (!key || !name) continue

    const stage = asString(entry.stage, 'live')
    const publisherKey = asString(entry.publisher_key, `game:${key}`)
    const official = isRecord(entry.official_account) ? asString(entry.official_account.url) : ''

    games.set(key, {
      key,
      name,
      // GitHub Pages 副本最稳（jsDelivr 的图片会 301 到 raw.githubusercontent，后者在部分网络不可达）
      icons: [
        asString(entry.icon_url_fallback),
        asString(entry.icon_url),
        mirrorIcon(assetBase, asString(entry.icon_url_local)),
      ].filter((url, index, list) => Boolean(url) && list.indexOf(url) === index),
      stage,
      stageLabel: stage === 'prelaunch' ? '预约中' : stage === 'live' ? '运营中' : stage,
      publisherKey,
      publisherName: asString(entry.publisher_name, name),
      publisherColor: asString(entry.publisher_color, FALLBACK_COLOR),
      currentVersion: asString(entry.current_version, '—'),
      currentVersionDays: asNumber(entry.current_version_days) ?? 0,
      nextVersion: asString(entry.next_version, '—'),
      daysToNextVersion: asNumber(entry.days_to_next_version),
      nextNodeLabel: asString(entry.next_node_label),
      nextNodeAt: asString(entry.next_node_at),
      previewTitle: asString(entry.preview_title),
      previewAt: asString(entry.preview_start_at),
      previewReplayUrl: asString(entry.preview_replay_url),
      banners: parseBanners(entry.up_banners),
      pactBanners: parseBanners(entry.pact_banners),
      curios: parseCurios(entry.seasonal_curios),
      currentUpCharacters: Array.isArray(entry.current_up_characters)
        ? entry.current_up_characters.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : [],
      events: parseEvents(entry.events),
      birthdays: parseBirthdays(entry.birthdays),
      officialUrl: official,
    })
  }

  if (!games.size) throw new Error('games.json 没有可用数据')
  return games
}

/* ===== latest.json ===== */

function normalizeNews(raw: unknown): GameNews[] {
  const items = isRecord(raw) && Array.isArray(raw.items) ? raw.items : null
  if (!items) throw new Error('latest.json 结构异常')

  const news: GameNews[] = []
  for (const entry of items) {
    if (!isRecord(entry)) continue
    const id = asString(entry.id)
    const title = asString(entry.title)
    const url = asString(entry.url)
    const publishedAt = asString(entry.published_at)
    const gameKey = asString(entry.game_key)
    if (!id || !title || !url || !publishedAt || !gameKey) continue
    news.push({ id, game_key: gameKey, title, url, publishedAt, type: asString(entry.type, 'dynamic') })
  }
  return news
}

type MediaRecord = MediaItem & { gameKey: string }

function normalizeMedia(raw: unknown): MediaRecord[] {
  const items = isRecord(raw) && Array.isArray(raw.items) ? raw.items : null
  if (!items) return []

  const media: MediaRecord[] = []
  for (const entry of items) {
    if (!isRecord(entry)) continue
    const id = asString(entry.id)
    const title = asString(entry.title)
    const url = asString(entry.url)
    const gameKey = asString(entry.game_key)
    if (!id || !title || !url || !gameKey) continue

    const rawPosters = [asString(entry.poster_url), asString(entry.poster_url_fallback), asString(entry.poster_url_local)]
      .filter((value, index, list) => Boolean(value) && list.indexOf(value) === index)
    // B 站图床 / GitHub Pages 优先，jsDelivr 在某些网络会 301 到 raw.githubusercontent 而失败
    const preferred = (url: string) => /hdslb\.com|github\.io|githubusercontent/.test(url)
    const posters = [
      ...rawPosters.filter(preferred),
      ...rawPosters.filter((url) => !preferred(url)),
    ]

    media.push({
      id: `${gameKey}:${id}`,
      gameKey,
      title,
      url,
      posters,
      duration: asString(entry.duration),
      categoryLabel: asString(entry.category_label, '影像'),
      publishedAt: asString(entry.published_at),
      playerUrl: asString(entry.player_url),
    })
  }
  return media
}

function buildData(gamesRaw: unknown, newsRaw: unknown, mediaRaw: unknown, assetBase: string): NewsData {
  const games = normalizeGames(gamesRaw, assetBase)
  const news = normalizeNews(newsRaw)
  const media = normalizeMedia(mediaRaw)

  const newsByGame = new Map<string, GameNews[]>()
  for (const item of news) {
    const list = newsByGame.get(item.game_key) ?? []
    list.push(item)
    newsByGame.set(item.game_key, list)
  }

  const mediaByGame = new Map<string, MediaRecord[]>()
  for (const item of media) {
    const list = mediaByGame.get(item.gameKey) ?? []
    list.push(item)
    mediaByGame.set(item.gameKey, list)
  }

  const vendors = new Map<string, PublisherGroup>()
  const order: string[] = []

  for (const game of games.values()) {
    const gameNews = (newsByGame.get(game.key) ?? []).sort(
      (a, b) => timestamp(b.publishedAt) - timestamp(a.publishedAt),
    )
    const allMedia = (mediaByGame.get(game.key) ?? []).sort(
      (a, b) => timestamp(b.publishedAt) - timestamp(a.publishedAt),
    )
    const gameMedia: MediaItem[] = allMedia
      .slice(0, 4)
      .map(({ gameKey: _gameKey, ...rest }) => rest)
    const card: GameCard = {
      ...game,
      news: gameNews.slice(0, 60),
      media: gameMedia,
      mediaCount: allMedia.length,
    }

    let vendor = vendors.get(game.publisherKey)
    if (!vendor) {
      vendor = { key: game.publisherKey, name: game.publisherName, color: game.publisherColor, games: [] }
      vendors.set(game.publisherKey, vendor)
      order.push(game.publisherKey)
    }
    vendor.games.push(card)
  }

  return {
    generatedAt: isRecord(newsRaw) ? asString(newsRaw.generated_at) : '',
    vendors: order.map((key) => vendors.get(key)!),
    newsCount: news.length,
    mediaCount: media.length,
    gameCount: games.size,
    fetchedAt: Date.now(),
    stale: false,
  }
}

/* ===== 缓存 / 请求 ===== */

/**
 * 缓存分工：cookie 记「什么时候过期」，localStorage 存数据。
 *
 * 为什么不整份塞 cookie：单条 cookie 上限约 4KB，而一份 NewsData 有几百 KB 到
 * 1MB（12 款游戏 × 各 60 条动态 + 影像），根本放不进去。所以 cookie 只保留一个
 * 时间戳，浏览器还会按 max-age 自动清理它，够用且不会把请求头撑大。
 */
export interface NewsCacheState {
  savedAt: number
  /** 已经补拉过完整动态（games/<key>/news.json）的游戏；命中缓存时据此跳过补拉 */
  hydrated: string[]
  data: NewsData
}

function readCookie(name: string): string {
  if (typeof document === 'undefined') return ''
  for (const part of document.cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return ''
}

function writeCookie(name: string, value: string, maxAgeSeconds: number) {
  if (typeof document === 'undefined') return
  try {
    // path=/ 保证部署在子路径（如 /ZZZBlog）时也读得到；Lax 防止跨站带上
    document.cookie = `${name}=${value}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`
  } catch {
    // 禁用 cookie 时退化成「每次都校验本地数据」，不影响可用性
  }
}

/** cookie 里的过期时刻（epoch ms）；没有或解析失败返回 0 */
function cacheExpiresAt(): number {
  const raw = Number(readCookie(CACHE_COOKIE))
  return Number.isFinite(raw) && raw > 0 ? raw : 0
}

/** 缓存是否仍在 18 小时有效期内 */
export function isNewsCacheFresh(now = Date.now()): boolean {
  return cacheExpiresAt() > now
}

/**
 * 读缓存。默认只认未过期的；
 * ignoreExpiry 用于请求全部失败时的兜底（过期数据也比空白页强）。
 */
export function readNewsCache({ ignoreExpiry = false } = {}): NewsCacheState | null {
  if (typeof window === 'undefined') return null
  if (!ignoreExpiry && !isNewsCacheFresh()) return null
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as NewsCacheState
    const data = parsed?.data
    if (!Array.isArray(data?.vendors) || !data.vendors.length) return null
    // 字段级校验：旧缓存里的卡片可能缺少后续新增的卡池字段（如 pactBanners / curios），
    // 命中后会直接把卡片渲染成空白甚至抛错，这里宁可当作没缓存、重新拉一份
    const complete = data.vendors.every(
      (vendor) =>
        Array.isArray(vendor.games) &&
        vendor.games.every(
          (game) =>
            Array.isArray(game.banners) && Array.isArray(game.pactBanners) && Array.isArray(game.curios),
        ),
    )
    if (!complete) return null
    return {
      savedAt: Number(parsed.savedAt) || 0,
      hydrated: Array.isArray(parsed.hydrated)
        ? parsed.hydrated.filter((key): key is string => typeof key === 'string')
        : [],
      data,
    }
  } catch {
    return null
  }
}

/** 写数据（不动有效期）：命中缓存后补拉的完整动态也要落盘，下次打开才不用再拉 */
export function saveNewsCache(data: NewsData, hydrated: string[]) {
  if (typeof window === 'undefined') return
  const state: NewsCacheState = { savedAt: Date.now(), hydrated, data }
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(state))
  } catch {
    // 隐私模式 / 配额不足时忽略缓存
  }
}

/** 拿到新数据后把有效期起点拨到「现在」，重新计 18 小时 */
function renewNewsCacheTtl() {
  writeCookie(CACHE_COOKIE, String(Date.now() + CACHE_TTL), Math.floor(CACHE_TTL / 1000))
}

/** 默认展示的厂商：最新一条官方动态所属的厂商 */
export function defaultVendorKey(data: NewsData): string {
  let bestKey = ''
  let bestAt = -1
  for (const vendor of data.vendors) {
    for (const game of vendor.games) {
      const at = game.news.length ? timestamp(game.news[0].publishedAt) : 0
      if (at > bestAt) {
        bestAt = at
        bestKey = vendor.key
      }
    }
  }
  return bestKey || data.vendors[0]?.key || ''
}

/** 候选基址：页面里设置的图床排第一（默认哔33），其余镜像按选项顺序兜底 */
const candidateBases = (): string[] => apiBaseCandidates(useImageCdn().cdn.value)

const hostLabel = (endpoint: string) => endpoint.replace('https://', '').split('/')[0]

async function loadFromHost(endpoint: string, signal?: AbortSignal): Promise<NewsData> {
  const [gamesRaw, newsRaw, mediaRaw] = await Promise.all([
    fetchJson(`${endpoint}/games.json`, REQUEST_TIMEOUT, signal),
    fetchJson(`${endpoint}/news/latest.json`, REQUEST_TIMEOUT, signal),
    fetchJson(`${endpoint}/media.json`, REQUEST_TIMEOUT, signal),
  ])
  // endpoint: .../docs/api/v1 → 资源根: .../docs
  return buildData(gamesRaw, newsRaw, mediaRaw, endpoint.replace(/\/api\/v1\/?$/, ''))
}

/** 拉取单款游戏的完整动态（games/<key>/news.json），供卡片内的列表滚动查看 */
export async function loadGameNews(gameKey: string): Promise<GameNews[]> {
  const errors: string[] = []
  for (const endpoint of candidateBases()) {
    try {
      const raw = await fetchJson(`${endpoint}/games/${gameKey}/news.json`, 8000)
      const news = normalizeNews(raw)
        .filter((item) => item.game_key === gameKey)
        .sort((a, b) => timestamp(b.publishedAt) - timestamp(a.publishedAt))
      return news
    } catch (error) {
      errors.push(`${hostLabel(endpoint)}：${(error as Error).message}`)
    }
  }
  throw new Error(errors.join('；') || '动态接口暂不可用')
}

/**
 * 多镜像竞速（错峰启动，避免首选图床慢时干等）：
 * - 首选镜像 = 页面里设置的图床，成功即采用，用户的选择优先；
 * - 首选之外的结果再等 FRESH_GRACE，取 generated_at 最新的那个 —— 否则
 *   jsDelivr 某个边缘节点还在回 12 小时前的旧副本，却因为「先回」而胜出。
 */
function raceFreshest(bases: string[]): Promise<NewsData> {
  return new Promise<NewsData>((resolve, reject) => {
    const errors: string[] = []
    const controller = new AbortController()
    let settled = false
    let pending = bases.length
    let best: NewsData | null = null
    let graceTimer: ReturnType<typeof setTimeout> | null = null

    const finish = (data: NewsData) => {
      if (settled) return
      settled = true
      if (graceTimer) clearTimeout(graceTimer)
      // 已经拿到结果，剩下的镜像请求没必要继续下载
      controller.abort()
      resolve(data)
    }

    bases.forEach((endpoint, index) => {
      globalThis.setTimeout(() => {
        if (settled) return
        loadFromHost(endpoint, controller.signal).then(
          (data) => {
            pending -= 1
            if (settled) return
            if (index === 0) {
              finish(data)
              return
            }
            if (!best) {
              best = data
              graceTimer = globalThis.setTimeout(() => {
                const winner = best
                if (winner) finish(winner)
              }, FRESH_GRACE)
              return
            }
            if (timestamp(data.generatedAt) > timestamp(best.generatedAt)) best = data
          },
          (error: unknown) => {
            pending -= 1
            errors.push(`${hostLabel(endpoint)}：${(error as Error).message}`)
            if (settled || pending > 0) return
            const winner = best
            if (winner) finish(winner)
            else reject(new Error(errors.join('；') || '资讯接口暂不可用'))
          },
        )
      }, index * MIRROR_STAGGER)
    })
  })
}

export interface NewsLoadResult {
  data: NewsData
  /** 缓存里已补全过完整动态的游戏 */
  hydrated: string[]
  /** true = 直接读的本地缓存，一个 API 请求都没发 */
  fromCache: boolean
}

/**
 * 取资讯。
 * - 默认先看缓存：cookie 里的 18 小时没过期、本地也有数据 → 直接返回，不发请求；
 * - force（页面上的「刷新」、切换 CDN）→ 跳过有效期，强制重拉；
 * - 拉取成功才刷新 cookie 有效期并覆盖本地数据；失败则回退旧缓存并标记 stale。
 */
export async function loadNews({ force = false } = {}): Promise<NewsLoadResult> {
  if (!force) {
    const cached = readNewsCache()
    if (cached) return { data: cached.data, hydrated: cached.hydrated, fromCache: true }
  }

  try {
    const data = await raceFreshest(candidateBases())
    renewNewsCacheTtl()
    saveNewsCache(data, [])
    return { data, hydrated: [], fromCache: false }
  } catch (error) {
    const stale = readNewsCache({ ignoreExpiry: true })
    if (stale) {
      return { data: { ...stale.data, stale: true }, hydrated: stale.hydrated, fromCache: true }
    }
    throw error instanceof Error ? error : new Error('资讯接口暂不可用')
  }
}

/* ===== 展示格式化 ===== */

const pad = (value: number) => String(value).padStart(2, '0')

export function formatRelative(iso: string, now = Date.now()): string {
  const value = timestamp(iso)
  if (!value) return ''
  const diff = Math.max(0, now - value)
  const minutes = Math.floor(diff / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days === 1) return '昨天'
  if (days < 7) return `${days} 天前`

  const date = new Date(value)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return `${sameYear ? '' : `${date.getFullYear()}-`}${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatUpdated(iso: string, now = Date.now()): string {
  const value = timestamp(iso)
  if (!value) return ''
  const date = new Date(value)
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const today = new Date(now)
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  return sameDay ? `今天 ${time}` : `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${time}`
}

/** 列表时间：MM-DD HH:mm（跨年带年份） */
export function formatDateTime(iso: string, now = Date.now()): string {
  const value = timestamp(iso)
  if (!value) return ''
  const date = new Date(value)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return `${sameYear ? '' : `${date.getFullYear()}-`}${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const TYPE_LABELS: Record<string, string> = {
  dynamic: '动态',
  video: '视频',
  forward: '转发',
}

export const typeLabel = (type: string): string => TYPE_LABELS[type] ?? '资讯'

/** 节点日期：同年 MM-DD，跨年 YYYY-MM-DD */
export function formatDateShort(iso: string, now = Date.now()): string {
  const value = timestamp(iso)
  if (!value) return ''
  const date = new Date(value)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return `${sameYear ? '' : `${date.getFullYear()}-`}${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
