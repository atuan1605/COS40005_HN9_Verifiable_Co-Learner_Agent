<script setup lang="ts">
import type { LecturerCourse, LecturerStudent } from '#shared/lecturer'
import ModuleRing from '~/components/lecturer/ModuleRing.vue'
import PagePicker from '~/components/lecturer/PagePicker.vue'
import StudentPortrait from '~/components/lecturer/StudentPortrait.vue'
import { carriedFrom } from '~/lecturer/place'
import { studentPage } from '~/lecturer/course-insights'
import { currentModule } from '~/lecturer/student-filters'

// A course's enrolled students, sorted on the page and shown a page at a time. The page is the
// lecturer's place, kept in the URL by the page, so Back from a Staff review returns to it.
const props = defineProps<{
  course: LecturerCourse
  // The enrolled students the tab's filters leave.
  students: LecturerStudent[]
  // The lecturer's place, carried to the Staff review so its Back link returns here.
  from: string
}>()
const page = defineModel<number>('page', { required: true })
// Enough rows to compare at a glance, few enough that the page picker stays near them.
const studentsPerPage = 25

const enrolledDate = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

type StudentSortKey = 'displayName' | 'studentNumber' | 'progress' | 'enrolledAt'
const sort = ref<{ key: StudentSortKey, asc: boolean }>({ key: 'displayName', asc: true })

function toggleSort(key: StudentSortKey) {
  sort.value = { key, asc: sort.value.key === key ? !sort.value.asc : true }
  page.value = 1
}

function ariaSort(key: StudentSortKey): 'none' | 'ascending' | 'descending' {
  if (sort.value.key !== key) return 'none'
  return sort.value.asc ? 'ascending' : 'descending'
}

const moduleNames = computed(() => new Map(props.course.modules.map(module => [module.id, module.name])))
const rows = computed(() => props.students.map((student) => {
  const moduleId = currentModule(props.course.modules, student)
  return { student, moduleName: moduleId ? moduleNames.value.get(moduleId) ?? moduleId : null }
}))

const sorted = computed(() => {
  const { key, asc } = sort.value
  const order = (left: LecturerStudent, right: LecturerStudent) => key === 'progress'
    ? left.progress.percent - right.progress.percent || left.displayName.localeCompare(right.displayName, 'en')
    : left[key].localeCompare(right[key], 'en', { numeric: true })
  return [...rows.value].sort((left, right) => order(left.student, right.student) * (asc ? 1 : -1))
})

const shown = computed(() => studentPage(sorted.value, page.value, studentsPerPage))

// Other filters leave other students, so the list starts again from its first page.
watch(() => props.students.map(student => student.studentNumber).join(), () => { page.value = 1 })

// Choosing a page from the picker under the list shows the new page from its top.
const roster = useTemplateRef<HTMLElement>('roster')
function choosePage(next: number) {
  page.value = next
  nextTick(() => {
    const top = roster.value
    if (!top || top.getBoundingClientRect().top >= 0) return
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    top.scrollIntoView({ block: 'start', behavior: instant ? 'instant' : 'smooth' })
  })
}

function enrolledText(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return enrolledDate.format(parsed)
}

const sortButton = 'inline-flex min-h-11 items-center gap-1 rounded-sm hover:text-highlighted md:min-h-0'
</script>

