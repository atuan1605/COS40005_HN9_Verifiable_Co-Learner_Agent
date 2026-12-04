<script setup lang="ts">
import { pageNumbers } from '~/lecturer/course-insights'

// Previous (‹), the page numbers and Next (›), the arrows named for screen readers. On a phone the numbers give way to "Page 2 of 5", so the
// picker stays one row, spanning the width with the arrows at its ends. Nothing shows for a
// single page.
const props = defineProps<{ pageCount: number, label: string }>()
const page = defineModel<number>({ required: true })

const numbers = computed(() => pageNumbers(page.value, props.pageCount))
const button = 'min-h-11 min-w-11 rounded-md px-2 text-sm font-medium disabled:opacity-40 md:min-h-9 md:min-w-9'
</script>

<template>
  <nav v-if="pageCount > 1" :aria-label="label" class="flex items-center gap-1 max-sm:w-full max-sm:justify-between">
    <button type="button" class="inline-flex items-center justify-center text-ink-700 hover:bg-ink-100" :class="button" :disabled="page === 1" aria-label="Previous page" title="Previous page" @click="page--">
      <UIcon name="i-lucide-chevron-left" class="size-5" aria-hidden="true" />
    </button>
    <span class="px-2 text-sm text-muted tabular-nums sm:hidden">Page {{ page }} of {{ pageCount }}</span>
    <template v-for="(number, index) in numbers" :key="number ?? `gap-${index}`">
      <span v-if="number === null" class="px-1 text-sm text-muted max-sm:hidden" aria-hidden="true">…</span>
      <button
        v-else
        class="max-sm:hidden"
        type="button"
        :class="[button, number === page ? 'bg-accent text-on-accent' : 'text-default hover:bg-ink-100']"
        :aria-label="`Page ${number}`"
        :aria-current="number === page ? 'page' : undefined"
        @click="page = number"
      >
        {{ number }}
      </button>
    </template>
    <button type="button" class="inline-flex items-center justify-center text-ink-700 hover:bg-ink-100" :class="button" :disabled="page === pageCount" aria-label="Next page" title="Next page" @click="page++">
      <UIcon name="i-lucide-chevron-right" class="size-5" aria-hidden="true" />
    </button>
  </nav>
</template>
