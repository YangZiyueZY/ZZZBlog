<script setup lang="ts">
/**
 * 游戏卡里的小图标集：信息 chip 的前导图标 + 按钮里的播放 / 代码图标。
 * 组件库的 material_symbols 是码位子集（没有 grid / monitor / users / play / code），
 * 所以这几个用内联 SVG 画，尺寸随 currentColor，跟着文字颜色走。
 */
defineProps<{ name: 'grid' | 'monitor' | 'users' | 'play' | 'code' | 'chevron' }>()
</script>

<template>
  <svg
    class="gf-icon"
    :class="`gf-icon--${name}`"
    viewBox="0 0 16 16"
    width="12"
    height="12"
    aria-hidden="true"
    focusable="false"
  >
    <g v-if="name === 'grid'" fill="currentColor">
      <circle cx="3" cy="3" r="1.25" />
      <circle cx="8" cy="3" r="1.25" />
      <circle cx="13" cy="3" r="1.25" />
      <circle cx="3" cy="8" r="1.25" />
      <circle cx="8" cy="8" r="1.25" />
      <circle cx="13" cy="8" r="1.25" />
      <circle cx="3" cy="13" r="1.25" />
      <circle cx="8" cy="13" r="1.25" />
      <circle cx="13" cy="13" r="1.25" />
    </g>
    <g v-else-if="name === 'monitor'" fill="none" stroke="currentColor" stroke-width="1.4">
      <rect x="2" y="3" width="12" height="8" rx="1.3" />
      <path d="M6 13h4M8 11v2" stroke-linecap="round" />
    </g>
    <g v-else-if="name === 'users'" fill="none" stroke="currentColor" stroke-width="1.4">
      <circle cx="6" cy="6" r="2.2" />
      <path d="M2.4 13.2c0-2 1.6-3.4 3.6-3.4s3.6 1.4 3.6 3.4" stroke-linecap="round" />
      <path d="M10.7 4.3a2.2 2.2 0 0 1 0 3.4M12.3 13.2c0-1.6-.6-2.7-1.6-3.2" stroke-linecap="round" />
    </g>
    <path v-else-if="name === 'play'" d="M5.2 3.4 12.2 8l-7 4.6z" fill="currentColor" />
    <path
      v-else-if="name === 'code'"
      d="m5.8 4.8-3 3.2 3 3.2M10.2 4.8l3 3.2-3 3.2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path
      v-else
      d="m6.5 3.8 4.2 4.2-4.2 4.2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>
