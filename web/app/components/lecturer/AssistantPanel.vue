<script setup lang="ts">
// The Course editor's Assistant panel: a third column on a wide screen, a sheet below that. The
// editor fills its tabs through the `chat` and `issues` slots. A slot is given `leave`, to call
// on going to the editor.
import { assistantColumnQuery, type AssistantTab } from '~/lecturer/assistant-panel'
import AssistantTabs from './AssistantTabs.vue'

const open = defineModel<boolean>('open', { required: true })
const tab = defineModel<AssistantTab>('tab', { required: true })
const slots = defineSlots<{
  chat?: (props: { leave: () => void }) => unknown
  issues: (props: { leave: () => void }) => unknown
}>()

// Mounted only once the lecturer opens it, so always in a browser.
const columnQuery = window.matchMedia(assistantColumnQuery)
const column = ref(columnQuery.matches)
const resized = () => { column.value = columnQuery.matches }
columnQuery.addEventListener('change', resized)
onBeforeUnmount(() => columnQuery.removeEventListener('change', resized))

// A sheet covers the editor, so going there closes it; the column stays.
function leave() {
  if (!column.value) open.value = false
}
</script>

<template>
  <aside v-if="column" class="sticky top-[calc(var(--pinned-header-height)+var(--save-bar-height)+1.25rem)] flex max-h-[calc(100dvh-10rem)] min-w-0 flex-col gap-3 overflow-y-auto rounded-xl border border-default bg-default p-3 shadow-xs" aria-label="Assistant">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-base font-semibold text-highlighted">Assistant</h2>
      <button type="button" class="inline-flex size-11 items-center justify-center rounded-md text-ink-500 hover:bg-ink-100 hover:text-highlighted md:size-8" aria-label="Close the Assistant" @click="open = false">
        <UIcon name="i-lucide-x" class="size-4" aria-hidden="true" />
      </button>
    </div>
    <AssistantTabs v-model:tab="tab">
      <template v-if="slots.chat" #chat><slot name="chat" :leave="leave" /></template>
      <template #issues><slot name="issues" :leave="leave" /></template>
    </AssistantTabs>
  </aside>
  <USlideover v-else v-model:open="open" title="Assistant" description="Check the course for issues." :ui="{ content: 'w-full max-w-md', body: 'p-3 sm:p-3', close: 'size-11 justify-center md:size-8' }">
    <template #body>
      <AssistantTabs v-model:tab="tab">
        <template v-if="slots.chat" #chat><slot name="chat" :leave="leave" /></template>
        <template #issues><slot name="issues" :leave="leave" /></template>
      </AssistantTabs>
    </template>
  </USlideover>
</template>
