/**
 * 文章分类：从 frontmatter 的 categories 汇总，缺省归入「随笔」。
 * 分类名全部来自文章内容（Pages CMS 的 categories 字段），代码里不再维护分类清单。
 * - 列表页分类板：全站汇总（siteCategories）
 * - 文章页分类卡：只取这一篇的分类（articleCategoryItems）
 */
import { articleIndex, type ArticleIndexItem, type ArticleMeta } from './content'
import { siteConfig } from '../../src/config/site'

export const DEFAULT_CATEGORY = '随笔'

export interface CategoryItem {
  name: string
  count: number
  articleIds: number[]
}

/** 单篇文章的分类：去空、去重；没有填写时回落到「随笔」 */
export function articleCategories(meta: Pick<ArticleMeta, 'categories'>): string[] {
  const names = (meta.categories ?? [])
    .map((name) => String(name).trim())
    .filter(Boolean)
  return names.length ? Array.from(new Set(names)) : [DEFAULT_CATEGORY]
}

/** 汇总全站分类，按文章数倒序，数量相同按名称排序 */
export function collectCategories(articles: readonly ArticleIndexItem[]): CategoryItem[] {
  const map = new Map<string, CategoryItem>()
  const preferred = siteConfig.articleCategories ?? []

  // 先放入配置的分类（允许 0 篇），再汇总文章里的分类
  for (const name of preferred) map.set(name, { name, count: 0, articleIds: [] })

  for (const article of articles) {
    for (const name of articleCategories(article.meta)) {
      const existing = map.get(name)
      if (existing) {
        existing.count += 1
        existing.articleIds.push(article.meta.id)
      } else {
        map.set(name, { name, count: 1, articleIds: [article.meta.id] })
      }
    }
  }

  const order = new Map(preferred.map((name, index) => [name, index]))
  return Array.from(map.values()).sort((a, b) => {
    const ai = order.get(a.name)
    const bi = order.get(b.name)
    if (ai !== undefined && bi !== undefined) return ai - bi
    if (ai !== undefined) return -1
    if (bi !== undefined) return 1
    return b.count - a.count || a.name.localeCompare(b.name, 'zh-CN')
  })
}

/**
 * 单篇文章的分类卡数据：只保留这篇 frontmatter 里填写的分类（顺序照抄文章里的写法），
 * 计数是该分类在全站的文章数。分类由 Pages CMS 编辑，新增/改名后重新构建即生效。
 */
export function articleCategoryItems(
  names: readonly string[],
  articles: readonly ArticleIndexItem[] = articleIndex,
): CategoryItem[] {
  const stats = new Map<string, CategoryItem>()
  for (const article of articles) {
    for (const name of articleCategories(article.meta)) {
      const existing = stats.get(name)
      if (existing) {
        existing.count += 1
        existing.articleIds.push(article.meta.id)
      } else {
        stats.set(name, { name, count: 1, articleIds: [article.meta.id] })
      }
    }
  }

  const seen = new Set<string>()
  const items: CategoryItem[] = []
  for (const raw of names) {
    const name = String(raw).trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    items.push(stats.get(name) ?? { name, count: 0, articleIds: [] })
  }
  return items
}

export const siteCategories: CategoryItem[] = collectCategories(articleIndex)

export function countArticlesInCategory(category: string, articles: readonly ArticleIndexItem[] = articleIndex): number {
  if (category === '全部') return articles.length
  return articles.filter((article) => articleCategories(article.meta).includes(category)).length
}
