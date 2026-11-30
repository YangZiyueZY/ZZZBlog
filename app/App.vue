<script setup lang="ts">
import { onMounted } from 'vue'
import { useHead } from '@unhead/vue'
import { siteConfig } from '../src/config/site'

useHead({
  htmlAttrs: { lang: siteConfig.lang },
})

/**
 * 关闭 index.html 里的首屏加载动画：
 * 至少展示 500ms 再淡出，避免角色动画一闪而过；淡出结束后从 DOM 移除。
 */
/** 等 GIF 真正加载出来（或超时）再开始计时，避免动画没出现就淡出 */
const waitForImage = (img: HTMLImageElement | null, timeout = 1200) =>
  new Promise<void>((resolve) => {
    if (!img || img.complete) {
      resolve()
      return
    }
    const done = () => {
      window.clearTimeout(timer)
      resolve()
    }
    const timer = window.setTimeout(done, timeout)
    img.addEventListener('load', done, { once: true })
    img.addEventListener('error', done, { once: true })
  })

onMounted(() => {
  const loader = document.getElementById('app-loader')
  if (!loader) return
  const start = performance.now()

  void (async () => {
    await waitForImage(loader.querySelector('img'))
    // 等首帧真正绘制后再计时，避免「加载层还没画出来就被隐藏」
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const delay = Math.max(0, 600 - (performance.now() - start))
        window.setTimeout(() => {
          loader.classList.add('is-hidden')
          window.setTimeout(() => loader.remove(), 500)
        }, delay)
      })
    })
  })()
})
</script>

<template>
  <!-- 站点唯一滚动容器：固定高度 + 内部滚动，让文档本身不滚动，
       移动浏览器因此不会收起地址栏（详见 src/styles/main.less 与 app/lib/scroll.ts） -->
  <div id="app-scroll" class="app-scroll" tabindex="-1">
    <RouterView :key="$route.path" />
  </div>
</template>
