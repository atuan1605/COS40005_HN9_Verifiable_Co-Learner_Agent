<script setup lang="ts">
import { pageNumbers } from '~/lecturer/course-insights'

// Previous (‹), the page numbers and Next (›), the arrows named for screen readers. A phone lists
// fewer numbers (the ends and the current page, as 1 … 4 … 9) so the picker stays one row,
// spanning the width with the arrows at its ends. Arrows only (arrowsOnly) leaves the numbers out,
// for a narrow column: one bordered control with the range between the arrows ("‹ 9–16 of 108 ›"),
// so what the arrows change sits inside them; on a phone it spans its row. Nothing shows for a
// single page.
const props = defineProps<{ pageCount: number, label: string, arrowsOnly?: boolean, range?: string }>()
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

const arrow = 'flex w-11 shrink-0 items-center justify-center text-ink-700 transition-colors hover:bg-ink-50 hover:text-highlighted disabled:pointer-events-none disabled:text-ink-300 md:w-8'
const button = 'min-h-11 min-w-11 rounded-md px-2 text-sm font-medium tabular-nums disabled:opacity-40 md:min-h-9 md:min-w-9'
</script>

<template>
  <nav v-if="pageCount > 1 && arrowsOnly" :aria-label="label" class="inline-flex h-11 items-stretch overflow-hidden rounded-md border border-default bg-default max-sm:w-full md:h-8">
    <button type="button" :class="arrow" class="border-r border-default" :disabled="page === 1" aria-label="Previous page" title="Previous page" @click="go(page - 1)">
      <UIcon name="i-lucide-chevron-left" class="size-4" aria-hidden="true" />
    </button>
    <span class="flex flex-1 items-center justify-center px-3 text-xs font-medium whitespace-nowrap text-ink-700 tabular-nums" aria-live="polite">{{ range ?? `Page ${page} of ${pageCount}` }}</span>
    <button type="button" :class="arrow" class="border-l border-default" :disabled="page === pageCount" aria-label="Next page" title="Next page" @click="go(page + 1)">
      <UIcon name="i-lucide-chevron-right" class="size-4" aria-hidden="true" />
    </button>
  </nav>
  <nav v-else-if="pageCount > 1" :aria-label="label" class="flex items-center gap-1 max-sm:w-full max-sm:justify-between">
    <button type="button" class="inline-flex items-center justify-center text-ink-700 hover:bg-ink-100" :class="button" :disabled="page === 1" aria-label="Previous page" title="Previous page" @click="go(page - 1)">
      <UIcon name="i-lucide-chevron-left" class="size-5" aria-hidden="true" />
    </button>
    <template v-for="list in lists" :key="list.key">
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
