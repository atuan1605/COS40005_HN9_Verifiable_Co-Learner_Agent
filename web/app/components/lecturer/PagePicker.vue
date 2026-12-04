<script setup lang="ts">
import { pageNumbers } from '~/lecturer/course-insights'

// Previous (‹), the page numbers and Next (›), the arrows named for screen readers. A phone lists
// fewer numbers (the ends and the current page, as 1 … 4 … 9) so the picker stays one row,
// spanning the width with the arrows at its ends. Arrows only (arrowsOnly) leaves the numbers out,
// for a narrow column whose own range text ("9–16 of 108") says where the list is. Nothing shows
// for a single page.
const props = defineProps<{ pageCount: number, label: string, arrowsOnly?: boolean }>()
const page = defineModel<number>({ required: true })

const lists = computed(() => [
  { key: 'phone', shown: 'sm:hidden', numbers: pageNumbers(page.value, props.pageCount, 'phone') },
  { key: 'wide', shown: 'max-sm:hidden', numbers: pageNumbers(page.value, props.pageCount) },
])
// A page change holds the picker still for a moment, so a double tap on the arrow, or a tap that
// lands as the numbers shift, doesn't skip a page. Clicks in that moment do nothing.
const settleMs = 150
let settling: ReturnType<typeof setTimeout> | undefined
function go(next: number) {
  if (settling || next < 1 || next > props.pageCount || next === page.value) return
  page.value = next
  settling = setTimeout(() => { settling = undefined }, settleMs)
}
onBeforeUnmount(() => clearTimeout(settling))

const button = 'min-h-11 min-w-11 rounded-md px-2 text-sm font-medium tabular-nums disabled:opacity-40 md:min-h-9 md:min-w-9'
</script>

<template>
  <nav v-if="pageCount > 1" :aria-label="label" class="flex items-center gap-1" :class="arrowsOnly ? '' : 'max-sm:w-full max-sm:justify-between'">
    <button type="button" class="inline-flex items-center justify-center text-ink-700 hover:bg-ink-100" :class="button" :disabled="page === 1" aria-label="Previous page" title="Previous page" @click="go(page - 1)">
      <UIcon name="i-lucide-chevron-left" class="size-5" aria-hidden="true" />
    </button>
    <template v-for="list in arrowsOnly ? [] : lists" :key="list.key">
      <div class="flex items-center gap-1" :class="list.shown">
        <template v-for="(number, index) in list.numbers" :key="number ?? `gap-${index}`">
          <span v-if="number === null" class="px-1 text-sm text-muted" aria-hidden="true">…</span>
          <button
            v-else
            type="button"
            :class="[button, number === page ? 'bg-accent text-on-accent' : 'text-default hover:bg-ink-100']"
            :aria-label="`Page ${number}`"
            :aria-current="number === page ? 'page' : undefined"
            @click="go(number)"
          >
            {{ number }}
          </button>
        </template>
      </div>
    </template>
    <button type="button" class="inline-flex items-center justify-center text-ink-700 hover:bg-ink-100" :class="button" :disabled="page === pageCount" aria-label="Next page" title="Next page" @click="go(page + 1)">
      <UIcon name="i-lucide-chevron-right" class="size-5" aria-hidden="true" />
    </button>
  </nav>
</template>
