<script setup lang="ts">
// A page whose data could not be fetched: says so, and offers to fetch again.
defineProps<{ pending?: boolean }>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div role="alert" class="flex max-w-sm flex-col items-start gap-3" data-testid="unavailable-notice">
    <p class="text-sm text-default">
      <slot />
    </p>
    <button
      type="button"
      class="min-h-11 rounded-sm bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover disabled:bg-accent disabled:opacity-60 md:min-h-9"
      :disabled="pending"
      @click="emit('retry')"
    >
      {{ pending ? 'Trying again…' : 'Try again' }}
    </button>
  </div>
</template>
