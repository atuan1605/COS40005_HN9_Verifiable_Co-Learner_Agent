<script setup lang="ts">
// The Course editor's Assistant panel. On a wide screen it is docked down the right edge at full
// height, as the student's conversation with the Teacher is: it can be dragged wider or narrower,
// and folds to a rail. Below that it is a sheet. The editor fills its tabs through the `chat` and
// `issues` slots. A slot is given `leave`, to call on going to the editor.
import { assistantDockQuery } from '~/composables/use-assistant-dock'
import type { AssistantTab } from '~/lecturer/assistant-panel'
import { studyPanelBounds } from '~/workspace/layout'
import AssistantFrame from './AssistantFrame.vue'

defineProps<{ issueCount: number }>()
const sheetOpen = defineModel<boolean>('sheetOpen', { required: true })
const tab = defineModel<AssistantTab>('tab', { required: true })
defineSlots<{
  chat: (props: { leave: () => void }) => unknown
  issues: (props: { leave: () => void }) => unknown
}>()

const { collapsed, width } = useAssistantDock()
const bounds = studyPanelBounds.conversation

// The editor shows this only once it has loaded its draft, so always in a browser.
const dockQuery = window.matchMedia(assistantDockQuery)
const docked = ref(dockQuery.matches)
const resized = () => {
  docked.value = dockQuery.matches
  sheetOpen.value = false
}
dockQuery.addEventListener('change', resized)
onBeforeUnmount(() => dockQuery.removeEventListener('change', resized))

// A sheet covers the editor, so going there closes it; the dock stays.
function leave() {
  if (!docked.value) sheetOpen.value = false
}

// Folding or unfolding replaces the button that was pressed, so focus goes to its counterpart.
const dock = useTemplateRef<HTMLElement>('dock')
function fold(value: boolean) {
  collapsed.value = value
  nextTick(() => dock.value?.querySelector<HTMLElement>('button')?.focus())
}

let drag: { startX: number, startWidth: number } | null = null
function startResize(event: PointerEvent) {
  drag = { startX: event.clientX, startWidth: width.value }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function moveResize(event: PointerEvent) {
  // On the right edge, so it grows leftwards.
  if (drag) width.value = drag.startWidth - (event.clientX - drag.startX)
}
function endResize() {
  drag = null
}
function nudge(event: KeyboardEvent) {
  const step = event.shiftKey ? 40 : 10
  if (event.key === 'ArrowLeft') width.value += step
  else if (event.key === 'ArrowRight') width.value -= step
  else return
  event.preventDefault()
}
</script>

<template>
  <aside
    v-if="docked"
    ref="dock"
    class="fixed top-(--pinned-header-height) right-0 bottom-0 z-20 w-(--assistant-dock-width) border-l border-ink-200 bg-paper"
    aria-label="Assistant"
  >
    <button
      v-if="collapsed"
      type="button"
      class="flex h-full w-full flex-col items-center gap-3 pt-4 text-ink-700 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
      aria-label="Expand the Assistant"
      title="Expand the Assistant"
      :aria-expanded="false"
      @click="fold(false)"
    >
      <UIcon name="i-lucide-panel-right-open" class="size-5" aria-hidden="true" />
      <span v-if="issueCount" class="rounded-full bg-rose-100 px-1.5 text-xs font-medium text-rose-800 tabular-nums" aria-hidden="true">{{ issueCount }}</span>
      <span class="text-sm font-medium [writing-mode:vertical-rl]" aria-hidden="true">Assistant agent</span>
    </button>
    <template v-else>
      <AssistantFrame v-model:tab="tab" docked :issue-count="issueCount" @close="fold(true)">
        <template #chat><slot name="chat" :leave="leave" /></template>
        <template #issues><slot name="issues" :leave="leave" /></template>
      </AssistantFrame>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the Assistant"
        :aria-valuenow="width"
        :aria-valuemin="bounds.min"
        :aria-valuemax="bounds.max"
        tabindex="0"
        class="group absolute inset-y-0 left-0 z-10 w-2 -translate-x-1/2 cursor-col-resize touch-none outline-none"
        @pointerdown="startResize"
        @pointermove="moveResize"
        @pointerup="endResize"
        @pointercancel="endResize"
        @dblclick="width = bounds.initial"
        @keydown="nudge"
      >
        <span class="mx-auto block h-full w-px bg-transparent transition-colors group-hover:bg-ink-300 group-focus-visible:bg-ink-500" />
      </div>
    </template>
  </aside>
  <USlideover v-else v-model:open="sheetOpen" title="Assistant" description="Ask about the course, and check it for issues." :ui="{ content: 'w-full max-w-md' }">
    <template #content>
      <AssistantFrame v-model:tab="tab" class="pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" :docked="false" :issue-count="issueCount" @close="sheetOpen = false">
        <template #chat><slot name="chat" :leave="leave" /></template>
        <template #issues><slot name="issues" :leave="leave" /></template>
      </AssistantFrame>
    </template>
  </USlideover>
</template>
