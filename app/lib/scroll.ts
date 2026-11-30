/**
 * 站点滚动容器（对应 App.vue 的 #app-scroll）。
 *
 * 移动端浏览器会根据「文档是否滚动」决定是否收起地址栏：文档一旦滚动，
 * 地址栏收起会改变可视高度，100vh / dvh 随之抖动，全屏内容和吸顶元素就容易错位。
 * 这里把滚动从 window 转移到固定高度的内部容器——文档不滚动，地址栏常驻，
 * 可视高度稳定。所有需要读写滚动位置的地方统一走本文件，SSR 下返回安全兜底值。
 */
const SCROLLER_ID = 'app-scroll'

export function getScroller(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  return document.getElementById(SCROLLER_ID)
}

/** 当前滚动位置 */
export function getScrollTop(): number {
  if (typeof window === 'undefined') return 0
  const scroller = getScroller()
  return scroller ? scroller.scrollTop : window.scrollY
}

/** 当前可滚动的最大距离 */
export function getScrollMax(): number {
  if (typeof window === 'undefined') return 0
  const scroller = getScroller()
  if (!scroller) return Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
  return Math.max(0, scroller.scrollHeight - scroller.clientHeight)
}

/** 元素相对滚动容器顶部的内容偏移，供锚点跳转使用 */
export function getOffsetTop(target: HTMLElement): number {
  if (typeof window === 'undefined') return 0
  const scroller = getScroller()
  const containerTop = scroller ? scroller.getBoundingClientRect().top : 0
  return target.getBoundingClientRect().top - containerTop + getScrollTop()
}

export function scrollToY(top: number, smooth = true): void {
  if (typeof window === 'undefined') return
  const behavior: ScrollBehavior = smooth ? 'smooth' : 'auto'
  const scroller = getScroller()
  if (scroller) scroller.scrollTo({ top, behavior })
  else window.scrollTo({ top, behavior })
}

export function scrollToTop(smooth = true): void {
  scrollToY(0, smooth)
}
