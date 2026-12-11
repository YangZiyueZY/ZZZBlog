<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { thumbUrl } from '../../lib/cosgallery'
import {
  cosFavoriteCount,
  cosFavoriteReady,
  listCosFavorites,
  loadCosFavorites,
  removeCosFavorite,
} from '../../lib/cosFavorites'
import type { CosFavoriteRecord } from '../../lib/cosFavorites'
import { downloadCosImage } from '../../lib/cosDownload'
import { showCosToast } from '../../lib/cosToast'

/**
 * 「我的收藏」视图（Cos 画廊内的第二个视图，不是独立路由）。
 *
 * 数据全部来自 IndexedDB（lib/cosFavorites.ts），没有网络请求：
 *   - 挂载时读盘一次（loadCosFavorites 幂等），之后靠 watch(cosFavoriteCount) 跟随
 *     任何来源的变化（卡片 / 灯箱 / 本页取消收藏 / 别的标签页写入）自动重列；
 *   - 顺序永远与 listCosFavorites() 一致（按收藏时间倒序），灯箱下标直接复用这个顺序，
 *     父组件打开时用同一个函数重建 items，两边不会错位；
 *   - 卡片 3:4 缩略图 + hover / focus-within 浮出图标操作（取消收藏 / 下载 / 原帖），
 *     点图块 emit open({ index }) 交给父组件开灯箱。
 */
const props = defineProps<{
  /** provider.id → 展示名（米游社 / 森空岛 / 库街区），meta 还没回来时缺省，回退到 id */
  providerNames: Record<string, string>
}>()

const emit = defineEmits<{
  (event: 'open', payload: { index: number }): void
  (event: 'switch-gallery'): void
}>()

const records = ref<CosFavoriteRecord[]>([])
/** 首次读盘完成前显示骨架（SSR / 隐私模式下会立刻置 true，不留白屏） */
const loading = ref(true)
/** 缩略图加载失败：按 url 记录，失败时换成斜纹占位 */
const broken = ref<Record<string, boolean>>({})

const total = computed(() => records.value.length)

function refresh() {
  records.value = listCosFavorites()
  loading.value = false
}

onMounted(() => {
  // loadCosFavorites 幂等且内部已静默降级，这里再兜一层 catch
  void loadCosFavorites()
    .catch(() => {})
    .finally(() => {
      refresh()
    })
})

/** 收藏数一变就重列：取消收藏 / 灯箱里取消 / 其它标签页写入都能立刻反映 */
watch(cosFavoriteCount, refresh)
/** 首次 ready（SSR 下直接 true）：把骨架收掉 */
watch(cosFavoriteReady, () => {
  if (cosFavoriteReady.value) refresh()
})

function providerLabel(record: CosFavoriteRecord): string {
  const name = props.providerNames[record.provider]
  return name && name.trim() ? name : record.provider
}

function markBroken(url: string) {
  broken.value = { ...broken.value, [url]: true }
}

function openAt(index: number) {
  emit('open', { index })
}

/** 图块当按钮用：Enter / Space 开灯箱（内层操作按钮自己处理键盘，不冒泡到图块） */
function onThumbKeydown(event: KeyboardEvent, index: number) {
  if (event.target !== event.currentTarget) return
  if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return
  event.preventDefault()
  openAt(index)
}

async function onRemove(event: MouseEvent, record: CosFavoriteRecord) {
  event.stopPropagation()
  try {
    await removeCosFavorite(record.url)
    showCosToast('已取消收藏')
  } catch {
    showCosToast('取消收藏失败，请稍后再试', 'error')
  }
}

async function onDownload(event: MouseEvent, record: CosFavoriteRecord) {
  event.stopPropagation()
  try {
    await downloadCosImage(record.url, record.provider)
    showCosToast('已开始下载')
  } catch {
    showCosToast('下载失败，可点「原帖」去站内保存', 'error')
  }
}
</script>

