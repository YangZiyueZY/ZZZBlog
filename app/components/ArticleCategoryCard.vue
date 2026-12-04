<script setup lang="ts">
import { computed, ref } from 'vue'
import { articleCategoryItems, type CategoryItem } from '../lib/categories'

/**
 * 当前文章的分类：来自 frontmatter 的 categories（Pages CMS「分类」字段），
 * 文章写了几个就显示几个；不读全站分类清单，也不再依赖 src/config/site.ts 的写死列表。
 */
const props = defineProps<{
  categories: string[]
}>()

const open = ref(false)
const panelId = 'article-category-panel'
const items = computed<CategoryItem[]>(() => articleCategoryItems(props.categories))
const summary = computed(() => items.value.map((item) => item.name).join(' / '))
</script>

<template>
  <section class="article-category-card" :class="{ 'is-open': open }" aria-labelledby="article-category-title">
    <header class="article-category-card__head">
      <span class="article-category-card__kicker"><span aria-hidden="true">//</span> CATEGORIES</span>
      <h2 id="article-category-title">文章分类</h2>
      <span v-if="summary" class="article-category-card__current">{{ summary }}</span>
      <button
        class="category-toggle"
        type="button"
        :aria-expanded="open"
        :aria-controls="panelId"
        @click="open = !open"
      >
        {{ open ? '收起' : '展开' }}
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </header>

    <div
      :id="panelId"
      class="category-collapse"
      :class="{ 'is-open': open }"
      :inert="!open"
      :aria-hidden="!open"
    >
      <div class="category-collapse__inner">
        <p class="article-category-lead">本文归入以下分类，点击可查看同分类的其它文章。</p>
        <div class="article-category-chips">
          <RouterLink
            v-for="item in items"
            :key="item.name"
            :to="{ path: '/article/', query: { category: item.name } }"
            class="article-category-chip"
            :class="{ 'is-empty': item.count === 0 }"
          ><span>{{ item.name }}</span> <em>{{ item.count }}</em></RouterLink>
        </div>
        <RouterLink to="/article/" class="article-category-all">全部文章 ↗</RouterLink>
      </div>
    </div>
  </section>
</template>
