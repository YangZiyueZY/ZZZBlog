<script setup lang="ts">
import { onMounted } from 'vue'
import { useHead } from '@unhead/vue'
import AppBackground from './components/AppBackground.vue'
import UpdateBanner from './components/UpdateBanner.vue'
import { siteConfig } from '../src/config/site'
import { startVersionCheck } from './lib/version'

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
  // 版本探测：托管更新后，让「本地有缓存的客户端」也能主动提示刷新（见 lib/version.ts）
  startVersionCheck()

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
    <!-- 背景层挂在这里而不是 DefaultLayout 里：RouterView 带 :key="$route.path"，
         每次切页都会重建页面组件；背景若在布局内，就会连同 .slide-container 一起重建，
         100s 的 slide 动画每次从 0% 重来（大字位置突然跳走），重建本身也要重绘这块超大合成层。
         放在 RouterView 之外，整个会话只挂载一次，动画相位与合成层都保持连续。 -->
    <AppBackground />
    <UpdateBanner />
    <RouterView :key="$route.path" />
  </div>
</template>
