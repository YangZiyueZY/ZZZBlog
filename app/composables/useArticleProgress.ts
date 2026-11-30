import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getScrollMax, getScrollTop, getScroller } from '../lib/scroll'

/**
 * 文章阅读进度：按滚动容器的高度计算 0-100，rAF 节流。
 * 顶部进度条、目录百分比与移动端 FAB 共用。
 * 滚动发生在 #app-scroll 而非 window，故统一走 app/lib/scroll。
 */
export function useArticleProgress() {
  const progress = ref(0)
  let raf = 0
  let scroller: HTMLElement | null = null

  const update = () => {
    const max = getScrollMax()
    progress.value = max > 0 ? Math.min(100, Math.max(0, (getScrollTop() / max) * 100)) : 0
  }

  const onScroll = () => {
    if (raf) return
    raf = requestAnimationFrame(() => {
      raf = 0
      update()
    })
  }

  onMounted(() => {
    scroller = getScroller()
    update()
    scroller?.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', update)
  })

  onBeforeUnmount(() => {
    scroller?.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', update)
    if (raf) cancelAnimationFrame(raf)
  })

  return { progress }
}
