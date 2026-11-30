import type {
  BannerInfo,
  BirthdayInfo,
  EventInfo,
  GameCard,
  GameNews,
  MediaItem,
  NewsData,
  PublisherGroup,
} from '../../src/types/gamenews'

export type * from '../../src/types/gamenews'

/**
 * 二游资讯数据层：读取 GitHub 仓库 GameNewsPull 的静态 API。
 *
 * - games.json 提供每款游戏的版本 / 卡池 / 活动 / 生日 / 官方号；
 * - news/latest.json 提供最新 50 条官方动态，按 game_key 挂到对应游戏卡片上；
 * - jsDelivr 多镜像错峰竞速（国内不同 CDN 节点可用性差异大）；
 * - sessionStorage 缓存 15 分钟，失败时回退旧缓存并标记 stale；
 * - 只在客户端执行，SSR 不触发网络。
 */
const REPO = 'YangZiyueZY/GameNewsPull@main/docs/api/v1'
const API_BASES = [
  `https://cdn.jsdelivr.net/gh/${REPO}`,
  `https://fastly.jsdelivr.net/gh/${REPO}`,
  `https://gcore.jsdelivr.net/gh/${REPO}`,
  `https://testingcf.jsdelivr.net/gh/${REPO}`,
]
const CACHE_KEY = 'zzzblog:gamenews:v3'
const HOST_CACHE_KEY = 'zzzblog:gamenews:host'
const CACHE_TTL = 15 * 60 * 1000
const FALLBACK_COLOR = '#f1d801'
const REQUEST_TIMEOUT = 10000
const MIRROR_STAGGER = 900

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

async function fetchJson(url: string, timeout = REQUEST_TIMEOUT): Promise<unknown> {
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), timeout)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    globalThis.clearTimeout(timer)
  }
}

/* ===== games.json ===== */

function parseBanners(raw: unknown): BannerInfo[] {
  if (!Array.isArray(raw)) return []
  const banners: BannerInfo[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const status = asString(entry.status)
    if (status && status !== '进行中') continue
    const characters = Array.isArray(entry.characters)
      ? entry.characters.filter((value): value is string => typeof value === 'string' && value.length > 0)
      : []
    banners.push({
      poolName: asString(entry.pool_name, '卡池'),
      typeLabel: asString(entry.pool_type_label),
      characters,
      daysRemaining: asNumber(entry.days_remaining),
      startAt: asString(entry.start_at),
      endAt: asString(entry.end_at),
    })
    if (banners.length >= 4) break
  }
  return banners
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

export function getCachedNews(): NewsData | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as NewsData
    return Array.isArray(parsed.vendors) && parsed.vendors.length ? parsed : null
  } catch {
    return null
  }
}

function writeCache(data: NewsData) {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(data))
  } catch {
    // 隐私模式 / 配额不足时忽略缓存
  }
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

function orderedHosts(): string[] {
  if (typeof window === 'undefined') return [...API_BASES]
  try {
    const hint = window.localStorage.getItem(HOST_CACHE_KEY)
    if (hint && API_BASES.includes(hint)) return [hint, ...API_BASES.filter((base) => base !== hint)]
  } catch {
    // localStorage 不可用时按默认顺序
  }
  return [...API_BASES]
}

function rememberHost(endpoint: string) {
  try {
    window.localStorage.setItem(HOST_CACHE_KEY, endpoint)
  } catch {
    // 忽略
  }
}

const hostLabel = (endpoint: string) => endpoint.replace('https://', '').split('/')[0]

async function loadFromHost(endpoint: string): Promise<NewsData> {
  const [gamesRaw, newsRaw, mediaRaw] = await Promise.all([
    fetchJson(`${endpoint}/games.json`),
    fetchJson(`${endpoint}/news/latest.json`),
    fetchJson(`${endpoint}/media.json`),
  ])
  // endpoint: .../docs/api/v1 → 资源根: .../docs
  return buildData(gamesRaw, newsRaw, mediaRaw, endpoint.replace(/\/api\/v1\/?$/, ''))
}

/** 拉取单款游戏的完整动态（games/<key>/news.json），供卡片内的列表滚动查看 */
export async function loadGameNews(gameKey: string): Promise<GameNews[]> {
  const errors: string[] = []
  for (const endpoint of orderedHosts()) {
    try {
      const raw = await fetchJson(`${endpoint}/games/${gameKey}/news.json`, 8000)
      const news = normalizeNews(raw)
        .filter((item) => item.game_key === gameKey)
        .sort((a, b) => timestamp(b.publishedAt) - timestamp(a.publishedAt))
      rememberHost(endpoint)
      return news
    } catch (error) {
      errors.push(`${hostLabel(endpoint)}：${(error as Error).message}`)
    }
  }
  throw new Error(errors.join('；') || '动态接口暂不可用')
}

export async function loadNews({ force = false } = {}): Promise<NewsData> {
  const cached = getCachedNews()
  if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL) return cached

  const errors: string[] = []
  const attempts = orderedHosts().map((endpoint, index) => new Promise<NewsData>((resolve, reject) => {
    // 错峰竞速：上一个镜像迟迟不响应时先启动下一个，谁先成功用谁
    globalThis.setTimeout(() => {
      loadFromHost(endpoint).then(
        (data) => {
          rememberHost(endpoint)
          resolve(data)
        },
        (error: unknown) => {
          errors.push(`${hostLabel(endpoint)}：${(error as Error).message}`)
          reject(error)
        },
      )
    }, index * MIRROR_STAGGER)
  }))

  try {
    const data = await Promise.any(attempts)
    writeCache(data)
    return data
  } catch {
    const stale = getCachedNews()
    if (stale) return { ...stale, stale: true }
    throw new Error(errors.join('；') || '资讯接口暂不可用')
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
