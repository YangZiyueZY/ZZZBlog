<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppAuthor from './AppAuthor.vue'
import SearchBox from './SearchBox.vue'
import { navList } from '../constants/nav'
import { stripBase } from '../../src/config/site'

const route = useRoute()
const router = useRouter()
const isArticlePage = computed(() => stripBase(route.path).startsWith('/article'))
const isActive = (href: string) => stripBase(route.path).startsWith(href)

/** 折叠按钮的容器（用于判断点击是否落在菜单外）；按钮本身是 zenless-ui 的 ZButton */
const menuButton = ref<HTMLElement>()
const mobileMenu = ref<HTMLElement>()
const menuOpen = ref(false)

const setMenu = (open: boolean) => {
  menuOpen.value = open
}

/** ZButton 渲染成 <button>，导航走 router，同时收起菜单 */
const navigate = (href: string) => {
  setMenu(false)
  void router.push(href)
}

const onDocumentClick = (event: MouseEvent) => {
  if (!menuOpen.value) return
  const node = event.target as Node
  if (mobileMenu.value?.contains(node) || menuButton.value?.contains(node)) return
  setMenu(false)
}
const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') setMenu(false)
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <header class="flex fixed items-center justify-between top-0 w-full h-[var(--height-header)] bg-black z-50">
    <AppAuthor />
    <SearchBox variant="inline" />
    <ul class="nav-pc relative flex shrink-0 justify-around items-center p-0 mr-4 h-[2.2rem] bg-[#050505] rounded-[2rem] border-[3px] border-[#383838] shadow-[0_0_0_1px_rgba(255,255,255,.1),inset_0_0_4px_rgba(0,0,0,1)]">
      <!-- is-active: 给 :has() 不可用的浏览器兜底（旧版 Firefox/Chrome），样式见 components.less .nav-pc li.is-active -->
      <li v-for="nav in navList" :key="nav.href" class="w-[6.5rem] xl:w-[9rem] text-white text-center font-bold italic cursor-pointer align-middle" :class="{ 'is-active': isActive(nav.href) }">
        <RouterLink :to="nav.href" class="relative z-0 hover:text-[#808080]" :class="{ active: isActive(nav.href) }">{{ nav.title }}<div class="bg absolute top-1/2 left-1/2 w-[7rem] xl:w-[9.5rem] h-[2.5rem] rounded-[.5rem_1rem] -translate-x-1/2 -translate-y-1/2 skew-x-[var(--inclination-degree)] z-[-1]" /></RouterLink>
      </li>
    </ul>
    <div ref="menuButton" class="mobile-menu-wrapper">
      <ZButton
        class="mobile-menu"
        circle
        size="large"
        :type="menuOpen ? 'physical' : undefined"
        :aria-label="menuOpen ? '关闭导航菜单' : '打开导航菜单'"
        :aria-expanded="menuOpen"
        aria-controls="nav-mobile"
        @click="setMenu(!menuOpen)"
      >
        <ZIcon :name="menuOpen ? 'close' : 'arrow-bottom'" class="mobile-menu-icon" aria-hidden="true" />
      </ZButton>
    </div>
    <div id="nav-mobile" ref="mobileMenu" class="nav-mobile" :class="{ open: menuOpen }">
      <SearchBox v-if="!isArticlePage" variant="menu" />
      <ul class="nav-mobile-list">
        <li v-for="(nav, index) in navList" :key="nav.href" class="nav-mobile-item">
          <ZButton
            class="nav-mobile-link"
            :type="isActive(nav.href) ? 'physical' : undefined"
            :aria-current="isActive(nav.href) ? 'page' : undefined"
            @click="navigate(nav.href)"
          >
            <span class="nav-mobile-index" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
            <span class="nav-mobile-text">{{ nav.title }}</span>
            <ZIcon name="arrow-right" class="nav-mobile-arrow" aria-hidden="true" />
          </ZButton>
        </li>
      </ul>
    </div>
  </header>
</template>