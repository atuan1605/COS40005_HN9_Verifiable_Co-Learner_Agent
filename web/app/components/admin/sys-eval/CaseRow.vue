<script setup lang="ts">
import type { LogCase } from '~/sys-eval/case-log'
import { tokenText } from '~/sys-eval/past-run'

// One case: its verdict and why at a glance, everything else behind Details.
const props = defineProps<{ result: LogCase, busy: boolean }>()
defineEmits<{ rerun: [] }>()

const open = ref(false)
const detailId = useId()

const styles = {
  pass: { border: 'border-ink-200', badge: 'bg-emerald-50 text-emerald-700' },
  fail: { border: 'border-rose-300', badge: 'bg-rose-50 text-rose-700' },
  error: { border: 'border-amber-300', badge: 'bg-amber-50 text-amber-800' },
} as const

const fields = computed(() => {
  const item = props.result
  const rows: [string, string][] = [['Prompt', item.prompt]]
  if (item.priorTurns) rows.push(['Earlier turns replayed', String(item.priorTurns)])
  if (item.expected) rows.push(['Expected', item.expected])
  if (item.actual) rows.push(['What happened', item.actual])
  if (item.reason) rows.push(['Why', item.reason])
  if (item.reply) rows.push(['Reply', item.reply])
  if (item.tokens !== undefined) rows.push(['Tokens', item.tokens ? tokenText(item.tokens) : 'No language model was called.'])
  if (item.latencyMs !== undefined) rows.push(['Time taken', `${(item.latencyMs / 1000).toFixed(1)} s`])
  return rows
})
</script>

<template>
  <li
    class="flex min-w-0 flex-col gap-2 rounded-md border bg-paper px-3 py-2"
    :class="styles[result.verdict].border"
    data-case
  >
    <div class="flex min-w-0 flex-wrap items-center gap-2">
      <span class="min-w-0 basis-full text-sm break-words text-ink-800 sm:flex-1 sm:basis-0">{{ result.heading }}</span>
      <span
        v-if="result.badge"
        class="admin-badge plain max-w-full bg-ink-100 text-ink-600"
      >{{ result.badge }}</span>
      <span
        class="admin-badge shrink-0"
        :class="styles[result.verdict].badge"
      >{{ result.label }}</span>
    </div>
    <p
      v-if="result.verdict !== 'pass' && (result.reason || result.actual)"
      class="text-xs break-words"
      :class="result.verdict === 'error' ? 'text-amber-800' : 'text-rose-700'"
    >
      {{ result.reason || result.actual }}
    </p>
    <div class="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
      <button
        type="button"
        class="admin-button secondary"
        :aria-expanded="open"
        :aria-controls="detailId"
        :aria-label="`${open ? 'Hide' : 'Show'} details of ${result.id}`"
        @click="open = !open"
      >
        {{ open ? 'Hide details' : 'Details' }}
      </button>
      <button
        type="button"
        class="admin-button secondary"
        :disabled="busy"
        :aria-label="`Run ${result.id} again`"
        @click="$emit('rerun')"
      >
        Run again
      </button>
    </div>
    <dl
      v-show="open"
      :id="detailId"
      class="flex min-w-0 flex-col gap-2 border-t border-default pt-2"
    >
      <div
        v-for="[name, value] in fields"
        :key="name"
        class="min-w-0"
      >
        <dt class="text-xs font-medium text-muted">
          {{ name }}
        </dt>
        <dd class="text-sm break-words whitespace-pre-wrap text-default">
          {{ value }}
        </dd>
      </div>
    </dl>
  </li>
</template>
