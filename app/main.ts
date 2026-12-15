// Zenless UI 的样式先引入，站点自有样式在后，保证同权重时站点样式覆盖组件库
import 'zenless-ui/dist/index.css'
// ZZZBlog 主题 preset：覆盖组件库 :root 下的 --z-* 变量；必须在 index.css 之后、站点样式之前
import 'zenless-ui/theme-blog.css'
import '../src/styles/index.less'
import { ViteSSG } from 'vite-ssg'
import ZenlessUI, { locale } from 'zenless-ui'
import App from './App.vue'
import { routes } from './router'
import { articleIndex, loadArticleHtml, prerenderedArticle } from './lib/content'
import { getOffsetTop, getScrollTop, getScroller, scrollToY } from './lib/scroll'

/** 各页面离开时的滚动位置（容器滚动，浏览器不会自动接管） */
const scrollPositions = new Map<string, number>()

const notFound = (path: string) => ({
  name: 'not-found',
  params: { pathMatch: path.split('/').filter(Boolean) },
})

export const createApp = ViteSSG(
  App,
  { routes, base: import.meta.env.BASE_URL },
  ({ app, router }) => {
    // 全局注册 zenless-ui 组件（<ZButton>、<ZTag> 等），并切到简体中文文案
    app.use(ZenlessUI, { locale: locale.zhCn })

    router.beforeEach(async (to) => {
      if (to.name !== 'article') return
      const id = Number(to.params.id)
      if (!articleIndex.some((article) => article.meta.id === id)) return notFound(to.path)

      // 首屏：SSG 已渲染正文，直接从 DOM 捕获，不重复下载
      if (!import.meta.env.SSR && id === prerenderedArticle.id && prerenderedArticle.html) return

      try {
        await loadArticleHtml(id)
      } catch {
        return notFound(to.path)
      }
    })

    if (!import.meta.env.SSR) {
      // 页面滚动发生在 #app-scroll：离开时记下位置，新页面回到顶部，
      // 后退 / 前进到访问过的页面时恢复，行为对齐普通文档流站点（含浏览器返回）。
      router.beforeEach((to, from) => {
        if (from.matched.length) scrollPositions.set(from.fullPath, getScrollTop())
      })
      router.afterEach((to, from, failure) => {
        if (failure) return
        requestAnimationFrame(() => {
          // 带 hash 的地址（外链锚点）优先跳到目标元素，并让出固定头部高度
          const hash = to.hash?.slice(1)
          let target: HTMLElement | null = null
          if (hash) {
            try {
              target = document.getElementById(decodeURIComponent(hash))
            } catch {
              target = null
            }
          }
          if (target) {
            scrollToY(Math.max(0, getOffsetTop(target) - 96), false)
          } else {
            scrollToY(scrollPositions.get(to.fullPath) ?? 0, false)
          }

          // 文档本身不再滚动，键盘滚动需要一个焦点落点：
          // 仅当焦点仍在 body（没有任何交互元素被聚焦）时把焦点交给滚动容器，
          // 这样 PageUp / PageDown / 方向键 / Home / End 仍然可用，也不会抢走输入框焦点。
          const active = document.activeElement
          if (active === null || active === document.body) {
            getScroller()?.focus({ preventScroll: true })
          }
        })
      })

      // Firebase（App + Analytics）：只在浏览器执行，动态引入，不进 SSG 预渲染产物
      void import('./lib/firebase')
        .then(({ initAnalytics }) => initAnalytics(router))
        .catch(() => {
          /* 统计初始化失败不影响页面 */
        })
    }
  },
  { hydration: true },
)
