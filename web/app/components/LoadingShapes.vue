<script setup lang="ts">
// The head of a loading screen: the circle, triangle and square loaders side by
// side, centred, with what is opening written under them.
import ShapeLoader from './ShapeLoader.vue'

defineProps<{ label: string }>()
</script>

<template>
  <div class="flex flex-col items-center gap-4 py-4" data-loading-shapes>
    <div class="flex items-center gap-8">
      <ShapeLoader shape="circle" />
      <ShapeLoader shape="triangle" />
      <ShapeLoader shape="square" />
    </div>
    <p class="text-sm font-medium text-ink-500">
      {{ label }}
    </p>
  </div>
</template>
