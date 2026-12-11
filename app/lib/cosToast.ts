import { ref } from 'vue'

/**
 * Cos 画廊的轻量提示：站内没有全局 toast 组件，灯箱与卡片共用一条底部黑底黄边的提示条即可。
 *
 * 单条语义：新提示直接顶掉旧提示，并把 3 秒计时重新开始；空文案视作「收起提示」。
 * SSR（vite-ssg 预渲染，无 window）只更新状态、不设定时器，避免定时器泄漏。
 */

export interface CosToastItem {
  id: number
  message: string
  tone: 'info' | 'error'
}

/** 自动消失时长：3 秒 */
const TOAST_DURATION = 3000

/** 当前要显示的提示（null = 不显示） */
export const cosToast = ref<CosToastItem | null>(null)

/** 自增 id：让同文案的重复提示也能触发过渡动画 */
let nextId = 0
/** 当前计时器（浏览器 setTimeout 返回 number；SSR 下恒为 null） */
let timer: number | null = null

function clearTimer(): void {
  if (timer === null) return
  if (typeof window !== 'undefined') window.clearTimeout(timer)
  timer = null
}

/** 显示一条提示（3 秒后自动消失；重复调用会重置计时） */
export function showCosToast(message: string, tone: 'info' | 'error' = 'info'): void {
  const text = typeof message === 'string' ? message.trim() : ''
  clearTimer()

  if (!text) {
    // 空文案：收起当前提示，不留一条空白横条
    cosToast.value = null
    return
  }

  nextId += 1
  cosToast.value = { id: nextId, message: text, tone: tone === 'error' ? 'error' : 'info' }

  if (typeof window === 'undefined') return
  timer = window.setTimeout(() => {
    cosToast.value = null
    timer = null
  }, TOAST_DURATION)
}
