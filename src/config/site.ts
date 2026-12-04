/**
 * 站点集中配置（对标 valaxy.config.ts）：所有页面/组件统一从这里读取，
 * 一处修改全局生效。
 *
 * 部署路径不写死，按以下顺序解析（任意静态托管通用）：
 *  1. 环境变量 SITE_URL / SITE_BASE（显式指定，优先级最高）
 *  2. 平台注入的站点地址：Netlify URL / DEPLOY_PRIME_URL、Cloudflare CF_PAGES_URL、Vercel VERCEL_URL
 *  3. 兜底：GitHub Pages 地址 + 根路径
 *
 * SITE_BASE 未设置而 SITE_URL 带子路径时（如 https://example.com/blog），
 * 会自动把 /blog 作为部署子路径。
 */
export const authorInfo = {
    name: 'KingDove',
    birth: '2005-04-29',
    /** 头像已本地化（public/img/site/avatar-gugu.webp，源：QQ 头像服务），避免外链加载失败；使用处需经 withBase() */
    avatar: '/img/site/avatar-gugu.webp',
    email: 'YangZiying@111.com',
    uid: '2781083883',
} as const;

/** Vite 在打包时用 define 注入；Node 脚本里不存在，会回落到 process.env */
declare const __SITE_BASE__: string | undefined
declare const __SITE_URL__: string | undefined

const readEnv = (key: 'SITE_BASE' | 'SITE_URL'): string | undefined => {
    if (key === 'SITE_BASE' && typeof __SITE_BASE__ === 'string') return __SITE_BASE__
    if (key === 'SITE_URL' && typeof __SITE_URL__ === 'string') return __SITE_URL__
    if (typeof process !== 'undefined' && process.env) return process.env[key]
    return undefined
}

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')

/** 归一化部署子路径：'/ZZZBlog/'、'ZZZBlog' → '/ZZZBlog'；''、'/' → '' */
const normalizeBase = (value: string | undefined): string => {
    if (!value) return ''
    const clean = value.trim().replace(/^\/+|\/+$/g, '')
    return clean ? `/${clean}` : ''
}

const PLATFORM_URL_KEYS = ['URL', 'DEPLOY_PRIME_URL', 'CF_PAGES_URL', 'VERCEL_PROJECT_PRODUCTION_URL', 'VERCEL_URL']

const resolveSiteUrl = (): string => {
    const explicit = readEnv('SITE_URL')
    if (explicit) return trimTrailingSlash(explicit.trim())

    for (const key of PLATFORM_URL_KEYS) {
        const value = readEnv(key as 'SITE_URL')
        if (!value) continue
        return trimTrailingSlash(/^https?:\/\//.test(value) ? value : `https://${value}`)
    }

    return 'https://yangziyuezy.github.io'
}

const siteUrl = resolveSiteUrl()

/** 站点地址自带子路径时，用它作为部署子路径（例如 https://example.com/blog） */
const baseFromSiteUrl = (() => {
    try {
        return normalizeBase(new URL(siteUrl).pathname)
    } catch {
        return ''
    }
})()

const baseEnv = readEnv('SITE_BASE')

export const siteConfig = {
    /** 部署根地址（origin + 子路径，不含尾斜杠；sitemap / RSS / canonical / JSON-LD 依赖） */
    site: siteUrl,
    /**
     * 部署子路径：根域名部署为 ''；
     * GitHub Pages 项目站点等需要填 '/仓库名'（本项目 CI 已设置为 /ZZZBlog）。
     */
    base: baseEnv !== undefined ? normalizeBase(baseEnv) : baseFromSiteUrl,
    lang: 'zh-CN',
    blogName: `${authorInfo.name}的个人博客`,
    description: `欢迎来到${authorInfo.name}的个人博客`,
    /** 建站年份 */
    foundedYear: 2026,
    /** 页脚版权年份 */
    copyrightYear: 2026,
    author: authorInfo,
    /**
     * 文章分类的展示顺序。
     * 这里列出的分类即使暂时没有文章也会出现在分类卡里（计数为 0），
     * 方便先把导航搭好，再慢慢补内容；不在列表里的分类按文章数自动排在后面。
     */
    articleCategories: ['随笔', '技术', 'AI', '资讯'] as string[],
} as const;

/** 归一化后的部署子路径（无尾斜杠；base 为 '/' 时为空串） */
const basePath = siteConfig.base.replace(/\/+$/, '');

/**
 * 给站内绝对路径补上部署子路径。外链、锚点、相对路径原样返回。
 * 站点部署在子路径（如 GitHub Pages 的 /ZZZBlog）时必须用它包裹 href/src，
 * 否则会指向域名根下不存在的地址。
 */
export function withBase(path: string): string {
    if (!path.startsWith('/')) return path;
    return `${basePath}${path}`;
}

/** 去掉路径开头的部署子路径，用于与站内路由常量（如 '/article'）比较 */
export function stripBase(pathname: string): string {
    if (basePath && pathname.startsWith(basePath)) return pathname.slice(basePath.length) || '/';
    return pathname;
}
