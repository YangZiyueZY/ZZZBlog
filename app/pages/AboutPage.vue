<script setup lang="ts">
import DefaultLayout from '../layouts/DefaultLayout.vue'
import { aboutInfo } from '../../src/data/about'
import { siteConfig, withBase } from '../../src/config/site'

const friendGroup = aboutInfo.find((group) => group.title === '友链')
const friends = friendGroup?.item.flatMap((column) => column.item) ?? []
</script>

<template>
  <DefaultLayout :title="`更多 - ${siteConfig.blogName}`" :description="`${siteConfig.blogName} 的友链`">
    <div class="more-page">
      <header class="more-hero">
        <span class="more-hero-en" aria-hidden="true">MORE</span>
        <h1>更多</h1>
        <p>本站收录的友链；想交换友链，欢迎邮件联系。</p>
      </header>

      <section class="more-section" aria-labelledby="more-friends">
        <h2 id="more-friends"><span class="more-section-mark" aria-hidden="true">//</span> 友链</h2>
        <div class="more-grid card-backdrop">
          <a
            v-for="friend in friends"
            :key="friend.title"
            class="more-card"
            :href="friend.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span class="more-card-icon">
              <img :src="withBase(friend.icon ?? friend.url)" :alt="friend.title" loading="lazy" decoding="async" />
            </span>
            <span class="more-card-body">
              <strong>{{ friend.title }}</strong>
              <span>{{ friend.description }}</span>
            </span>
            <span class="more-card-arrow" aria-hidden="true">↗</span>
          </a>
        </div>
      </section>

    </div>
  </DefaultLayout>
</template>
