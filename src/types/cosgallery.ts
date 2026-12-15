/**
 * CosGallery API v1 类型契约
 *
 * 对应 https://github.com/YangZiyueZY/CosGallery 的 `docs/API-CONTRACT.md`
 * 线上基址：https://cos.ailian.kdns.fr（无鉴权、只读、GET）
 *
 * 本文件只放类型；请求/格式化/缓存等实现见 `app/lib/cosgallery.ts`。
 */

/** 数据源（三家社区） */
export type CosProviderId = 'miyoushe' | 'skland' | 'kuro' | 'hoyolab' | 'x'

/** 单个来源（热门/最新/日榜/周榜/月榜/精品/搜索） */
export interface CosSourceMeta {
  id: string
  label: string
}

/** 单款游戏：可用来源由 /api/meta 决定，前端不得硬编码 */
export interface CosGameMeta {
  id: string
  name: string
  aliases: string[]
  sources: CosSourceMeta[]
}

/** 一家社区及其游戏 */
export interface CosProviderMeta {
  id: string
  name: string
  games: CosGameMeta[]
}

export interface CosMetaLimits {
  max_count: number
  default_count: number | null
}

/** GET /api/meta */
export interface CosMeta {
  app: string
  version: string
  api_version: string
  providers: CosProviderMeta[]
  limits?: CosMetaLimits
}

/** 帖子图片（画廊只用 cover；images 留给后续灯箱） */
export interface CosImage {
  url: string
  width: number | null
  height: number | null
}

/**
 * 视频帖元信息。
 * 列表（feed）只有 id / cover / 宽高，没有播放直链；
 * 直链在 /api/posts/{post_id} 详情里（mp4 优先，只有 HLS 时给 m3u8）。
 */
export interface CosVideo {
  id: string
  cover: string
  width: number | null
  height: number | null
  /** 整数秒，仅详情有 */
  duration?: number
  /** 播放直链，仅详情有；空串 = 上游暂时没解析出来 */
  url?: string
}

/** 一个帖子 = 一张卡片 */
export interface CosPost {
  post_id: string
  provider: string
  post_url: string
  title: string
  author: string
  /** 秒级 Unix 时间戳 */
  created_at: number
  /** 可能为空字符串（库街区部分帖子没有封面），展示层需降级 */
  cover: string
  images: CosImage[]
  image_count: number
  /** 0 = 图文帖，2 = 视频帖（老接口可能没有） */
  post_type?: number
  /** 视频帖元信息；非视频帖为 null */
  video?: CosVideo | null
  /** 帖子标签 / 话题 / hashtag（米游社 topics、库街区 topicList、HoYoLAB topics、X hashtags）；无则空数组 */
  tags?: string[]
  /** 正文纯文本（服务端二步筛选的匹配字段之一）；可能为空串 */
  text?: string
}

/** GET /api/feed */
export interface CosFeed {
  provider: string
  game: string
  source: string
  cursor: string | null
  next_cursor: string | null
  has_more: boolean
  /** ISO 8601（带 +08:00） */
  fetched_at: string
  /** HIT / MISS / STALE / BYPASS */
  cache: string
  /** 搜索源（source=search）的 API 级关键词 */
  keyword?: string
  /** 服务端回显的二步筛选关键词（AND） */
  keywords?: string[]
  posts: CosPost[]
}

/** 拉平后的「厂商 + 游戏」条目，供筛选器渲染 */
export interface CosGameEntry {
  provider: CosProviderMeta
  game: CosGameMeta
}

/** 当前筛选条件 */
export interface CosFilterState {
  provider: string
  game: string
  source: string
}

/**
 * 灯箱的通用条目：画廊（帖子内图片）与收藏页（收藏记录）都归一到这个结构，
 * 避免灯箱绑定 CosPost。
 */
export interface CosViewerItem {
  url: string
  width: number | null
  height: number | null
  title: string
  author: string
  post_id: string
  post_url: string
  /** 数据源 id（miyoushe / skland / kuro / hoyolab / x） */
  provider: string
  /** 数据源展示名（米游社 / 森空岛 / 库街区） */
  providerName: string
  /** 游戏名（收藏时记录的快照） */
  game: string
  /** 视频帖：有值则灯箱渲染自绘播放器而不是图片 */
  video?: CosVideo | null
}