<template>
  <section
    ref="roster"
    class="scroll-mt-[calc(var(--pinned-header-height)+1rem)] overflow-hidden rounded-xl border border-default bg-default shadow-xs"
    data-testid="course-students"
    :aria-labelledby="`roster-${course.id}`"
  >
    <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 md:px-5">
      <h3 :id="`roster-${course.id}`" class="text-sm font-semibold text-highlighted">
        Students
        <span class="ml-1 font-normal text-muted tabular-nums" data-testid="overview-student-count" aria-live="polite">
          {{ students.length === course.students.length ? course.students.length : `${students.length} of ${course.students.length}` }}
        </span>
      </h3>
      <ul class="flex gap-3 text-xs text-muted" aria-label="Module ring colours">
        <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-xs bg-emerald-700" aria-hidden="true" />Mastered</li>
        <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-xs bg-brand-500" aria-hidden="true" />Open</li>
        <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-xs bg-ink-300" aria-hidden="true" />Closed</li>
      </ul>
    </div>
    <!-- The pages lead the list, so the range and the way to the next page are seen first; the
         picker repeats under the list, so the end of a long page is not a scroll from it. -->
    <div
      v-if="students.length && shown.pageCount > 1"
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-default px-4 py-2 md:px-5"
    >
      <!-- On a phone the picker's "Page 2 of 5" says where the list is, so the bar stays one row. -->
      <p class="text-sm text-muted tabular-nums max-sm:hidden">Showing {{ shown.from }}–{{ shown.to }} of {{ students.length }}</p>
      <PagePicker :model-value="shown.page" :page-count="shown.pageCount" label="Pages of students" @update:model-value="choosePage" />
    </div>
    <div v-if="!course.students.length" class="border-t border-default px-4 py-12 text-center md:px-5">
      <p class="text-sm font-medium text-highlighted">No students enrolled yet</p>
      <p class="mt-1 text-sm text-muted">Students show here once they enroll in {{ course.title }}.</p>
    </div>
    <div v-else-if="!students.length" class="border-t border-default px-4 py-12 text-center md:px-5">
      <p class="text-sm font-medium text-highlighted">No students match these filters</p>
      <p class="mt-1 text-sm text-muted">Try a different search, or clear a filter above.</p>
    </div>
    <!-- Below md each row stacks into a block, so nothing is squeezed or cut off on a phone. -->
    <table v-else class="w-full border-collapse text-left text-sm text-default max-md:block">
      <thead class="border-y border-default bg-ink-50 text-xs text-muted max-md:block">
        <tr class="max-md:flex max-md:flex-wrap">
          <th scope="col" class="px-4 py-2 font-medium md:pl-5" :aria-sort="ariaSort('displayName')">
            <button type="button" :class="sortButton" @click="toggleSort('displayName')">
              Student<span v-if="sort.key === 'displayName'" aria-hidden="true">{{ sort.asc ? '↑' : '↓' }}</span>
            </button>
          </th>
          <th scope="col" class="px-3 py-2 font-medium" :aria-sort="ariaSort('studentNumber')">
            <button type="button" :class="sortButton" @click="toggleSort('studentNumber')">
              Number<span v-if="sort.key === 'studentNumber'" aria-hidden="true">{{ sort.asc ? '↑' : '↓' }}</span>
            </button>
          </th>
          <th scope="col" class="px-3 py-2 font-medium" :aria-sort="ariaSort('progress')">
            <button type="button" :class="sortButton" @click="toggleSort('progress')">
              Progress<span v-if="sort.key === 'progress'" aria-hidden="true">{{ sort.asc ? '↑' : '↓' }}</span>
            </button>
          </th>
          <th scope="col" class="hidden px-3 py-2 font-medium lg:table-cell">
            Current module
          </th>
          <th scope="col" class="hidden px-3 py-2 font-medium md:table-cell" :aria-sort="ariaSort('enrolledAt')">
            <button type="button" :class="sortButton" @click="toggleSort('enrolledAt')">
              Enrolled<span v-if="sort.key === 'enrolledAt'" aria-hidden="true">{{ sort.asc ? '↑' : '↓' }}</span>
            </button>
          </th>
          <th scope="col" class="px-4 py-2 font-medium max-md:hidden md:pr-5">
            <span class="sr-only">Review</span>
          </th>
        </tr>
      </thead>
      <tbody class="max-md:block">
        <tr
          v-for="{ student, moduleName } in shown.students"
          :key="student.studentNumber"
          class="border-t border-default first:border-t-0 hover:bg-ink-50/60 max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:px-4 max-md:py-3"
        >
          <td class="px-4 py-3 max-md:col-span-2 max-md:p-0 md:pl-5">
            <div class="flex items-center gap-3">
              <StudentPortrait class="size-9" />
              <div class="min-w-0">
                <p class="font-medium text-highlighted [overflow-wrap:anywhere]">{{ student.displayName }}</p>
                <p class="text-xs text-muted [overflow-wrap:anywhere]">{{ student.email }}</p>
              </div>
            </div>
          </td>
          <td class="px-3 py-3 max-md:p-0 max-md:pt-2">
            <p class="font-mono text-sm whitespace-nowrap">{{ student.studentNumber }}</p>
            <p class="text-xs whitespace-nowrap text-muted" data-testid="student-campus">{{ student.campus ?? 'No campus yet' }}</p>
          </td>
          <td class="px-3 py-3 max-md:p-0 max-md:pt-2" data-testid="student-progress">
            <div class="flex items-center gap-3">
              <ModuleRing :student="student" :modules="course.modules" />
              <div class="flex w-24 flex-col gap-1.5">
                <p class="text-sm font-medium whitespace-nowrap tabular-nums text-highlighted">
                  {{ student.progress.percent }}%
                  <span class="text-xs font-normal text-muted">· {{ student.progress.mastered }}/{{ student.progress.total }}</span>
                </p>
                <span class="block h-1 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
                  <span class="block h-full rounded-full" :class="student.progress.percent === 100 ? 'bg-emerald-700' : 'bg-brand-500'" :style="{ width: `${student.progress.percent}%` }" />
                </span>
              </div>
            </div>
          </td>
          <td class="hidden px-3 py-3 lg:table-cell">
            <span v-if="moduleName" class="text-ink-700">{{ moduleName }}</span>
            <span v-else class="text-muted">{{ student.progress.percent === 100 ? 'Finished' : 'None open' }}</span>
          </td>
          <td class="hidden px-3 py-3 whitespace-nowrap text-ink-700 md:table-cell">
            <time :datetime="student.enrolledAt">{{ enrolledText(student.enrolledAt) }}</time>
          </td>
          <td class="px-4 py-3 text-right whitespace-nowrap max-md:col-span-2 max-md:p-0 max-md:pt-2 max-md:text-left md:pr-5">
            <NuxtLink
              :to="{ path: `/review/${student.studentNumber}`, query: carriedFrom(from) }"
              class="inline-flex min-h-11 items-center gap-1 rounded-md border border-default px-3 text-sm font-medium text-highlighted hover:border-brand-300 hover:bg-brand-50 md:min-h-8"
              :aria-label="`Review ${student.displayName}'s work`"
            >
              Review
              <UIcon name="i-lucide-chevron-right" class="size-4 text-ink-500" aria-hidden="true" />
            </NuxtLink>
          </td>
        </tr>
      </tbody>
    </table>
    <div
      v-if="students.length && shown.pageCount > 1"
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-default px-4 py-3 md:px-5"
    >
      <p class="text-sm text-muted tabular-nums">Showing {{ shown.from }}–{{ shown.to }} of {{ students.length }}</p>
      <PagePicker :model-value="shown.page" :page-count="shown.pageCount" label="Pages of students, below the list" @update:model-value="choosePage" />
    </div>
  </section>
</template>
