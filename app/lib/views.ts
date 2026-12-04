/**
 * 文章浏览数：Cloudflare Worker + D1 统计。
 * - 列表页批量读取 /api/views
 * - 详情页每次进入写入一次 /api/views（PV，每次 +1）
 * - 模块级 reactive 缓存，卡片和详情页共享同一份数字
 */
import { reactive } from 'vue'
import { requestJson, resolveCommentsRuntimeConfig } from './comments'

const VISITOR_KEY = 'zzz-views:uid'

export const viewCounts = reactive<Record<number, number>>({})

export function articleSlug(id: number): string {
  return `article-${id}`
}



/** 匿名访客 ID，只用于浏览去重，不携带个人信息 */
export function getViewsVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY)
    if (existing) return existing
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(VISITOR_KEY, created)
    return created
  } catch {
    return 'anonymous'
  }
}

export function getViewCount(id: number): number | null {
  // 直接读属性，让 Vue 追踪「当前还不存在」的 key，写入后 computed 才会刷新
  const value = viewCounts[id]
  return typeof value === 'number' ? value : null
}

/** 批量同步浏览数；失败时保持原值，不影响页面 */
export async function syncViewCounts(ids: number[]): Promise<void> {
  const unique = Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)))
  if (!unique.length) return

  try {
    const { viewsApiBaseUrl } = await resolveCommentsRuntimeConfig()
    if (!viewsApiBaseUrl) return
    const params = new URLSearchParams({ post_slug: unique.map(articleSlug).join(',') })
    const result = await requestJson<{ counts: Record<string, number> }>(
      viewsApiBaseUrl,
      '/api/views?' + params.toString(),
      { timeoutMs: 8000 },
    )
    for (const id of unique) {
      const value = result.counts?.[articleSlug(id)]
      if (typeof value === 'number') viewCounts[id] = value
    }
  } catch {
    /* 统计失败不打扰阅读 */
  }
}

/** 记录一次详情页浏览（每次访问 +1，PV 口径） */
export async function trackArticleView(id: number): Promise<number | null> {
  try {
    const { viewsApiBaseUrl } = await resolveCommentsRuntimeConfig()
    if (!viewsApiBaseUrl) return getViewCount(id)
    const result = await requestJson<{ views: number }>(viewsApiBaseUrl, '/api/views', {
      method: 'POST',
      body: JSON.stringify({ postSlug: articleSlug(id), visitorId: getViewsVisitorId() }),
      timeoutMs: 12000,
    })
    if (typeof result.views === 'number') viewCounts[id] = result.views
    return getViewCount(id)
  } catch {
    return getViewCount(id)
  }
}
