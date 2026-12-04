<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { avatarTone, commentInitials } from '../../lib/comments'

const props = defineProps<{
  name: string
  src?: string | null
  isAdmin?: boolean
  small?: boolean
}>()

const failed = ref(false)
watch(
  () => props.src,
  () => {
    failed.value = false
  },
)

const initials = computed(() => commentInitials(props.name))
const tone = computed(() => avatarTone(props.name))
</script>

<template>
  <span
    class="comment-avatar"
    :class="['comment-avatar--tone-' + tone, { 'comment-avatar--small': small, 'comment-avatar--admin': isAdmin }]"
    aria-hidden="true"
  >
    <img
      v-if="src && !failed"
      :src="src"
      :alt="name + '的头像'"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <span v-else class="comment-avatar__text">{{ initials }}</span>
  </span>
</template>
