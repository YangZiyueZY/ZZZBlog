/**
 * Pixiv 页签类型契约（pixiv-app-api v1 / v2 的归一化结果）
 *
 * 原始接口由 papi 反代（浏览器不带 Authorization），常用路径：
 *   GET /v1/illust/ranking?mode=day         → { illusts: [...] }
 *   GET /v1/search/illust?word=xxx          → { illusts: [...], next_url }
 *   GET /v1/illust/detail?illust_id=xxx     → { illust: {...} }
 *   GET /v2/illust/related?illust_id=xxx    → { illusts: [...], next_url }
 *
 * 本文件只放类型与归一化；请求、缓存、图片重写见 `app/lib/pixiv.ts`。
 * 契约见 ZZZBlogDocs/pixiv-integration-spec.md 第 5 节：只做插画 / 漫画，不做小说（novel）。
 */

/** 作品类型：插画 / 漫画 / 动图（ugoira 只做展示，不播放） */
export type PixivIllustType = 'illust' | 'manga' | 'ugoira'

/** 图片尺寸档位：方图 / 中图 / 大图 / 原图 */
export type PixivImageSize = 'thumb' | 'medium' | 'large' | 'original'

/**
 * 四档图片地址（s/m/l/o 对齐契约里的 urls{s,m,l,o}）。
 * 这些仍是 i.pximg.net 的原始地址，渲染时必须过 pixivImage() 走反代。
 */
export interface PixivImageUrls {
  /** square_medium：360×360 方图，卡片封面 */
  s: string
  /** medium：540×540，列表 / 相关作品 */
  m: string
  /** large：1200×1200，详情主图 */
  l: string
  /** original：原图，多页作品的每一页也是这一档 */
  o: string
}

/** 作者 */
export interface PixivUser {
  id: string
  name: string
  /** @ 账号（可能为空字符串） */
  account: string
  /** 头像（px_170x170，同样需要 pixivImage() 反代） */
  avatar: string
}

/** 标签：translatedName 是 pixiv 给的中文/英文译名，取不到时为空串 */
export interface PixivTag {
  name: string
  translatedName: string
}

/** 系列（同一系列的第 N 话），没有系列时为 null */
export interface PixivSeries {
  id: string
  title: string
}

/** 归一化后的作品：字段对齐契约第 5 节 */
export interface PixivIllust {
  id: string
  title: string
  type: PixivIllustType
  /** 0 = 全年龄，1 = R18，2 = R18-G（服务端 allowR18=false 时已过滤） */
  xRestrict: number
  /** 页数，> 1 时详情要出多页 */
  pageCount: number
  width: number
  height: number
  urls: PixivImageUrls
  /** 多页作品的每一页；单页作品为空数组（用 urls.o 即可） */
  pages: PixivImageUrls[]
  tags: PixivTag[]
  user: PixivUser
  /** ISO 8601 字符串，格式化交给展示层 */
  createDate: string
  totalView: number
  totalBookmarks: number
  /** 评论总数（detail 的 total_comments，用于「查看评论 (N)」按钮） */
  totalComments: number
  /** 作品说明，原文是 HTML 片段（可能为空串） */
  caption: string
  series: PixivSeries | null
}

/** 一页作品列表（榜单 / 搜索 / 推荐 / 相关作品通用） */
export interface PixivIllustPage {
  illusts: PixivIllust[]
  /** 下一页地址（pixiv 的 next_url 原样透传），没有更多时为 null */
  nextUrl: string | null
}

/* ===== 归一化工具 ===== */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' && value.trim() ? value : fallback

const asNumber = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

/** id 字段在接口里既有字符串也有数字，统一成字符串 */
const asId = (value: unknown): string => {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

const asIllustType = (value: unknown): PixivIllustType => {
  if (value === 'manga' || value === 'ugoira') return value
  return 'illust'
}

/** image_urls → { s, m, l, o }；o 由调用方按 meta_single_page / meta_pages 补 */
function imageUrlsOf(raw: unknown): PixivImageUrls {
  const record = isRecord(raw) ? raw : {}
  return {
    s: asString(record.square_medium),
    m: asString(record.medium),
    l: asString(record.large),
    o: asString(record.original),
  }
}

function normalizeUser(raw: unknown): PixivUser {
  const record = isRecord(raw) ? raw : {}
  const profile = isRecord(record.profile_image_urls) ? record.profile_image_urls : {}
  return {
    id: asId(record.id),
    name: asString(record.name),
    account: asString(record.account),
    // detail / 评论接口给 medium，插画接口给 px_170x170，两个都认
    avatar: asString(profile.px_170x170) || asString(profile.medium),
  }
}

function normalizeTags(raw: unknown): PixivTag[] {
  if (!Array.isArray(raw)) return []
  const tags: PixivTag[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const name = asString(entry.name)
    if (!name) continue
    tags.push({ name, translatedName: asString(entry.translated_name) })
  }
  return tags
}

function normalizeSeries(raw: unknown): PixivSeries | null {
  if (!isRecord(raw)) return null
  const id = asId(raw.id)
  const title = asString(raw.title)
  // 没有 id 也没有标题的 series 在 UI 上只是一行空白，直接丢弃
  return id || title ? { id, title } : null
}

/** meta_pages → 每页的四档地址；单页作品返回空数组 */
function normalizePages(raw: unknown): PixivImageUrls[] {
  if (!Array.isArray(raw)) return []
  const pages: PixivImageUrls[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const urls = imageUrlsOf(entry.image_urls)
    if (!urls.o && !urls.l) continue
    pages.push(urls)
  }
  return pages
}

/**
 * 接口返回的 illust → 归一化作品。
 * 缺 id 的条目点不进去也做不了列表 key，直接返回 null 由调用方过滤。
 */
export function normalizeIllust(raw: unknown): PixivIllust | null {
  if (!isRecord(raw)) return null
  const id = asId(raw.id)
  if (!id) return null

  const pages = normalizePages(raw.meta_pages)
  const urls = imageUrlsOf(raw.image_urls)
  const singlePage = isRecord(raw.meta_single_page) ? raw.meta_single_page : {}
  // 原图：单页作品在 meta_single_page，多页作品取第一页的 original
  urls.o = asString(singlePage.original_image_url) || pages[0]?.o || urls.l

  return {
    id,
    title: asString(raw.title, '无题'),
    type: asIllustType(raw.type),
    xRestrict: asNumber(raw.x_restrict),
    // 接口偶尔给 0 但 meta_pages 有多页，取两者较大值，避免多页作品只显示一张
    pageCount: Math.max(asNumber(raw.page_count), pages.length, 1),
    width: asNumber(raw.width),
    height: asNumber(raw.height),
    urls,
    pages,
    tags: normalizeTags(raw.tags),
    user: normalizeUser(raw.user),
    createDate: asString(raw.create_date),
    totalView: asNumber(raw.total_view),
    totalBookmarks: asNumber(raw.total_bookmarks),
    totalComments: asNumber(raw.total_comments),
    caption: asString(raw.caption),
    series: normalizeSeries(raw.series),
  }
}

/** 列表 → 归一化作品数组（丢掉结构不符的条目，保持接口顺序） */
export function normalizeIllustList(raw: unknown): PixivIllust[] {
  // 榜单接口既可能给 illusts，也可能给 rankingItems，两种都认
  const list = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.illusts)
      ? raw.illusts
      : isRecord(raw) && Array.isArray(raw.rankingItems)
        ? raw.rankingItems
        : []
  const illusts: PixivIllust[] = []
  for (const entry of list) {
    const illust = normalizeIllust(entry)
    if (illust) illusts.push(illust)
  }
  return illusts
}

