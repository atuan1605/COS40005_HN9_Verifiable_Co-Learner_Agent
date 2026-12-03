<script setup lang="ts">
import type { LecturerCourse } from '#shared/lecturer'
import { moduleMistakes } from '~/lecturer/course-insights'

// Course insights' common mistakes: the chosen module's Mistake records counted by error kind,
// over every enrolled student. The counts arrive with no student attached, so the tab's filters
// cannot narrow them.
const props = defineProps<{ course: LecturerCourse }>()

const chosen = ref<string | null>(null)
const view = computed(() => moduleMistakes(props.course.modules, props.course.mistakeKinds, chosen.value))
const anyRecorded = computed(() => props.course.mistakeKinds.some(item => item.total > 0))
const largestCount = computed(() => Math.max(1, ...view.value.kinds.map(item => item.count)))
const selectId = useId()
</script>

<template>
  <section class="rounded-xl border border-default bg-default p-4 shadow-xs md:p-6" data-testid="common-mistakes">
    <h3 class="text-base font-semibold text-highlighted">Common mistakes</h3>
    <p class="mt-1 text-sm text-muted">
      Mistake records by kind, across every enrolled student: the filters don't narrow them.
    </p>

    <p v-if="!anyRecorded" class="mt-4 text-sm text-muted" role="status">No mistakes have been recorded in this course yet.</p>
    <template v-else-if="view.module">
      <label :for="selectId" class="mt-4 mb-1 block text-xs font-medium tracking-wide text-muted uppercase">Module</label>
      <select
        :id="selectId"
        :value="view.module.id"
        class="min-h-11 w-full max-w-md rounded-md border border-default bg-default pr-8 pl-3 text-base text-default md:min-h-9 md:text-sm"
        @change="chosen = ($event.target as HTMLSelectElement).value"
      >
        <option v-for="(module, index) in course.modules" :key="module.id" :value="module.id">
          {{ index + 1 }}. {{ module.name }}
        </option>
      </select>

      <p v-if="!view.total" class="mt-4 text-sm text-muted" role="status">No mistakes recorded in this module.</p>
      <template v-else>
        <p class="mt-4 text-sm text-muted tabular-nums">{{ view.total }} {{ view.total === 1 ? 'record' : 'records' }}</p>
        <ul class="mt-2 flex max-w-2xl flex-col gap-2" :aria-label="`Mistake kinds in ${view.module.name}`">
          <li v-for="item in view.kinds" :key="item.kind" class="grid grid-cols-[6rem_minmax(0,1fr)_2.5rem] items-center gap-3">
            <span class="text-sm text-highlighted">{{ item.label }}</span>
            <span class="h-2.5 rounded-full bg-ink-100" aria-hidden="true">
              <span class="block h-full rounded-full bg-brand-500" :style="{ width: `${(item.count / largestCount) * 100}%` }" />
            </span>
            <span class="text-right text-sm font-semibold tabular-nums text-highlighted">{{ item.count }}</span>
          </li>
        </ul>
      </template>
    </template>
  </section>
</template>
