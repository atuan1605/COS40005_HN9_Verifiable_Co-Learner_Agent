<script setup lang="ts">
// The loading screen a page shows inside its own frame while its data arrives.
// Pages fetch lazily on the client, so a link changes the page at once and this
// fills the content area, instead of the old page holding until the data is back:
// the loaders sit centred in it.
// It fades in after a short delay, so a quick answer never flashes it.
import LoadingShapes from './LoadingShapes.vue'

defineProps<{ label: string }>()
</script>

<template>
  <div
    class="page-loading flex min-h-[60dvh] w-full min-w-0 flex-col items-center justify-center"
    role="status"
    aria-live="polite"
    data-page-loading
  >
    <LoadingShapes :label="label" />
  </div>
</template>
