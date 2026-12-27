<script setup lang="ts">
// What the Assistant panel holds, in either frame: the Chat and Issues tabs. Without a `chat`
// slot the Chat tab says so.
import type { AssistantTab } from '~/lecturer/assistant-panel'

const tab = defineModel<AssistantTab>('tab', { required: true })
defineSlots<{ chat?: () => unknown, issues: () => unknown }>()

const tabs = [
  { key: 'chat', label: 'Chat', icon: 'i-lucide-message-square' },
  { key: 'issues', label: 'Issues', icon: 'i-lucide-list-checks' },
] as const
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
    <div class="grid grid-cols-2 gap-1 rounded-lg border border-default p-1" role="group" aria-label="Assistant tabs">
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
      </button>
    </div>
    <slot v-if="tab === 'issues'" name="issues" />
    <slot v-else name="chat">
      <p class="text-sm text-muted">Chat is not available yet. Scanning for issues is under Issues.</p>
    </slot>
  </div>
</template>
