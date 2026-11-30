import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Feed } from 'feed'
import { siteConfig, authorInfo, withBase } from '../src/config/site.ts'

interface ArticleMeta {
  id: number
  title: string
  description: string
  createTime: string
  modifiedTime: string
  tags: string[]
}

/**
 * 生成 RSS 2.0 feed。
 * - postbuild 写入 dist/rss.xml（生产）；
 * - dev 中间件按请求实时生成（见 vite.config.ts），
 *   否则 `/rss.xml` 会被 SPA fallback 成 index.html。
 */
export function renderRss(contentDir = resolve(process.cwd(), '.content')): string {
  const articles = JSON.parse(readFileSync(resolve(contentDir, 'index.json'), 'utf8')) as Array<{ meta: ArticleMeta }>

  const siteUrl = `${siteConfig.site}${withBase('/')}`
  const feed = new Feed({
    title: siteConfig.blogName,
    description: siteConfig.description,
    id: siteUrl,
    link: siteUrl,
    language: siteConfig.lang,
    copyright: `Copyright © ${siteConfig.copyrightYear} ${authorInfo.name}. All Rights Reserved.`,
    updated: new Date(),
    feedLinks: { rss2: `${siteConfig.site}${withBase('/rss.xml')}` },
    author: {
      name: authorInfo.name,
      email: authorInfo.email,
      link: `${siteConfig.site}${withBase('/profile/')}`,
    },
  })

  for (const article of articles.sort((a, b) => a.meta.id - b.meta.id)) {
    feed.addItem({
      title: article.meta.title,
      id: `${siteConfig.site}${withBase(`/article/${article.meta.id}/`)}`,
      link: `${siteConfig.site}${withBase(`/article/${article.meta.id}/`)}`,
      description: article.meta.description,
      date: new Date(article.meta.createTime),
      category: article.meta.tags.map((name) => ({ name })),
    })
  }

  return feed.rss2()
}