<template>
  <section class="cos-favorites" aria-label="我的收藏">
    <header class="cos-favorites-head">
      <p class="cos-favorites-kicker">
        <span class="cos-favorites-mark" aria-hidden="true">//</span>
        我的收藏
        <span class="cos-favorites-count">· {{ total }} 张</span>
      </p>
      <button class="cos-favorites-switch" type="button" @click="emit('switch-gallery')">
        去画廊看看
      </button>
    </header>

    <div v-if="loading" class="cos-favorites-grid" aria-busy="true" aria-label="收藏加载中">
      <div v-for="index in 6" :key="index" class="cos-fav-skeleton">
        <div class="cos-fav-skeleton-cover"></div>
        <div class="cos-fav-skeleton-line"></div>
        <div class="cos-fav-skeleton-line cos-fav-skeleton-line--short"></div>
      </div>
    </div>

    <div v-else-if="!total" class="cos-fav-empty">
      <span class="cos-fav-empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 20.5 4.6 13.3a4.7 4.7 0 0 1 6.6-6.7l.8.8.8-.8a4.7 4.7 0 0 1 6.6 6.7Z" />
        </svg>
      </span>
      <p class="cos-fav-empty-title">还没有收藏</p>
      <p class="cos-fav-empty-desc">
        在画廊里把鼠标移到图块上，点 ♥ 就能把这张图收进这里；
        收藏只存在这台设备的浏览器里（IndexedDB），不需要账号、不上传服务端。
      </p>
      <button class="cos-fav-empty-btn" type="button" @click="emit('switch-gallery')">
        去画廊逛逛
      </button>
    </div>

    <div v-else class="cos-favorites-grid">
      <article v-for="(record, index) in records" :key="record.key" class="cos-fav-card">
        <div
          class="cos-fav-thumb"
          role="button"
          tabindex="0"
          :aria-label="`查看收藏的第 ${index + 1} / ${total} 张图`"
          @click="openAt(index)"
          @keydown="onThumbKeydown($event, index)"
        >
          <img
            v-if="!broken[record.url]"
            :src="thumbUrl(record.url, 640)"
            alt=""
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            @error="markBroken(record.url)"
          />
          <span v-else class="cos-fav-broken" aria-hidden="true">图加载失败</span>

          <span class="cos-fav-actions">
            <button
              type="button"
              class="cos-fav-act is-on"
              aria-label="取消收藏这张图"
              title="取消收藏"
              @click="onRemove($event, record)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 20.5 4.6 13.3a4.7 4.7 0 0 1 6.6-6.7l.8.8.8-.8a4.7 4.7 0 0 1 6.6 6.7Z"
                  fill="currentColor"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              class="cos-fav-act"
              aria-label="下载这张图"
              title="下载"
              @click="onDownload($event, record)"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 4v10" />
                <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
                <path d="M4.5 19.5h15" />
              </svg>
            </button>
            <a
              class="cos-fav-act"
              :href="record.post_url || undefined"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="打开原帖"
              title="原帖"
              @click.stop
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M14 4h6v6" />
                <path d="M20 4 11 13" />
                <path d="M18 14v5.5H4.5V6H10" />
              </svg>
            </a>
          </span>
        </div>

        <div class="cos-fav-body">
          <a
            class="cos-fav-title"
            :href="record.post_url || undefined"
            target="_blank"
            rel="noopener noreferrer"
            :title="record.title"
          >{{ record.title || '未命名作品' }}</a>
          <p class="cos-fav-meta" :title="`${record.author || '匿名'} · ${providerLabel(record)} · ${record.game}`">
            <span class="cos-fav-author">{{ record.author || '匿名' }}</span>
            <span class="cos-fav-sep" aria-hidden="true">·</span>
            <span class="cos-fav-provider">{{ providerLabel(record) }}</span>
            <template v-if="record.game">
              <span class="cos-fav-sep" aria-hidden="true">·</span>
              <span class="cos-fav-game">{{ record.game }}</span>
            </template>
          </p>
        </div>
      </article>
    </div>
  </section>
</template>
