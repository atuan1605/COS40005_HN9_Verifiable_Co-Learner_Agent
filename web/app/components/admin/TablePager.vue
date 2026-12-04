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
const stepClass = 'inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-elevated disabled:opacity-40 disabled:hover:bg-transparent md:size-8'
</script>

<template>
  <nav
    class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs"
    :aria-label="label"
  >
    <p
      class="text-muted tabular-nums"
      aria-live="polite"
    >
      <template v-if="pageCount > 1">
        <span class="font-medium text-highlighted">{{ first }}–{{ last }}</span> of {{ total }} {{ nounText }}
      </template>
      <template v-else>
        <span class="font-medium text-highlighted">{{ total }}</span> {{ nounText }}
      </template>
    </p>
    <div
      v-if="pageCount > 1"
      class="flex items-center gap-1"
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
          class="px-1 text-muted"
          aria-hidden="true"
        >&hellip;</span>
        <button
          v-else
          type="button"
          class="inline-flex size-11 items-center justify-center rounded-md tabular-nums md:size-8"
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
</template>
