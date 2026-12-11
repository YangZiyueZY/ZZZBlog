<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import { toolCategories, getToolsByCategory } from '../../src/data/tools'
import type { ToolCategoryKey } from '../../src/types/tool'
import { siteConfig, withBase } from '../../src/config/site'

const route = useRoute()

/**
 * 首屏固定按第一个页签渲染，与服务端产物一致（避免 ?tab=ai 深链时 hydration 属性不匹配），
 * 挂载后再根据 query 切换。两个面板始终渲染、用 v-show 切换，aria-controls 指向的 id 恒定存在。
 */
const activeTab = ref<ToolCategoryKey>('utility')

const isToolCategory = (value: string): value is ToolCategoryKey =>
  toolCategories.some((category) => category.key === value)

const tabRefs = ref<HTMLButtonElement[]>([])

const setTabRef = (element: unknown, index: number) => {
  if (element instanceof HTMLButtonElement) tabRefs.value[index] = element
}

const selectTab = (key: ToolCategoryKey) => {
  activeTab.value = key
}

/** 键盘：方向键 / Home / End 在页签间移动并激活（roving tabindex） */
const onTabKeydown = (event: KeyboardEvent, index: number) => {
  const total = toolCategories.length
  let next: number | null = null
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % total
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + total) % total
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = total - 1
  if (next === null) return
  event.preventDefault()
  selectTab(toolCategories[next].key)
  tabRefs.value[next]?.focus()
}

onMounted(() => {
  const tab = String(route.query.tab ?? '').replace(/\/+$/, '')
  if (isToolCategory(tab)) activeTab.value = tab
})

// 切换页签时同步地址栏（replaceState，不产生历史记录）；只在浏览器执行
watch(activeTab, (tab) => {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (tab === toolCategories[0].key) url.searchParams.delete('tab')
  else url.searchParams.set('tab', tab)
  window.history.replaceState(window.history.state, '', url)
})

/** 外链统一在新标签页打开（ZButton 渲染为 <button>，不能直接带 href） */
const openExternal = (url: string) => {
  window.open(url, '_blank', 'noopener,noreferrer')
}

/** 仓库链接只显示「owner/repo」，完整地址留在 href 与 title 里，避免长 URL 撑破卡片 */
const repoLabel = (repository: string) => repository.replace(/^https?:\/\/(www\.)?github\.com\//, '').replace(/\/+$/, '')

/** 工具所在域名：点开前就知道会跳到哪里；地址不合法时返回空串，不显示 */
const hostLabel = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}
</script>

<template>
  <DefaultLayout :title="`工具 - ${siteConfig.blogName}`" :description="`${siteConfig.blogName} 收录的常用工具、AI 工具与二游工具`">
    <div class="tools-page">
      <header class="tools-hero">
        <span class="tools-hero-en" aria-hidden="true">TOOLS</span>
        <h1>工具</h1>
        <p>自己常用、也值得分享出去的网页工具，点开即用。</p>
      </header>

      <div class="tools-tabs" role="tablist" aria-label="工具分类">
        <button
          v-for="(category, index) in toolCategories"
          :id="`tools-tab-${category.key}`"
          :key="category.key"
          :ref="(element) => setTabRef(element, index)"
          type="button"
          role="tab"
          class="tools-tab"
          :class="{ active: activeTab === category.key }"
          :aria-selected="activeTab === category.key"
          :aria-controls="`tools-panel-${category.key}`"
          :tabindex="activeTab === category.key ? 0 : -1"
          @click="selectTab(category.key)"
          @keydown="onTabKeydown($event, index)"
        >
          <span class="tools-tab-label">{{ category.title }}</span>
          <span class="bg" aria-hidden="true"></span>
        </button>
      </div>

      <section
        v-for="category in toolCategories"
        v-show="activeTab === category.key"
        :id="`tools-panel-${category.key}`"
        :key="category.key"
        class="tools-section"
        role="tabpanel"
        :aria-labelledby="`tools-tab-${category.key}`"
        :tabindex="activeTab === category.key ? 0 : -1"
      >
        <header class="tools-section-head">
          <h2 class="tools-section-title">
            <span class="tools-section-mark" aria-hidden="true">//</span>{{ category.title }}
          </h2>
          <p class="tools-section-desc">{{ category.description }}</p>
        </header>

        <div v-if="getToolsByCategory(category.key).length" class="tools-grid">
          <article v-for="tool in getToolsByCategory(category.key)" :key="tool.id" class="tool-card">
            <header class="tool-head">
              <span class="tool-icon">
                <img
                  :src="withBase(tool.icon)"
                  :alt="`${tool.name} 图标`"
                  :class="{ 'tool-icon--pixel': tool.iconPixel }"
                  loading="lazy"
                  decoding="async"
                />
              </span>
              <div class="tool-heading">
                <h3 class="tool-title">{{ tool.name }}</h3>
                <span v-if="hostLabel(tool.url)" class="tool-host">{{ hostLabel(tool.url) }}</span>
              </div>
            </header>

            <p class="tool-desc">{{ tool.description }}</p>

            <ul class="tool-meta" aria-label="工具信息">
              <li>
                <ZTag size="small" class="tool-tag">
                  <span class="tool-tag-key">作者</span>
                  <ZLink
                    v-if="tool.author && tool.authorUrl"
                    :href="tool.authorUrl"
                    type="physical"
                    class="tool-author"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ tool.author }}</ZLink>
                  <span v-else class="tool-tag-value">待补充</span>
                </ZTag>
              </li>
              <li>
                <ZTag size="small" class="tool-tag">
                  <span class="tool-tag-key">仓库</span>
                  <ZLink
                    v-if="tool.repository"
                    :href="tool.repository"
                    class="tool-author"
                    target="_blank"
                    rel="noopener noreferrer"
                    :title="tool.repository"
                  >{{ repoLabel(tool.repository) }}</ZLink>
                  <span v-else class="tool-tag-value">{{ tool.closedSource ? '未开源' : '待补充' }}</span>
                </ZTag>
              </li>
              <li>
                <ZTag size="small" class="tool-tag">
                  <span class="tool-tag-key">协议</span>
                  <span v-if="tool.license" class="tool-tag-value">{{ tool.license }}</span>
                  <span v-else class="tool-tag-value">{{ tool.closedSource ? '闭源' : '待补充' }}</span>
                </ZTag>
              </li>
            </ul>

            <footer class="tool-actions">
              <ZButton type="physical" size="large" class="tool-visit" @click="openExternal(tool.url)">
                打开工具
                <ZIcon name="arrow-right" class="tool-action-icon" />
              </ZButton>
              <ZLink
                v-if="tool.repository"
                :href="tool.repository"
                class="tool-repo"
                target="_blank"
                rel="noopener noreferrer"
              >
                查看源码
                <ZIcon name="arrow-right" class="tool-action-icon" />
              </ZLink>
            </footer>
          </article>
        </div>

        <div v-else class="tools-empty" role="status">
          <span class="tools-empty-slot" aria-hidden="true"></span>
          <div class="tools-empty-copy">
            <p class="tools-empty-title">{{ category.emptyTitle }}</p>
            <p class="tools-empty-desc">{{ category.emptyDescription }}</p>
          </div>
        </div>
      </section>
    </div>
  </DefaultLayout>
</template>

<style lang="less">
/* 工具页样式独立成文件；由本页按入口方式引入，避免改动公共的 components.less */
@import '../../src/styles/tools.less';
</style>
