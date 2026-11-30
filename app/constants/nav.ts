export interface NavItem {
  title: string
  /** 裸路径，不含 base；RouterLink 自动补 base */
  href: string
  /** 移动端菜单图标 */
  icon: 'article' | 'entertainment' | 'more'
}

export const navList: NavItem[] = [
  { title: '文章', href: '/article/', icon: 'article' },
  { title: '娱乐', href: '/entertainment/', icon: 'entertainment' },
  { title: '更多', href: '/about/', icon: 'more' },
]

/** 娱乐页的页签（游戏 / 二游资讯） */
export type EntertainmentTabKey = 'games' | 'news'

export interface EntertainmentTab {
  key: EntertainmentTabKey
  title: string
}

export const entertainmentTabs: EntertainmentTab[] = [
  { key: 'games', title: '游戏' },
  { key: 'news', title: '二游资讯' },
]
