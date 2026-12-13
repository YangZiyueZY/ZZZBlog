<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * Cos 画廊自绘视频播放器（不用浏览器默认 controls）。
 *
 * - mp4 直接给 <video>；m3u8 优先原生 HLS（Safari），其它浏览器懒加载 hls.js；
 * - 自绘控制条：播放/暂停、进度拖拽、时间、音量/静音、全屏；
 * - 键盘：Space 播放/暂停、←/→ ±5s、M 静音、F 全屏（事件不冒泡，避免触发灯箱翻页）；
 * - 播放中 2.6s 无操作自动隐藏控制条，移动/聚焦/暂停时恢复；
 * - 直链为空 / HLS 失败时回退到封面 + 提示，不抛错。
 */
const props = defineProps<{
  src: string
  poster: string
  title?: string
  /** 上游给的整数秒，元数据没回来前先用它显示总时长 */
  duration?: number
  width?: number | null
  height?: number | null
}>()

interface HlsLike {
  destroy(): void
  loadSource(url: string): void
  attachMedia(el: HTMLVideoElement): void
  on(event: string, handler: (event: string, data?: { fatal?: boolean }) => void): void
}

const rootRef = ref<HTMLElement | null>(null)
const videoEl = ref<HTMLVideoElement | null>(null)

const playing = ref(false)
const loading = ref(true)
const error = ref('')
const currentTime = ref(0)
const durationValue = ref(0)
const bufferedRatio = ref(0)
const volume = ref(1)
const muted = ref(false)
const fullscreen = ref(false)
const controlsVisible = ref(true)
const scrubbing = ref(false)
const volumeDragging = ref(false)

const progress = computed(() => {
  const total = durationValue.value
  if (!total || !Number.isFinite(total)) return 0
  return Math.min(1, Math.max(0, currentTime.value / total))
})
const progressPercent = computed(() => (progress.value * 100).toFixed(2) + '%')
const bufferedPercent = computed(() => (bufferedRatio.value * 100).toFixed(2) + '%')
const volumePercent = computed(() => ((muted.value ? 0 : volume.value) * 100).toFixed(2) + '%')
const isHls = computed(() => /\.m3u8(?:$|\?)/i.test(props.src))

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0:00'
  const total = Math.floor(value)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const mm = hours ? String(minutes).padStart(2, '0') : String(minutes)
  const ss = String(seconds).padStart(2, '0')
  return hours ? hours + ':' + mm + ':' + ss : mm + ':' + ss
}

const timeLabel = computed(() => formatTime(currentTime.value) + ' / ' + formatTime(durationValue.value || props.duration || 0))

/* ===== 控制条自动隐藏 ===== */
let hideTimer: number | undefined
function showControls() {
  controlsVisible.value = true
  if (hideTimer) window.clearTimeout(hideTimer)
  if (!playing.value) return
  hideTimer = window.setTimeout(() => {
    if (playing.value && !scrubbing.value && !volumeDragging.value) controlsVisible.value = false
  }, 2600)
}

/* ===== HLS / 视频源 ===== */
let hls: HlsLike | null = null
let sourceToken = 0

function destroyHls() {
  if (hls) {
    hls.destroy()
    hls = null
  }
}

async function attachSource() {
  const el = videoEl.value
  const token = ++sourceToken
  destroyHls()
  error.value = ''
  loading.value = true
  currentTime.value = 0
  durationValue.value = props.duration ?? 0
  bufferedRatio.value = 0
  if (!el) return
  el.removeAttribute('src')
  el.load()
  if (!props.src) {
    loading.value = false
    error.value = '视频直链暂不可用'
    return
  }
  if (!isHls.value) {
    el.src = props.src
    return
  }
  if (el.canPlayType('application/vnd.apple.mpegurl')) {
    el.src = props.src
    return
  }
  try {
    const { default: Hls } = await import('hls.js')
    if (token !== sourceToken || !videoEl.value) return
    if (!Hls.isSupported()) {
      loading.value = false
      error.value = '当前浏览器不支持 HLS 播放'
      return
    }
    const instance = new Hls() as unknown as HlsLike
    instance.on('hlsError', (_event, data) => {
      if (!data || !data.fatal) return
      loading.value = false
      playing.value = false
      error.value = '视频加载失败，可打开原帖观看'
    })
    instance.loadSource(props.src)
    instance.attachMedia(videoEl.value)
    hls = instance
  } catch {
    if (token !== sourceToken) return
    loading.value = false
    error.value = '视频加载失败，可打开原帖观看'
  }
}

watch(() => props.src, () => { void attachSource() })

/* ===== 播放控制 ===== */
function togglePlay() {
  const el = videoEl.value
  if (!el || error.value) return
  if (el.paused) {
    // 自动播放被浏览器拦截时只保持暂停，不进入错误态：再点一次即可播放
    void el.play().catch(() => {
      playing.value = false
      loading.value = false
      showControls()
    })
  } else {
    el.pause()
  }
  showControls()
}

