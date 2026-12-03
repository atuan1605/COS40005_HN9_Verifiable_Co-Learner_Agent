<script setup lang="ts">
// A boxed message on an administrator page. Errors are alerts; the other tones are status.
const props = withDefaults(defineProps<{ tone?: 'error' | 'warning' | 'info' }>(), { tone: 'info' })

const tones = {
  error: 'border-rose-200 bg-rose-50 text-rose-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  info: 'border-brand-200 bg-brand-50 text-brand-900',
} as const
const role = computed(() => props.tone === 'error' ? 'alert' : 'status')
</script>

<template>
  <div
    :role="role"
    class="rounded-md border px-3 py-2 text-sm"
    :class="tones[tone]"
  >
    <slot />
  </div>
</template>
