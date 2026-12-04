<script setup lang="ts">
import { computed, onMounted, provide } from 'vue'
import { commentsKey, useComments } from '../../composables/useComments'
import { siteConfig, withBase } from '../../../src/config/site'
import CommentForm from './CommentForm.vue'
import CommentItem from './CommentItem.vue'

const props = defineProps<{
  articleId: number
  articleTitle: string
}>()

const controller = useComments({
  slug: 'article-' + props.articleId,
  title: props.articleTitle,
  url: siteConfig.site + withBase('/article/' + props.articleId + '/'),
})

provide(commentsKey, controller)

const { comments, total, page, pages, sort, loading, refreshing, error, notice, unsupported } = controller

const pageList = computed(() => {
  const count = pages.value
  if (!count) return []
  const current = page.value
  const size = 5
  let start = Math.max(1, current - Math.floor(size / 2))
  const end = Math.min(count, start + size - 1)
  start = Math.max(1, end - size + 1)
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
})

function goTo(nextPage: number) {
  if (loading.value || refreshing.value) return
  if (nextPage < 1 || nextPage > pages.value || nextPage === page.value) return
  void controller.load(nextPage)
  const anchor = document.getElementById('comments')
  if (anchor) anchor.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

onMounted(() => {
  void controller.init()
})
</script>

<template>
  <section id="comments" class="comment-section" aria-labelledby="comments-title">
    <header class="comment-section__head">
      <div class="comment-section__title">
        <span class="comment-kicker"><span aria-hidden="true">//</span> COMMENTS</span>
        <h2 id="comments-title">评论区 <span class="comment-total" :aria-label="'共 ' + total + ' 条评论'">{{ total }}</span></h2>
      </div>

      <div class="comment-sort" role="group" aria-label="评论排序">
        <button
          type="button"
          :class="{ 'is-active': sort === 'new' }"
          :aria-pressed="sort === 'new'"
          @click="controller.setSort('new')"
        >最新</button>
        <button
          type="button"
          :class="{ 'is-active': sort === 'hot' }"
          :aria-pressed="sort === 'hot'"
          @click="controller.setSort('hot')"
        >最热</button>
      </div>
    </header>

    <p class="comment-section__lead">说点什么，让这段记录有回声。支持 Markdown 语法与表情，提交后即时展示<span v-if="controller.requireReview.value">（当前开启审核）</span>。</p>

    <div v-if="unsupported" class="comment-offline">
      <span class="comment-offline__mark" aria-hidden="true">// OFFLINE</span>
      <p>评论服务尚未接入。部署 Cloudflare Worker 后，在 <code>public/comments-config.json</code> 填入 API 地址即可。</p>
    </div>

    <template v-else>
      <CommentForm />

      <p v-if="notice" class="comment-notice" :class="'comment-notice--' + notice.type" role="status">
        {{ notice.text }}
      </p>

      <div v-if="loading" class="comment-skeleton" aria-hidden="true">
        <div v-for="index in 3" :key="index" class="comment-skeleton__row">
          <span class="comment-skeleton__avatar"></span>
          <span class="comment-skeleton__body">
            <i></i><i></i><i></i>
          </span>
        </div>
      </div>

      <div v-else-if="error" class="comment-error" role="alert">
        <span class="comment-error__mark" aria-hidden="true">// ERROR</span>
        <p>{{ error }}</p>
        <button class="comment-btn comment-btn--ghost" type="button" @click="controller.load(page)">重新加载</button>
      </div>

      <div v-else-if="!comments.length" class="comment-empty">
        <span class="comment-empty__mark" aria-hidden="true">//</span>
        <p class="comment-empty__title">还没有评论</p>
        <p class="comment-empty__text">抢占第一层楼，留下你的痕迹。</p>
      </div>

      <div v-else class="comment-list" :class="{ 'is-refreshing': refreshing }">
        <CommentItem v-for="comment in comments" :key="comment.id" :comment="comment" />
      </div>

      <nav v-if="pages > 1" class="comment-pager" aria-label="评论分页">
        <button
          type="button"
          class="comment-pager__step"
          :disabled="page <= 1 || refreshing"
          @click="goTo(page - 1)"
        >上一页</button>

        <button
          v-for="item in pageList"
          :key="item"
          type="button"
          class="comment-pager__num"
          :class="{ 'is-active': item === page }"
          :aria-current="item === page ? 'page' : undefined"
          :disabled="refreshing"
          @click="goTo(item)"
        >{{ item }}</button>

        <button
          type="button"
          class="comment-pager__step"
          :disabled="page >= pages || refreshing"
          @click="goTo(page + 1)"
        >下一页</button>
      </nav>

      <p class="comment-section__foot"><span aria-hidden="true">//</span> 评论数据存储于 Cloudflare D1 · 请友善发言</p>
    </template>
  </section>
</template>
