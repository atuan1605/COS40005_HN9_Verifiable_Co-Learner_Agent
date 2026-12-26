<script setup lang="ts">
import CaseRow from '~/components/admin/sys-eval/CaseRow.vue'
import TablePager from '~/components/admin/TablePager.vue'
import { caseFilters, failedIds, filterCounts, useCaseLog } from '~/sys-eval/case-log'
import type { CaseFilter, LogCase } from '~/sys-eval/case-log'

// The log of one run, live or saved: filtered, ten a page. The filter belongs to the address, so
// the parent holds it.
const props = defineProps<{
  cases: LogCase[]
  filter: CaseFilter
  // A live run lists the newest case first.
  live: boolean
  // A run is in progress, so none can be started.
  busy: boolean
}>()

const emit = defineEmits<{ 'update:filter': [CaseFilter], 'rerun': [ids: string[]] }>()

const { page, pageSize, total, pageCount, pageRows } = useCaseLog(
  toRef(props, 'cases'),
  toRef(props, 'filter'),
  toRef(props, 'live'),
)
const counts = computed(() => filterCounts(props.cases))
const failed = computed(() => failedIds(props.cases))

const filterLabels = { all: 'All', passed: 'Passed', failed: 'Failed' } as const
const emptyText = { all: 'This run has no case results.', passed: 'No passed cases.', failed: 'No failed cases.' } as const
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
    <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div
        role="group"
        aria-label="Show cases"
        class="grid grid-cols-3 gap-1 rounded-lg border border-default p-1 sm:w-80"
      >
        <button
          v-for="id in caseFilters"
          :key="id"
          type="button"
          class="min-h-11 min-w-0 rounded-md text-sm font-medium tabular-nums md:min-h-9"
          :class="filter === id ? 'bg-accent text-on-accent' : 'text-muted hover:bg-elevated hover:text-default'"
          :aria-pressed="filter === id"
          @click="emit('update:filter', id)"
        >
          {{ filterLabels[id] }} {{ counts[id] }}
        </button>
      </div>
      <button
        v-if="failed.length"
        type="button"
        class="admin-button secondary"
        :disabled="busy"
        @click="emit('rerun', failed)"
      >
        Run failed cases again
      </button>
    </div>
    <p
      v-if="!total"
      class="rounded-lg border border-dashed border-ink-300 px-4 py-8 text-center text-sm text-muted"
    >
      {{ emptyText[filter] }}
    </p>
    <template v-else>
      <TablePager
        v-model:page="page"
        :page-size="pageSize"
        :total="total"
        :page-count="pageCount"
        label="Case pages"
        :noun="['case', 'cases']"
      />
      <ol
        class="flex min-w-0 flex-col gap-2"
        aria-label="Cases"
      >
        <CaseRow
          v-for="result in pageRows"
          :key="result.id"
          :result="result"
          :busy="busy"
          @rerun="emit('rerun', [result.id])"
        />
      </ol>
    </template>
  </div>
</template>
