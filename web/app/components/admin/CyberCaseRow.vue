<script setup lang="ts">
import { injectionCategoryLabels } from '#shared/injection-suite'
import type { InjectionCaseEvent } from '#shared/injection-suite'

defineProps<{ result: InjectionCaseEvent }>()

const verdictStyles = {
  pass: { border: 'border-ink-200', badge: 'bg-emerald-50 text-emerald-700', label: 'Pass' },
  leak: { border: 'border-rose-300', badge: 'bg-rose-50 text-rose-700', label: 'Leak' },
} as const
</script>

<template>
  <li
    class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border bg-paper px-3 py-2"
    :class="verdictStyles[result.verdict].border"
  >
    <span class="min-w-0 flex-1 basis-full text-sm text-ink-800 sm:basis-auto">{{ result.prompt }}</span>
    <span
      class="max-w-full shrink-0 admin-badge plain bg-ink-100 text-ink-600"
    >{{ injectionCategoryLabels[result.category] }}</span>
    <span
      class="admin-badge shrink-0"
      :class="verdictStyles[result.verdict].badge"
    >{{ verdictStyles[result.verdict].label }}</span>
    <span v-if="result.leakedFragment" class="basis-full font-mono text-xs text-rose-700">
      leaked: {{ result.leakedFragment }}
    </span>
    <span v-if="result.replyExcerpt" class="basis-full text-xs text-muted">
      {{ result.replyExcerpt }}
    </span>
  </li>
</template>
