<script setup lang="ts">
import type { LecturerCourse, LecturerStudent } from '#shared/lecturer'
import { classSummary, progressGroupOf } from '~/lecturer/course-overview'

// The top of a course on the Students tab: a strip of class figures over the students the
// filters leave. Enrollment is always of the whole class. The Course progress groups are counted
// on the filter chips, and drawn as pies on the Insights tab.
const props = defineProps<{
  course: LecturerCourse
  students: LecturerStudent[]
}>()

const summary = computed(() => classSummary(props.students))
const notStarted = computed(() => props.students.filter(student => progressGroupOf(student.progress.percent) === 'not-started').length)

const figures = computed(() => [
  { key: 'enrolled', value: String(props.course.enrolledCount), label: props.course.enrolledCount === 1 ? 'Student enrolled' : 'Students enrolled', testid: 'enrollment-count' },
  { key: 'average', value: `${summary.value.averagePercent}%`, label: 'Average progress', bar: summary.value.averagePercent },
  { key: 'finished', value: String(summary.value.finished), label: 'Finished the course' },
  { key: 'not-started', value: String(notStarted.value), label: 'Not started yet' },
])
</script>

<template>
  <dl class="grid grid-cols-2 overflow-hidden rounded-xl border border-default bg-default shadow-xs lg:grid-cols-4" aria-label="Class totals">
    <div
      v-for="(figure, index) in figures"
      :key="figure.key"
      class="flex flex-col-reverse justify-end gap-1 border-default p-4 md:p-5"
      :class="[index % 2 === 1 ? 'border-l' : '', index > 1 ? 'border-t lg:border-t-0' : '', index === 2 ? 'lg:border-l' : '']"
      :data-testid="figure.testid"
    >
      <dt class="text-sm text-muted">{{ figure.label }}</dt>
      <dd class="flex flex-col gap-2">
        <span class="text-2xl font-semibold tracking-tight tabular-nums text-highlighted md:text-3xl">{{ figure.value }}</span>
        <span v-if="figure.bar !== undefined" class="block h-1.5 max-w-40 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
          <span class="block h-full rounded-full bg-brand-500" :style="{ width: `${figure.bar}%` }" />
        </span>
      </dd>
    </div>
  </dl>
</template>
