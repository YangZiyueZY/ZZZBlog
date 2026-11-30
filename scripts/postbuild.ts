import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { siteConfig, withBase } from '../src/config/site'
import { renderRss } from './rss'

const root = process.cwd()
const dist = resolve(root, 'dist')
const contentDir = resolve(root, '.content')

const articles = JSON.parse(readFileSync(resolve(contentDir, 'index.json'), 'utf8')) as Array<{
  meta: { id: number; title: string; description: string; createTime: string; modifiedTime: string; tags: string[] }
}>
const routes = JSON.parse(readFileSync(resolve(contentDir, 'routes.json'), 'utf8')) as string[]

writeFileSync(resolve(dist, 'rss.xml'), renderRss(contentDir), 'utf8')

const sitemapUrls = routes
  .filter((route) => route !== '/' && route !== '/404/')
  .map((route) => `<url><loc>${siteConfig.site}${withBase(route)}</loc></url>`)
  .join('')

const urlset = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemapUrls}</urlset>`
const sitemapIndex = `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${siteConfig.site}${withBase('/sitemap-0.xml')}</loc></sitemap></sitemapindex>`

writeFileSync(resolve(dist, 'sitemap-0.xml'), urlset, 'utf8')
writeFileSync(resolve(dist, 'sitemap-index.xml'), sitemapIndex, 'utf8')
writeFileSync(
  resolve(dist, 'robots.txt'),
  ['User-Agent: *', 'Disallow:', '', `Sitemap: ${siteConfig.site}${withBase('/sitemap-index.xml')}`, ''].join('\n'),
  'utf8',
)
writeFileSync(resolve(dist, '.nojekyll'), '', 'utf8')

// 404 静态化：PWA 插件会在 SSG 之后注入 registerSW，这里统一去掉所有脚本
const notFoundPath = resolve(dist, '404.html')
const notFound = readFileSync(notFoundPath, 'utf8')
let staticNotFound = notFound
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
  .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/g, '')
if (/<script\b/.test(staticNotFound)) {
  throw new Error('404.html 仍包含 script，静态 404 处理失效')
}

// 根路径部署时兼容 GitHub Pages 时期的 /ZZZBlog/... 旧链接：
// 命中前缀就 302 回去掉前缀后的同一路径（子路径部署时不注入，避免误伤）
if (!siteConfig.base) {
  const legacyBase = '/ZZZBlog'
  const shim = `<script>(function(){var p=location.pathname,l='${legacyBase}';if(p===l){location.replace('/'+location.search+location.hash)}else if(p.indexOf(l+'/')===0){location.replace(p.slice(l.length)+location.search+location.hash)}})()</script>`
  staticNotFound = staticNotFound.replace('</body>', `${shim}</body>`)
}

writeFileSync(notFoundPath, staticNotFound, 'utf8')

console.log(`[postbuild] rss / sitemap / robots / .nojekyll 已生成（${articles.length} 篇文章）`)