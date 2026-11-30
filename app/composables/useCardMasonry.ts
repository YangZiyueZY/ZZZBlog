import { nextTick, onBeforeUnmount, onMounted, watch, type Ref } from 'vue'

/**
 * 卡片瀑布流：每张卡按自身高度跨若干个细行，避免两列卡片高度不一致时
 * 短的那一列被拉出大片空白。
 *
 * 做法与文章列表的 useMasonry 一致：grid-auto-rows 设成很小的行高，
 * 再用 ResizeObserver 盯住每张卡（图片 / 动态加载完会改变高度）重算 span。
 */
const ROW_HEIGHT = 4

export function useCardMasonry(gridRef: Ref<HTMLElement | null>, source: Ref<unknown>) {
  let observer: ResizeObserver | null = null
  let frame = 0

  const measure = () => {
    const grid = gridRef.value
    if (!grid) return
    const gap = Number.parseFloat(getComputedStyle(grid).rowGap) || 0
    grid.querySelectorAll<HTMLElement>('[data-masonry-item]').forEach((item) => {
      item.style.gridRowEnd = 'auto'
      const height = item.getBoundingClientRect().height
      item.style.gridRowEnd = `span ${Math.max(1, Math.ceil((height + gap) / (ROW_HEIGHT + gap)))}`
    })
  }

  const schedule = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      measure()
    })
  }

  const observe = () => {
    observer?.disconnect()
    const grid = gridRef.value
    if (!grid) return
    observer = new ResizeObserver(schedule)
    grid.querySelectorAll<HTMLElement>('[data-masonry-item]').forEach((item) => observer?.observe(item))
  }

  const relayout = async () => {
    await nextTick()
    measure()
    observe()
    schedule()
  }

  onMounted(() => {
    void relayout()
  })

  watch(source, () => {
    void relayout()
  }, { flush: 'post' })

  onBeforeUnmount(() => {
    observer?.disconnect()
    observer = null
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  })

  return { relayout }
}
