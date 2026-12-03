<script setup lang="ts">
// The title block every administrator page opens with: the page's h1, one line on
// what it shows, and an optional slot for figures or actions pinned to its right edge.
defineProps<{ title: string, description?: string }>()
</script>

<template>
  <div class="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
    <div class="flex min-w-0 flex-col gap-1">
      <h1 class="text-2xl font-semibold tracking-tight text-highlighted">
        {{ title }}
      </h1>
      <p
        v-if="description"
        class="max-w-prose text-sm text-muted"
      >
        {{ description }}
      </p>
    </div>
    <div
      v-if="$slots.default"
      class="flex shrink-0 items-center gap-3"
    >
      <slot />
    </div>
  </div>
</template>
