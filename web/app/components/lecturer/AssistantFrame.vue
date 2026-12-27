<script setup lang="ts">
// What the Assistant panel holds, docked or in a sheet: a header like the student's conversation
// with the Teacher, the Chat and Issues tabs, and the open tab filling the rest of the height.
import type { AssistantTab } from '~/lecturer/assistant-panel'

defineProps<{ docked: boolean, issueCount: number }>()
const tab = defineModel<AssistantTab>('tab', { required: true })
const emit = defineEmits<{ close: [] }>()
defineSlots<{ chat: () => unknown, issues: () => unknown }>()

const tabs = [
  { key: 'chat', label: 'Chat', icon: 'i-lucide-message-square' },
  { key: 'issues', label: 'Issues', icon: 'i-lucide-list-checks' },
] as const
</script>

<template>
  <section class="flex h-full min-h-0 min-w-0 flex-col bg-ink-50/40" aria-label="Assistant agent">
    <header class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-ink-200 bg-paper pr-2 pl-4">
      <h2 class="min-w-0 truncate text-sm font-semibold text-ink-900">Assistant agent conversation</h2>
      <button
        type="button"
        class="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-500 hover:bg-ink-100 hover:text-ink-900 md:size-9"
        :aria-label="docked ? 'Collapse the Assistant' : 'Close the Assistant'"
        :title="docked ? 'Collapse' : 'Close'"
        :aria-expanded="docked ? true : undefined"
        @click="emit('close')"
      >
        <UIcon :name="docked ? 'i-lucide-panel-right-close' : 'i-lucide-x'" class="size-5" aria-hidden="true" />
      </button>
    </header>
    <div class="grid shrink-0 grid-cols-2 gap-1 border-b border-ink-200 bg-paper p-1.5" role="group" aria-label="Assistant tabs">
      <button
        v-for="item in tabs"
        :key="item.key"
        type="button"
        class="inline-flex min-h-11 items-center justify-center gap-2 rounded-md text-sm md:min-h-8"
        :class="tab === item.key ? 'bg-brand-50 font-medium text-brand-800' : 'text-ink-700 hover:bg-ink-50'"
        :aria-pressed="tab === item.key"
        @click="tab = item.key"
      >
        <UIcon :name="item.icon" class="size-4" aria-hidden="true" />
        {{ item.label }}
        <span v-if="item.key === 'issues' && issueCount" class="rounded-full bg-rose-100 px-1.5 text-xs font-medium text-rose-800 tabular-nums">{{ issueCount }}<span class="sr-only"> verified</span></span>
      </button>
    </div>
    <div v-if="tab === 'issues'" class="min-h-0 flex-1 overflow-y-auto p-4"><slot name="issues" /></div>
    <div v-else class="min-h-0 flex-1"><slot name="chat" /></div>
  </section>
</template>
