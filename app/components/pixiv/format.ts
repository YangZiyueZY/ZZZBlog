import { pixivImage } from '../../lib/pixiv'
import type { PixivIllust, PixivImageSize } from '../../../src/types/pixiv'

/**
 * Pixiv 组件的展示侧工具（**不是数据层**）。
 *
 * 请求、归一化仍然只经 app/lib/pixiv 与 src/types/pixiv；这里只做三件事：
 *   1) 把 PixivIllust 的字段读成模板要的展示值（标题 / 作者 / 标签 / 统计）；
 *   2) 统一把图片 URL 过一遍 pixivImage()，组件里不再出现裸 pximg 地址；
 *   3) 卡片比例、计数与日期格式化，避免三个组件各写一份。
 *
 * 所有入参都接受 null：详情 / 相关在加载阶段拿不到作品，模板不必写空值判断。
 */

/** 兜底卡片比例（3:4）；作品给了宽高时按真实比例，夹在 0.55–1.7 之间防止卡片过扁过高 */
const FALLBACK_RATIO = 0.75
const MIN_RATIO = 0.55
const MAX_RATIO = 1.7

export function illustTitle(illust: PixivIllust | null): string {
  return illust && illust.title ? illust.title : ''
}

export function illustAuthor(illust: PixivIllust | null): string {
  return illust && illust.user && illust.user.name ? illust.user.name : ''
}

export function illustAuthorId(illust: PixivIllust | null): string {
  return illust && illust.user && illust.user.id ? illust.user.id : ''
}

/** 标签名（translatedName 优先，没翻译就用原名） */
export function illustTags(illust: PixivIllust | null, limit = 6): string[] {
  if (!illust || !Array.isArray(illust.tags)) return []
  const names: string[] = []
  for (const tag of illust.tags) {
    const name = (tag && (tag.translatedName || tag.name)) || ''
    if (name && !names.includes(name)) names.push(name)
    if (names.length >= limit) break
  }
  return names
}

export function illustPageCount(illust: PixivIllust | null): number {
  if (!illust) return 0
  if (Number(illust.pageCount) > 0) return Number(illust.pageCount)
  return Array.isArray(illust.pages) ? illust.pages.length : 0
}

export function isR18(illust: PixivIllust | null): boolean {
  return Boolean(illust && Number(illust.xRestrict) > 0)
}

/** 封面地址：按尺寸取 url 再走反代，缺档位时向下兜底 */
export function coverUrl(illust: PixivIllust | null, size: PixivImageSize = 'medium'): string {
  if (!illust || !illust.urls) return ''
  const urls = illust.urls
  const raw =
    size === 'original' ? urls.o || urls.l || urls.m || urls.s
      : size === 'large' ? urls.l || urls.m || urls.s
        : size === 'thumb' ? urls.s || urls.m
          : urls.m || urls.l || urls.s
  return raw ? pixivImage(raw, size) : ''
}

/**
 * 详情可翻页的图片地址：多页作品读 illust.pages（normalizeIllust 已经把
 * meta_pages 合进来），单页作品退回封面。
 *
 * 注意页地址分两种：l 是 /c/1200x1200/ 缩略链路，pixivImage 只换尺寸段；
 * o 是 /img-original/ 原图链路，没有尺寸段，必须按 'original' 处理
 * （否则反代会拼出 /c/1200x1200/img-original/... 这种 404 路径）。
 */
export function pageUrls(illust: PixivIllust | null): string[] {
  if (!illust) return []
  const pages = Array.isArray(illust.pages) ? illust.pages : []
  const urls: string[] = []
  for (const page of pages) {
    if (!page) continue
    if (page.l) urls.push(pixivImage(page.l, 'large'))
    else if (page.o) urls.push(pixivImage(page.o, 'original'))
    else if (page.m) urls.push(pixivImage(page.m, 'medium'))
  }
  if (urls.length) return urls
  const single = coverUrl(illust, 'large')
  return single ? [single] : []
}

/** 卡片盒子的 aspect-ratio 数值（字符串直接喂给 style） */
export function coverAspect(illust: PixivIllust | null): string {
  const width = illust ? Number(illust.width) : 0
  const height = illust ? Number(illust.height) : 0
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return String(FALLBACK_RATIO)
  }
  const ratio = Math.min(Math.max(width / height, MIN_RATIO), MAX_RATIO)
  return ratio.toFixed(4)
}

/** 1.2万 / 980 这类紧凑计数 */
export function formatCount(value: number | null | undefined): string {
  const count = Number(value)
  if (!Number.isFinite(count) || count <= 0) return '0'
  if (count < 10000) return String(Math.round(count))
  const wan = count / 10000
  const text = wan >= 100 ? String(Math.round(wan)) : wan.toFixed(1).replace(/\.0$/, '')
  return text + '万'
}

const pad2 = (value: number): string => String(value).padStart(2, '0')

/** 同年只显示 MM-DD，跨年显示 YYYY-MM-DD；解析失败返回空串 */
export function formatDate(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const stamp = pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
  return date.getFullYear() === new Date().getFullYear() ? stamp : date.getFullYear() + '-' + stamp
}

/** 作品页地址（统一新标签打开） */
export function artworkUrl(id: string | null | undefined): string {
  return id ? 'https://www.pixiv.net/artworks/' + encodeURIComponent(id) : ''
}

/** 画师主页 */
export function userUrl(id: string | null | undefined): string {
  return id ? 'https://www.pixiv.net/users/' + encodeURIComponent(id) : ''
}
