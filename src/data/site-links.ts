import { authorInfo, withBase } from '../config/site'

/** 站点入口（RSS / 源码 / 联系）：从「更多」页移到个人主页「关于」，沿用关于页的卡片样式 */
export interface SiteLink {
    title: string
    description: string
    href: string
    /** 本地图标（public/img/icons 下），渲染时统一走 withBase */
    icon: string
    /** 站外链接用新标签页打开 */
    external: boolean
}

export const siteLinks: SiteLink[] = [
    {
        title: 'RSS 订阅',
        description: '用阅读器订阅本站，文章更新自动送达。',
        href: withBase('/rss.xml'),
        icon: '/img/icons/rss.svg',
        external: false,
    },
    {
        title: 'GitHub',
        description: '本站源码与后续更新都在这里。',
        href: 'https://github.com/YangZiyueZY/ZZZBlog',
        icon: '/img/icons/github.svg',
        external: true,
    },
    {
        title: '邮件联系',
        description: authorInfo.email,
        href: `mailto:${authorInfo.email}`,
        icon: '/img/icons/mail.svg',
        external: false,
    },
]
