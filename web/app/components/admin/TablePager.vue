<script setup lang="ts">
// The row count and page buttons that sit above an administrator's table. With one page
// it shows only the count.
import { pageItems } from '~/admin/pager'

const props = defineProps<{
  pageSize: number
  total: number
  pageCount: number
  // Names the list for screen readers: "Decisions pages".
  label: string
  // The word for one row and for several: ['decision', 'decisions'].
  noun: readonly [string, string]
}>()

const page = defineModel<number>('page', { required: true })

const items = computed(() => pageItems(page.value, props.pageCount))
const first = computed(() => props.total ? (page.value - 1) * props.pageSize + 1 : 0)
const last = computed(() => Math.min(page.value * props.pageSize, props.total))
const nounText = computed(() => props.total === 1 ? props.noun[0] : props.noun[1])
// The pager follows its own width, not the screen's, since some tables sit in a narrow
// column. Below 32rem it is a symmetrical bar: bordered 44px steps either side of the count.
// Wider, the count sits left and the page numbers right, every slot the same width.
const stepClass = 'inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-elevated disabled:opacity-40 disabled:hover:bg-transparent'
const phoneStepClass = 'inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-default bg-paper text-ink-700 hover:bg-elevated disabled:opacity-40 disabled:hover:bg-paper @lg:hidden'
</script>

<template>
  <div class="@container">
    <nav
      class="flex items-center gap-3 text-xs @lg:justify-between"
      :aria-label="label"
    >
      <button
        v-if="pageCount > 1"
        type="button"
        :class="phoneStepClass"
        aria-label="Previous page"
        :disabled="page <= 1"
        @click="page -= 1"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          class="size-4"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        ><path d="m15 18-6-6 6-6" /></svg>
      </button>
      <p
        class="min-w-0 flex-1 text-muted tabular-nums @lg:flex-none @lg:whitespace-nowrap"
        :class="pageCount > 1 ? 'text-center @lg:text-left' : ''"
        aria-live="polite"
      >
        <template v-if="pageCount > 1">
          <span class="font-medium text-highlighted">{{ first }}–{{ last }}</span> of {{ total }} {{ nounText }}
          <span class="block @lg:hidden">Page {{ page }} of {{ pageCount }}</span>
        </template>
        <template v-else>
          <span class="font-medium text-highlighted">{{ total }}</span> {{ nounText }}
        </template>
      </p>
      <button
        v-if="pageCount > 1"
        type="button"
        :class="phoneStepClass"
        aria-label="Next page"
        :disabled="page >= pageCount"
        @click="page += 1"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          class="size-4"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        ><path d="m9 18 6-6-6-6" /></svg>
      </button>
      <div
        v-if="pageCount > 1"
        class="hidden shrink-0 items-center gap-1 @lg:flex"
      >
        <button
          type="button"
          :class="stepClass"
          aria-label="Previous page"
          :disabled="page <= 1"
          @click="page -= 1"
        >
          &lsaquo;
        </button>
        <template
          v-for="(item, index) in items"
          :key="index"
        >
          <span
            v-if="item === null"
            class="inline-flex size-8 items-center justify-center text-muted"
            aria-hidden="true"
          >&hellip;</span>
          <button
            v-else
            type="button"
            class="inline-flex size-8 items-center justify-center rounded-md tabular-nums"
            :class="item === page ? 'bg-accent font-medium text-on-accent' : 'text-default hover:bg-elevated'"
            :aria-current="item === page ? 'page' : undefined"
            :aria-label="`Page ${item}`"
            @click="page = item"
          >
            {{ item }}
          </button>
        </template>
        <button
          type="button"
          :class="stepClass"
          aria-label="Next page"
          :disabled="page >= pageCount"
          @click="page += 1"
        >
          &rsaquo;
        </button>
      </div>
    </nav>
  </div>
</template>
