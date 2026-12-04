/**
 * 文章分类：从 frontmatter 的 categories 汇总，缺省归入「随笔」。
 * 分类卡片、分类筛选和文章详情页共用这一份数据。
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

export const siteCategories: CategoryItem[] = collectCategories(articleIndex)

export function countArticlesInCategory(category: string, articles: readonly ArticleIndexItem[] = articleIndex): number {
  if (category === '全部') return articles.length
  return articles.filter((article) => articleCategories(article.meta).includes(category)).length
}
