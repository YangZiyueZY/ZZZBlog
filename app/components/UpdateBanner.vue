<script setup lang="ts">
/**
 * 新版本提示条。
 *
 * 贴底悬浮（bottom toast），不贴顶：顶部被固定导航栏和文章页返回键占着，
 * 贴顶会把它们挡住，而这恰恰是用户最需要能点的两个元素。只在「检测到服务端
 * 版本号与本地构建不一致」时出现，点「立即刷新」触发清缓存 + 带版本号重载。
 * 具体逻辑全在 lib/version.ts。
 */
import { applyUpdate, dismissUpdate, isUpdating, pendingVersion } from '../lib/version'
</script>

<template>
  <Transition name="update-banner">
    <div v-if="pendingVersion" class="update-banner-root" role="status" aria-live="polite">
      <div class="update-banner">
        <span class="update-banner__tag">// 站点已更新</span>
        <p class="update-banner__text">
          检测到新版本
          <span class="update-banner__version">{{ pendingVersion }}</span>
          ，刷新后即可看到最新内容。
        </p>
        <div class="update-banner__actions">
          <button class="update-banner__apply" type="button" :disabled="isUpdating" @click="applyUpdate">
            {{ isUpdating ? '正在刷新…' : '立即刷新' }}
          </button>
          <button class="update-banner__dismiss" type="button" @click="dismissUpdate">稍后</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* 外层只管定位：贴底居中、不接管点击，避免遮住页面可交互区域 */
.update-banner-root {
  position: fixed;
  inset: auto 0 0 0;
  z-index: 70;
  display: flex;
  justify-content: center;
  padding: 0 1rem calc(1rem + env(safe-area-inset-bottom));
  pointer-events: none;
}

.update-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  width: max-content;
  max-width: min(92vw, 42rem);
  padding: 0.6rem 0.9rem;
  color: #fff;
  font-size: 0.8rem;
  line-height: 1.5;
  pointer-events: auto;
  background: rgba(10, 10, 10, 0.96);
  border: 1px solid rgba(241, 216, 1, 0.55);
  /* 与站内卡片一致的切角 */
  clip-path: polygon(0 0, calc(100% - 0.8rem) 0, 100% 0.8rem, 100% 100%, 0.8rem 100%, 0 100%);
  box-shadow: 0 0.6rem 2rem rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(6px);
}

.update-banner__tag {
  flex: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.7rem;
  letter-spacing: 0.08em;
  color: #f1d801;
  text-transform: uppercase;
}

.update-banner__text {
  flex: 1 1 auto;
  min-width: 0;
  color: rgba(255, 255, 255, 0.82);
}

.update-banner__version {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #fff;
}

.update-banner__actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.update-banner__apply {
  padding: 0.35rem 0.9rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: #000;
  cursor: pointer;
  background: #f1d801;
  border: 0;
  transition: background-color 0.15s ease;
}

.update-banner__apply:hover:not(:disabled) {
  background: #fff;
}

.update-banner__apply:disabled {
  cursor: default;
  opacity: 0.6;
}

.update-banner__dismiss {
  padding: 0.35rem 0.4rem;
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  background: none;
  border: 0;
  transition: color 0.15s ease;
}

.update-banner__dismiss:hover {
  color: #fff;
}

/* 入场 / 退场：从底部轻轻推上来 */
.update-banner-enter-active,
.update-banner-leave-active {
  transition: opacity 0.24s ease, transform 0.24s ease;
}

.update-banner-enter-from,
.update-banner-leave-to {
  opacity: 0;
  transform: translateY(0.75rem);
}

@media (prefers-reduced-motion: reduce) {
  .update-banner-enter-active,
  .update-banner-leave-active {
    transition: opacity 0.24s ease;
  }

  .update-banner-enter-from,
  .update-banner-leave-to {
    transform: none;
  }
}

@media (max-width: 767px) {
  .update-banner {
    width: 100%;
    max-width: none;
    padding: 0.55rem 0.75rem;
  }

  /* 窄屏：标签 + 按钮一行，说明文字换到下一行，避免挤成三行 */
  .update-banner__text {
    flex: 1 1 100%;
    order: 3;
    font-size: 0.75rem;
  }
}
</style>
