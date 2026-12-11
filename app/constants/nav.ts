export interface NavItem {
  title: string
  /** 裸路径，不含 base；RouterLink 自动补 base */
  href: string
}

export const navList: NavItem[] = [
  { title: '文章', href: '/article/' },
  { title: '工具', href: '/tools/' },
  { title: '娱乐', href: '/entertainment/' },
  { title: '更多', href: '/about/' },
]

/** 娱乐页的页签（游戏 / 二游资讯 / Cos 画廊） */
export type EntertainmentTabKey = 'games' | 'news' | 'cos'

export interface EntertainmentTab {
  key: EntertainmentTabKey
  title: string
}

export const entertainmentTabs: EntertainmentTab[] = [
  { key: 'games', title: '游戏' },
  { key: 'news', title: '二游资讯' },
  { key: 'cos', title: 'Cos画廊' },
]
