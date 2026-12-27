<script setup lang="ts">
// The Course editor's outline: course details, then every module in course order under its part,
// then Add module. Choosing one emits its id ('' for the course details); the editor decides what
// opens. It sits beside the panel on a wide screen and inside the phone's module picker. A row
// carries its Change marks, and its name the colour of the strongest.
import { nameClass, type ChangeMark } from '~/lecturer/change-marks'
import ChangeMarks from './ChangeMarks.vue'

defineProps<{
  items: readonly { module: { id: string, name: string, content?: unknown }, number: number, heading: string | null, gaps: number, orphan: boolean, change: ChangeMark | null, issue: boolean, suggestion: boolean }[]
  courseChange: ChangeMark | null
  moduleId: string
  detailsOpen: boolean
}>()
const emit = defineEmits<{ choose: [id: string, hasContent: boolean], add: [] }>()
</script>

<template>
  <div class="flex flex-col gap-1">
    <button
      type="button"
      class="flex min-h-11 items-center gap-2 rounded-md px-3 text-left text-sm font-medium md:min-h-9"
      :class="detailsOpen ? 'bg-brand-50 text-brand-800' : 'text-ink-700 hover:bg-ink-50'"
      :aria-current="detailsOpen ? 'step' : undefined"
      @click="emit('choose', '', false)"
    >
      <UIcon name="i-lucide-settings-2" class="size-4 shrink-0" aria-hidden="true" />
      <span class="min-w-0 flex-1" :class="nameClass(courseChange, false)">Course, syllabus and files</span>
      <ChangeMarks :change="courseChange" />
    </button>
    <template v-for="item in items" :key="item.module.id">
      <p v-if="item.heading !== null" class="mt-3 px-3 pb-1 text-xs font-medium tracking-wide text-ink-500 uppercase [overflow-wrap:anywhere]">
        {{ item.heading }}<span v-if="item.orphan" class="normal-case text-amber-800"> · not a part</span>
      </p>
      <button
        type="button"
        class="flex min-h-11 items-center gap-2.5 rounded-md px-3 py-1.5 text-left text-sm md:min-h-9"
        :class="item.module.id === moduleId ? 'bg-brand-50 font-medium text-brand-800' : 'text-ink-700 hover:bg-ink-50'"
        :aria-current="item.module.id === moduleId ? 'step' : undefined"
        @click="emit('choose', item.module.id, Boolean(item.module.content))"
      >
        <span class="w-5 shrink-0 text-right text-xs tabular-nums text-ink-500">{{ item.number }}</span>
        <span class="min-w-0 flex-1 truncate" :class="nameClass(item.change, item.issue)">{{ item.module.name || 'Untitled module' }}</span>
        <span v-if="!item.module.content" class="shrink-0 text-xs text-ink-500">No content</span>
        <span
          v-else-if="item.gaps"
          class="shrink-0 rounded-full bg-ink-100 px-1.5 text-xs font-medium tabular-nums text-ink-700"
          :aria-label="`${item.gaps} empty ${item.gaps === 1 ? 'field' : 'fields'}`"
        >{{ item.gaps }}</span>
        <ChangeMarks :change="item.change" :issue="item.issue" :suggestion="item.suggestion" />
      </button>
    </template>
    <button type="button" class="mt-2 flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-brand-700 hover:bg-brand-50 md:min-h-9" @click="emit('add')">
      <UIcon name="i-lucide-plus" class="size-4" aria-hidden="true" />
      Add module{{ detailsOpen ? '' : ' after this one' }}
    </button>
  </div>
</template>