function seekBy(delta: number) {
  const el = videoEl.value
  if (!el || !Number.isFinite(el.duration)) return
  el.currentTime = Math.min(Math.max(0, el.currentTime + delta), el.duration)
  showControls()
}

function toggleMute() {
  const el = videoEl.value
  if (!el) return
  el.muted = !el.muted
  muted.value = el.muted
  showControls()
}

async function toggleFullscreen() {
  const root = rootRef.value
  if (!root) return
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await root.requestFullscreen()
  } catch {
    // 权限 / 环境不支持：保持内嵌播放
  }
}

/* ===== 进度拖拽 ===== */
function ratioOf(event: PointerEvent, element: HTMLElement): number {
  const rect = element.getBoundingClientRect()
  if (!rect.width) return 0
  return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
}

function setProgress(event: PointerEvent) {
  const el = videoEl.value
  const bar = event.currentTarget as HTMLElement
  if (!el || !Number.isFinite(el.duration) || !el.duration) return
  const ratio = ratioOf(event, bar)
  currentTime.value = ratio * el.duration
  el.currentTime = currentTime.value
}

function startScrub(event: PointerEvent) {
  const bar = event.currentTarget as HTMLElement
  scrubbing.value = true
  setProgress(event)
  // 用 bar 做比例基准，移动事件挂在 document 上，拖出控制条也能继续 seek
  const onMove = (moveEvent: PointerEvent) => {
    const el = videoEl.value
    if (!el || !el.duration) return
    const rect = bar.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (moveEvent.clientX - rect.left) / rect.width))
    currentTime.value = ratio * el.duration
    el.currentTime = currentTime.value
  }
  const up = () => {
    scrubbing.value = false
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', up)
    showControls()
  }
  document.addEventListener('pointermove', onMove)
  document.addEventListener('pointerup', up)
}

/* ===== 音量拖拽 ===== */
function setVolume(event: PointerEvent) {
  const el = videoEl.value
  const bar = event.currentTarget as HTMLElement
  if (!el) return
  const ratio = ratioOf(event, bar)
  el.volume = ratio
  el.muted = ratio === 0
  volume.value = ratio
  muted.value = el.muted
}

function startVolume(event: PointerEvent) {
  volumeDragging.value = true
  setVolume(event)
  const bar = event.currentTarget as HTMLElement
  const onMove = (moveEvent: PointerEvent) => {
    const el = videoEl.value
    if (!el) return
    const rect = bar.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (moveEvent.clientX - rect.left) / rect.width))
    el.volume = ratio
    el.muted = ratio === 0
    volume.value = ratio
    muted.value = el.muted
  }
  const up = () => {
    volumeDragging.value = false
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', up)
  }
  document.addEventListener('pointermove', onMove)
  document.addEventListener('pointerup', up)
}

/* ===== 视频事件 ===== */
function onLoadedMetadata() {
  const el = videoEl.value
  if (!el) return
  durationValue.value = Number.isFinite(el.duration) ? el.duration : (props.duration ?? 0)
  loading.value = false
}

function onTimeUpdate() {
  const el = videoEl.value
  if (!el) return
  currentTime.value = el.currentTime
  if (Number.isFinite(el.duration)) durationValue.value = el.duration
}

function onProgress() {
  const el = videoEl.value
  if (!el || !el.buffered.length || !el.duration) return
  let end = 0
  for (let index = 0; index < el.buffered.length; index += 1) {
    if (el.buffered.start(index) <= el.currentTime + 0.5) end = el.buffered.end(index)
  }
  bufferedRatio.value = Math.min(1, end / el.duration)
}

function onVolumeChange() {
  const el = videoEl.value
  if (!el) return
  volume.value = el.volume
  muted.value = el.muted
}

function onVideoError() {
  loading.value = false
  playing.value = false
  error.value = '视频加载失败，可打开原帖观看'
}

/* ===== 全屏状态 ===== */
function onFullscreenChange() {
  fullscreen.value = document.fullscreenElement === rootRef.value
}

/* ===== 键盘 ===== */
function onKeydown(event: KeyboardEvent) {
  const key = event.key
  if (key === ' ' || key === 'Spacebar' || key === 'Enter') {
    event.preventDefault()
    event.stopPropagation()
    togglePlay()
    return
  }
  if (key === 'ArrowLeft') {
    event.preventDefault()
    event.stopPropagation()
    seekBy(-5)
    return
  }
  if (key === 'ArrowRight') {
    event.preventDefault()
    event.stopPropagation()
    seekBy(5)
    return
  }
  if (key === 'm' || key === 'M') {
    event.preventDefault()
    toggleMute()
    return
  }
  if (key === 'f' || key === 'F') {
    event.preventDefault()
    void toggleFullscreen()
  }
}

onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange)
  void nextTick(() => { void attachSource() })
})

onBeforeUnmount(() => {
  sourceToken += 1
  destroyHls()
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (hideTimer) window.clearTimeout(hideTimer)
})
</script>

<template>
  <div
    ref="rootRef"
    class="cos-vp"
    :class="{ 'is-playing': playing, 'is-fullscreen': fullscreen, 'is-hidden-controls': !controlsVisible }"
    tabindex="0"
    :aria-label="title ? '视频播放器：' + title : '视频播放器'"
    @pointermove="showControls"
    @pointerdown="showControls"
    @focusin="showControls"
    @keydown="onKeydown"
  >
    <video
      ref="videoEl"
      class="cos-vp-video"
      :poster="poster"
      playsinline
      preload="metadata"
      @click="togglePlay"
      @loadedmetadata="onLoadedMetadata"
      @timeupdate="onTimeUpdate"
      @progress="onProgress"
      @waiting="loading = true"
      @playing="playing = true; loading = false; showControls()"
      @pause="playing = false; showControls()"
      @ended="playing = false; showControls()"
      @volumechange="onVolumeChange"
      @error="onVideoError"
    ></video>

    <div v-if="loading && !error" class="cos-vp-buffering" role="status" aria-live="polite">
      <span class="cover-loading-anim" aria-hidden="true"></span>
      <span>缓冲中…</span>
    </div>

    <div v-if="error" class="cos-vp-error" role="alert">
      <p>{{ error }}</p>
      <p class="cos-vp-error-hint">可点灯箱底部「原帖」去站内观看</p>
    </div>

    <button
      v-else-if="!playing"
      class="cos-vp-center"
      type="button"
      aria-label="播放"
      @click.stop="togglePlay"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.5 5.5v13l10-6.5-10-6.5Z" /></svg>
    </button>

    <div class="cos-vp-controls" :class="{ 'is-visible': controlsVisible }" @click.stop>
      <button class="cos-vp-btn" type="button" :aria-label="playing ? '暂停' : '播放'" @click="togglePlay">
        <svg v-if="playing" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 5h3.4v14H7.5V5Zm5.6 0h3.4v14h-3.4V5Z" /></svg>
        <svg v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.5 5.5v13l10-6.5-10-6.5Z" /></svg>
      </button>

      <span class="cos-vp-time">{{ timeLabel }}</span>

      <div
        class="cos-vp-progress"
        role="slider"
        tabindex="0"
        :aria-valuemin="0"
        :aria-valuemax="Math.round(durationValue || props.duration || 0)"
        :aria-valuenow="Math.round(currentTime)"
        :aria-label="'播放进度，共 ' + formatTime(durationValue || props.duration || 0)"
        @pointerdown="startScrub"
      >
        <span class="cos-vp-progress-track" aria-hidden="true">
          <span class="cos-vp-progress-buffered" :style="{ width: bufferedPercent }"></span>
          <span class="cos-vp-progress-fill" :style="{ width: progressPercent }"></span>
          <span class="cos-vp-progress-thumb" :style="{ left: progressPercent }"></span>
        </span>
      </div>

      <div class="cos-vp-volume">
        <button class="cos-vp-btn" type="button" :aria-label="muted || volume === 0 ? '取消静音' : '静音'" @click="toggleMute">
          <svg v-if="muted || volume === 0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 9.5h3.5L12 5.8v12.4l-4.5-3.7H4V9.5Z" />
            <path d="m16 9 5 6" />
            <path d="m21 9-5 6" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 9.5h3.5L12 5.8v12.4l-4.5-3.7H4V9.5Z" />
            <path d="M15.5 9.2a4 4 0 0 1 0 5.6" />
            <path d="M18 6.8a7.5 7.5 0 0 1 0 10.4" />
          </svg>
        </button>
        <div
          class="cos-vp-volume-bar"
          role="slider"
          tabindex="0"
          :aria-valuemin="0"
          :aria-valuemax="100"
          :aria-valuenow="Math.round((muted ? 0 : volume) * 100)"
          aria-label="音量"
          @pointerdown="startVolume"
        >
          <span class="cos-vp-volume-track" aria-hidden="true">
            <span class="cos-vp-volume-fill" :style="{ width: volumePercent }"></span>
          </span>
        </div>
      </div>

      <button class="cos-vp-btn" type="button" :aria-label="fullscreen ? '退出全屏' : '全屏'" @click="toggleFullscreen">
        <svg v-if="fullscreen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 4v5H4" />
          <path d="M15 4v5h5" />
          <path d="M9 20v-5H4" />
          <path d="M15 20v-5h5" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 9V4h5" />
          <path d="M20 9V4h-5" />
          <path d="M4 15v5h5" />
          <path d="M20 15v5h-5" />
        </svg>
      </button>
    </div>
  </div>
</template>