/** { illusts, next_url } → 归一化列表页（榜单的 rankingItems 由 normalizeIllustList 兜） */
export function normalizeIllustPage(raw: unknown): PixivIllustPage {
  const record = isRecord(raw) ? raw : {}
  return {
    // 直接传原始值：normalizeIllustList 同时认数组 / { illusts } / { rankingItems }
    illusts: normalizeIllustList(raw),
    nextUrl: asString(record.next_url) || null,
  }
}

/** { illust } → 归一化详情（/v1/illust/detail） */
export function normalizeIllustDetail(raw: unknown): PixivIllust | null {
  if (!isRecord(raw)) return null
  return normalizeIllust(raw.illust)
}

/* ===== 评论（只读） ===== */

/** 评论里的用户头像走 s.pximg.net / i.pximg.net，渲染前必须过 pixivAsset() */
export interface PixivComment {
  id: string
  text: string
  /** ISO 8601 字符串 */
  date: string
  user: PixivUser
  hasReplies: boolean
}

export interface PixivCommentPage {
  comments: PixivComment[]
  nextUrl: string | null
}

/** 评论作者头像：medium 是 App API 常用字段，px_170x170 是 detail 的字段，两者都认 */
export function normalizeComment(raw: unknown): PixivComment | null {
  if (!isRecord(raw)) return null
  const id = asId(raw.id)
  const text = asString(raw.comment)
  if (!id || !text) return null
  return {
    id,
    text,
    date: asString(raw.date),
    user: normalizeUser(raw.user),
    hasReplies: raw.has_replies === true,
  }
}

/** { comments, next_url } → 评论页（/v3/illust/comments） */
export function normalizeCommentPage(raw: unknown): PixivCommentPage {
  const record = isRecord(raw) ? raw : {}
  const list = Array.isArray(record.comments) ? record.comments : []
  const comments: PixivComment[] = []
  for (const entry of list) {
    const comment = normalizeComment(entry)
    if (comment) comments.push(comment)
  }
  return { comments, nextUrl: asString(record.next_url) || null }
}

/* ===== 用户主页 ===== */

export interface PixivUserStats {
  illusts: number
  manga: number
  novels: number
  /** 关注数（Pixiv 不公开粉丝数） */
  following: number
  /** 公开收藏数 */
  bookmarksPublic: number
}

/** 归一化后的用户资料（/v1/user/detail） */
export interface PixivUserProfile {
  id: string
  name: string
  account: string
  avatar: string
  /** 主页背景图，可能为空 */
  background: string
  /** 个人简介 */
  bio: string
  webpage: string
  twitter: string
  region: string
  birth: string
  job: string
  isPremium: boolean
  stats: PixivUserStats
}

/** { user, profile } → 用户资料 */
export function normalizeUserProfile(raw: unknown): PixivUserProfile | null {
  if (!isRecord(raw)) return null
  const user = isRecord(raw.user) ? raw.user : {}
  const id = asId(user.id)
  if (!id) return null
  const profile = isRecord(raw.profile) ? raw.profile : {}
  return {
    id,
    name: asString(user.name),
    account: asString(user.account),
    avatar: asString(isRecord(user.profile_image_urls) ? user.profile_image_urls.medium : ''),
    background: asString(profile.background_image_url),
    bio: asString(user.comment),
    webpage: asString(profile.webpage),
    twitter: asString(profile.twitter_url),
    region: asString(profile.region),
    birth: asString(profile.birth),
    job: asString(profile.job),
    isPremium: profile.is_premium === true,
    stats: {
      illusts: asNumber(profile.total_illusts),
      manga: asNumber(profile.total_manga),
      novels: asNumber(profile.total_novels),
      following: asNumber(profile.total_follow_users),
      bookmarksPublic: asNumber(profile.total_illust_bookmarks_public),
    },
  }
}
