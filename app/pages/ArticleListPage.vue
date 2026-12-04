<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import ArticleGrid from '../components/ArticleGrid.vue'
import CategoryBoard from '../components/CategoryBoard.vue'
import { articleIndex } from '../lib/content'
import { articleCategories, siteCategories } from '../lib/categories'
import { syncViewCounts } from '../lib/views'
import { siteConfig } from '../../src/config/site'

const route = useRoute()
const router = useRouter()

// 查询参数只存在于客户端：预渲染阶段固定渲染「全部」，挂载后再按 ?category= 过滤，
// 否则 SSG 输出与带参 URL 的 hydration 会不一致。
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
  void syncViewCounts(articleIndex.map((article) => article.meta.id))
})

const activeCategory = computed(() => {
  if (!mounted.value) return '全部'
  const raw = route.query.category
  const value = (Array.isArray(raw) ? raw[0] : raw) ?? ''
  return value.toString().trim() || '全部'
})

const filteredArticles = computed(() =>
  activeCategory.value === '全部'
    ? articleIndex
    : articleIndex.filter((article) => articleCategories(article.meta).includes(activeCategory.value)),
)

function selectCategory(category: string) {
  void router.push({
    path: '/article/',
    query: category === '全部' ? {} : { category },
  })
}
</script>

<template>
  <DefaultLayout :title="`文章 - ${siteConfig.blogName}`" :description="siteConfig.description">
    <div class="relative my-8 mx-auto max-w-[90%] min-h-[100vh]">
      <CategoryBoard
        :categories="siteCategories"
        :total="articleIndex.length"
        :active="activeCategory"
        @select="selectCategory"
      />

      <p v-if="activeCategory !== '全部'" class="category-result">
        <span>分类 <strong>{{ activeCategory }}</strong> · {{ filteredArticles.length }} 篇</span>
        <RouterLink to="/article/">清除筛选</RouterLink>
      </p>

      <ArticleGrid v-if="filteredArticles.length" :key="activeCategory" :articles="filteredArticles" />

      <div v-else class="category-empty">
        <span aria-hidden="true">//</span>
        该分类下还没有文章。
      </div>
    </div>
  </DefaultLayout>
</template>
