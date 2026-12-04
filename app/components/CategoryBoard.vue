<script setup lang="ts">
import { ref } from 'vue'
import type { CategoryItem } from '../lib/categories'

defineProps<{
  categories: CategoryItem[]
  total: number
  active: string
}>()

const emit = defineEmits<{
  (event: 'select', category: string): void
}>()

const open = ref(false)
const panelId = 'category-board-panel'
</script>

<template>
  <section class="category-board" :class="{ 'is-open': open }" aria-labelledby="category-board-title">
    <header class="category-board__head">
      <div class="category-board__title">
        <span class="category-board__kicker"><span aria-hidden="true">//</span> CATEGORIES</span>
        <h2 id="category-board-title">文章分类 <span class="category-board__total">{{ total }}</span></h2>
      </div>

      <div class="category-board__meta">
        <span class="category-board__current">{{ active }}</span>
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
      </div>
    </header>

    <div
      :id="panelId"
      class="category-collapse"
      :class="{ 'is-open': open }"
      :inert="!open"
      :aria-hidden="!open"
    >
      <div class="category-collapse__inner">
        <p class="category-board__lead">按主题归档，选一类只看这一类。</p>
        <div class="category-board__list" role="group" aria-label="文章分类筛选">
          <button
            type="button"
            class="category-chip"
            :class="{ 'is-active': active === '全部' }"
            :aria-pressed="active === '全部'"
            @click="emit('select', '全部')"
          >全部 <em>{{ total }}</em></button>
          <button
            v-for="item in categories"
            :key="item.name"
            type="button"
            class="category-chip"
            :class="{ 'is-active': active === item.name, 'is-empty': item.count === 0 }"
            :aria-pressed="active === item.name"
            @click="emit('select', item.name)"
          >{{ item.name }} <em>{{ item.count }}</em></button>
        </div>
      </div>
    </div>
  </section>
</template>
