<script setup lang="ts">
import type { LecturerCourse } from '#shared/lecturer'
import CoursePath from '~/components/lecturer/CoursePath.vue'
import ProgressGroupsPie from '~/components/lecturer/ProgressGroupsPie.vue'
import StudentFilters from '~/components/lecturer/StudentFilters.vue'
import StudentPortrait from '~/components/lecturer/StudentPortrait.vue'
import { furthestBehind, studentCountText } from '~/lecturer/course-insights'
import { classSummary } from '~/lecturer/course-overview'
import { carriedFrom } from '~/lecturer/place'
import { filterStudents, isFiltering, progressPieStudents, type StudentFilterValues } from '~/lecturer/student-filters'

// The Insights tab: Course insights for each owned course, worked out here from the lecturer
// response. The filters are the page's, shared with the Students tab, and send no request.
// from is the lecturer's place, carried to the Staff review so its Back link returns here.
const props = defineProps<{ courses: LecturerCourse[], from: string }>()
const filters = defineModel<StudentFilterValues>({ required: true })
// The module chosen in "Where each student is now" and its page, shared by every course.
const stop = defineModel<string>('stop', { required: true })
const page = defineModel<number>('page', { required: true })

const filtering = computed(() => isFiltering(filters.value))
const views = computed(() => props.courses.map((course) => {
  const students = filterStudents(course.modules, course.students, filters.value)
  const pieStudents = progressPieStudents(course.modules, course.students, filters.value)
  return { course, students, pieStudents, average: classSummary(students).averagePercent, behind: furthestBehind(students, 5) }
}))
</script>

<template>
  <section class="flex flex-col gap-12" aria-label="Insights">
    <!-- One course (the usual case) reads its title, then the filters, then its insights. With
         several, the one filter bar that narrows them all goes first. -->
    <StudentFilters v-if="views.length > 1" v-model="filters" :courses="courses" />

    <article
      v-for="{ course, students, pieStudents, average, behind } in views"
      :key="course.id"
      class="flex flex-col gap-6"
      :aria-label="`Course insights for ${course.title}`"
    >
      <div class="flex flex-col gap-4">
        <header>
          <h2 class="text-xl font-semibold tracking-tight text-highlighted">{{ course.title }}</h2>
          <p class="mt-1 text-sm text-muted tabular-nums" role="status" data-testid="insights-student-count">
            <template v-if="!course.students.length">No students enrolled yet</template>
            <template v-else-if="!students.length">No students match these filters</template>
            <template v-else>{{ filtering ? `Showing ${students.length} of ${studentCountText(course.students.length)}` : studentCountText(students.length) }}</template>
          </p>
        </header>
        <StudentFilters v-if="views.length === 1 && course.students.length" v-model="filters" :courses="courses" />
      </div>

      <!-- Overview, then detail: the two summary cards share a row at one height, then "Where each
           student is now" takes the full width, so no column runs on past another. -->
      <template v-if="students.length">
        <div class="grid gap-6 md:grid-cols-2">
          <section class="flex flex-col rounded-xl border border-default bg-default p-4 shadow-xs md:p-6" data-testid="progress-pie">
            <h3 class="text-base font-semibold text-highlighted">Course progress</h3>
            <div class="flex flex-1 flex-wrap items-center gap-x-8 gap-y-4 pt-4">
              <div class="max-sm:basis-full">
                <p class="text-xs font-medium tracking-wide text-muted uppercase">Average</p>
                <p class="text-3xl font-semibold tracking-tight text-highlighted tabular-nums">{{ average }}%</p>
              </div>
              <ProgressGroupsPie class="min-w-0 flex-1" :students="pieStudents" :highlight="filters.group" />
            </div>
          </section>
          <section class="rounded-xl border border-default bg-default p-4 shadow-xs md:p-6" data-testid="furthest-behind">
            <h3 class="text-base font-semibold text-highlighted">Furthest behind</h3>
            <p class="mt-1 text-sm text-muted">Lowest Course progress first.</p>
            <p v-if="!behind.length" class="mt-4 text-sm text-muted">Everyone has finished the course.</p>
            <ul v-else class="mt-2 divide-y divide-default">
              <li v-for="student in behind" :key="student.studentNumber">
                <NuxtLink
                  :to="{ path: `/review/${student.studentNumber}`, query: carriedFrom(from) }"
                  class="-mx-2 flex h-11 items-center gap-3 rounded-md px-2 hover:bg-ink-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
                  :aria-label="`Review ${student.displayName}'s work, Course progress ${student.progress.percent}%`"
                >
                  <StudentPortrait class="size-7" />
                  <span class="min-w-0 flex-1 truncate text-sm text-default">{{ student.displayName }}</span>
                  <span class="text-sm font-semibold tabular-nums text-highlighted">{{ student.progress.percent }}%</span>
                </NuxtLink>
              </li>
            </ul>
          </section>
        </div>
        <CoursePath v-model:stop="stop" v-model:page="page" :modules="course.modules" :students="students" :mistake-kinds="course.mistakeKinds" :from="from" />
      </template>
    </article>
  </section>
</template>
