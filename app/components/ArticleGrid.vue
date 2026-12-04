<script setup lang="ts">
import { ref } from 'vue'
import ArticleCard from './ArticleCard.vue'
import { useMasonry } from '../composables/useMasonry'
import type { ArticleIndexItem } from '../lib/content'

defineProps<{
  articles: ArticleIndexItem[]
}>()

const gridRef = ref<HTMLElement>()
useMasonry(gridRef)
</script>

<template>
  <div ref="gridRef" class="article-grid" data-masonry>
    <ArticleCard v-for="(article, idx) in articles" :key="article.meta.id" :article="article" :index="idx" />
  </div>
</template>
