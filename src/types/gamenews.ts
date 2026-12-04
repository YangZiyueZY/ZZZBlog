/** GameNewsPull API（schema v4）中与「游戏卡片」相关的数据结构 */

export interface GameNews {
  id: string
  game_key: string
  title: string
  url: string
  publishedAt: string
  /** dynamic | video | forward */
  type: string
}

export interface MediaItem {
  id: string
  title: string
  url: string
  /** 封面候选地址（依次降级） */
  posters: string[]
  duration: string
  categoryLabel: string
  publishedAt: string
  /** 哔哩哔哩内嵌播放地址，可在站内直接预览 */
  playerUrl: string
}

export interface BannerInfo {
  poolName: string
  typeLabel: string
  characters: string[]
  daysRemaining: number | null
  startAt: string
  endAt: string
}

/**
 * 当季奇物（外观池）：星布谷地「星海唤舟 / 奇兑」抽兑的是服饰套装、主题家具与奇兑外观，
 * 没有角色。API 里走独立字段 seasonal_curios[]（结构与 up_banners[] 同构）。
 */
export interface CurioInfo {
  /** `<source_id>:<奇物名>`，API 提供的稳定去重键 */
  id: string
  poolName: string
  /** outfit | furniture | exchange_outfit | exchange_furniture | other */
  kind: string
  /** 服饰套装 / 主题家具 / 服饰奇兑 / 家具奇兑 */
  kindLabel: string
  /** 星海唤舟 / 奇兑 */
  channelLabel: string
  /** 该期可获得的外观物件名 */
  items: string[]
  daysRemaining: number | null
  startAt: string
  endAt: string
}

export interface EventInfo {
  title: string
  status: string
  daysRemaining: number | null
  note: string
  url: string
}

export interface BirthdayInfo {
  character: string
  monthDay: string
  /** 还有 x 天 / x 天前 */
  note: string
  url: string
}

/** 一个游戏一张卡片 */
export interface GameCard {
  key: string
  name: string
  /** 图标候选（jsDelivr / GitHub Pages 依次降级） */
  icons: string[]
  stage: string
  stageLabel: string
  publisherKey: string
  publisherName: string
  publisherColor: string
  currentVersion: string
  currentVersionDays: number
  nextVersion: string
  daysToNextVersion: number | null
  nextNodeLabel: string
  nextNodeAt: string
  previewTitle: string
  previewAt: string
  previewReplayUrl: string
  /** 进行中的卡池（最多 4 个） */
  banners: BannerInfo[]
  /** 进行中的协定卡池（异环「限定棋盘」，最多 4 个） */
  pactBanners: BannerInfo[]
  /** 进行中的当季奇物（外观池，最多 6 个） */
  curios: CurioInfo[]
  /** 官方公布的 UP 角色汇总（卡池未解析时的兜底） */
  currentUpCharacters: string[]
  /** 进行中 / 最近的活动（最多 4 个） */
  events: EventInfo[]
  /** 角色生日（按临近程度排序，最多 6 位） */
  birthdays: BirthdayInfo[]
  /** 该游戏官方动态（按时间倒序，最多 60 条） */
  news: GameNews[]
  /** 官方影像（最多 4 部） */
  media: MediaItem[]
  /** 官方影像总数 */
  mediaCount: number
  officialUrl: string
}

export interface PublisherGroup {
  key: string
  name: string
  color: string
  games: GameCard[]
}

export interface NewsData {
  /** API 生成时间（ISO，带时区） */
  generatedAt: string
  vendors: PublisherGroup[]
  /** latest 里的总条数 */
  newsCount: number
  /** 官方影像总数 */
  mediaCount: number
  /** 游戏总数 */
  gameCount: number
  /** 本地写入缓存的时间戳（ms） */
  fetchedAt: number
  /** 接口不可用、当前展示的是旧缓存 */
  stale: boolean
}
