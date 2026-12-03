<script setup lang="ts">
// The loading screen a page shows inside its own frame while its data arrives.
// Pages fetch lazily on the client, so a link changes the page at once and this
// fills the content area, instead of the old page holding until the data is back.
// It fades in after a short delay, so a quick answer never flashes it.
defineProps<{ label: string }>()
</script>

<template>
  <div
    class="page-loading flex w-full min-w-0 flex-col gap-6"
    role="status"
    aria-live="polite"
    data-page-loading
  >
    <p class="flex items-center gap-2 text-xs leading-4 font-medium text-ink-500">
      <span class="module-loading-bar" aria-hidden="true" />
      {{ label }}
    </p>
    <div class="flex flex-col gap-2.5" aria-hidden="true">
      <div class="skeleton h-6 w-1/3 max-w-72 rounded" />
      <div class="skeleton h-3.5 w-2/3 max-w-xl rounded" />
    </div>
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      <div class="skeleton h-24 rounded-lg" />
      <div class="skeleton h-24 rounded-lg" />
      <div class="skeleton hidden h-24 rounded-lg lg:block" />
    </div>
    <div class="flex flex-col gap-2.5" aria-hidden="true">
      <div class="skeleton h-10 w-full rounded-md" />
      <div class="skeleton h-10 w-full rounded-md" />
      <div class="skeleton h-10 w-full rounded-md" />
      <div class="skeleton h-10 w-11/12 rounded-md" />
    </div>
  </div>
</template>
