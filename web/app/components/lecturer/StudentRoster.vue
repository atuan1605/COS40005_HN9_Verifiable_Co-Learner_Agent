<script setup lang="ts">
import type { EnrollmentRequest, LecturerCourse, LecturerStudent } from '#shared/lecturer'
import { messageFrom } from '~/admin/message'
import AddStudent from '~/components/lecturer/AddStudent.vue'
import InterviewControls from '~/components/lecturer/InterviewControls.vue'
import InterviewStatus from '~/components/lecturer/InterviewStatus.vue'
import ModuleRing from '~/components/lecturer/ModuleRing.vue'
import PagePicker from '~/components/lecturer/PagePicker.vue'
import StudentPortrait from '~/components/lecturer/StudentPortrait.vue'
import { carriedFrom } from '~/lecturer/place'
import { studentPage } from '~/lecturer/course-insights'
import type { LecturerInterviews } from '~/lecturer/interviews'
import { interviewStartMinutes } from '#shared/interview'
import { defaultRosterSort, rosterSortOf, rosterSortOptions, rosterSortValue, sortRoster, toggledSort, type RosterSort, type RosterSortKey } from '~/lecturer/roster-sort'
import { currentModule } from '~/lecturer/student-filters'

// A course's enrolled students, sorted on the page and shown a page at a time. The page is the
// lecturer's place, kept in the URL by the page, so Back from a Staff review returns to it.
// From md it is a table sorted from its column headers; below md each student is one card that is
// itself the link to their Staff review, sorted from a Sort select. Progress is one ring of the
// student's modules (the header's key says which colour is which state) beside the percentage and
// how many modules are mastered.
const props = defineProps<{
  course: LecturerCourse
  // The enrolled students the tab's filters leave.
  students: LecturerStudent[]
  // The lecturer's place, carried to the Staff review so its Back link returns here.
  from: string
  // The Interview locks, shown beside each student where the page gives them.
  interviews?: LecturerInterviews
  // The server's clock now, for the minutes left to start.
  now?: number
}>()
// The course's students changed, so the page reads them again.
const emit = defineEmits<{ enrollment: [] }>()
const minutes = ref<number | string>(interviewStartMinutes.default)
const page = defineModel<number>('page', { required: true })
// Enough rows to compare at a glance, few enough that the page picker stays near them.
const studentsPerPage = 25

const enrolledDate = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

// One sort for both layouts: the table's headers on a desktop, the Sort select on a phone.
const sort = ref<RosterSort>(defaultRosterSort)
function sortBy(next: RosterSort) {
  sort.value = next
  page.value = 1
}
const sortModel = computed({
  get: () => rosterSortValue(sort.value),
  set: (value: string) => sortBy(rosterSortOf(value)),
})

function ariaSort(key: RosterSortKey): 'none' | 'ascending' | 'descending' {
  if (sort.value.key !== key) return 'none'
  return sort.value.asc ? 'ascending' : 'descending'
}
// The header's icon: both arrows on a column it could sort by, one on the column it sorts by.
function sortIcon(key: RosterSortKey): string {
  if (sort.value.key !== key) return 'i-lucide-chevrons-up-down'
  return sort.value.asc ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'
}

const moduleNames = computed(() => new Map(props.course.modules.map(module => [module.id, module.name])))
const sorted = computed(() => sortRoster(props.students, sort.value).map((student) => {
  const moduleId = currentModule(props.course.modules, student)
  return { student, moduleName: moduleId ? moduleNames.value.get(moduleId) ?? moduleId : null }
}))

const shown = computed(() => studentPage(sorted.value, page.value, studentsPerPage))

// Other filters leave other students, so the list starts again from its first page.
watch(() => props.students.map(student => student.studentNumber).join(), () => { page.value = 1 })

// Choosing a page shows the new page from its top, if the list's top has scrolled away.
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

// Adding by email opens under the heading; removing asks first, at the screen's foot.
const adding = ref(false)
const notice = ref('')
function added(name: string) {
  adding.value = false
  notice.value = `${name} was added to the course.`
  emit('enrollment')
}

const removing = ref<LecturerStudent | null>(null)
const removeBusy = ref(false)
const removeError = ref('')
const keepButton = useTemplateRef<HTMLButtonElement>('keepButton')
function askToRemove(student: LecturerStudent) {
  removing.value = student
  removeError.value = ''
  notice.value = ''
  nextTick(() => keepButton.value?.focus())
}
async function remove() {
  const student = removing.value
  if (!student || removeBusy.value) return
  removeBusy.value = true
  removeError.value = ''
  try {
    const body: EnrollmentRequest = { action: 'remove', courseId: props.course.id, studentNumber: student.studentNumber }
    await $fetch('/api/lecturer/students', { method: 'POST', body })
    removing.value = null
    notice.value = `${student.displayName} was removed from the course.`
    emit('enrollment')
  }
  catch (error) {
    removeError.value = messageFrom(error, 'The student could not be removed. Try again.')
  }
  finally {
    removeBusy.value = false
  }
}

const columns = [
  { key: 'displayName', label: 'Student', class: 'pl-5' },
  { key: 'studentNumber', label: 'Number', class: '' },
  { key: 'progress', label: 'Progress', class: '' },
] as const
const reviewLabel = (student: LecturerStudent) =>
  `Review ${student.displayName}'s work, ${student.studentNumber}, Course progress ${student.progress.percent}%`
// The sort icon sits in the field's left padding, so the text starts after it.
const selectUi = {
  base: 'min-h-11 rounded-md border border-default bg-default ps-9 pe-8 text-base/6 text-default ring-0',
  leading: 'ps-3',
  leadingIcon: 'size-4 text-ink-500',
  item: 'min-h-11 items-center text-base',
}
</script>

<template>
  <section
    ref="roster"
    class="scroll-mt-[calc(var(--pinned-header-height)+1rem)] overflow-hidden rounded-xl border border-default bg-default shadow-xs"
    data-testid="course-students"
    :aria-labelledby="`roster-${course.id}`"
  >
    <!-- The heading with the ring colours' key beside it; on a phone the Sort select runs across
         the card under them, like the search above it. From md the table's headers sort. -->
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-3 px-4 py-3 md:gap-x-6 md:px-5">
      <h3 :id="`roster-${course.id}`" class="text-base font-semibold text-highlighted">
        Students
        <span class="ml-1 font-normal text-muted tabular-nums" data-testid="overview-student-count" aria-live="polite">
          {{ students.length === course.students.length ? course.students.length : `${students.length} of ${course.students.length}` }}
        </span>
      </h3>
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-2 rounded-md border border-default px-3 text-sm font-medium text-highlighted hover:border-brand-300 hover:bg-brand-50 max-md:order-last max-md:w-full max-md:justify-center md:min-h-9"
        :aria-expanded="adding"
        @click="adding = !adding; notice = ''"
      >
        <UIcon name="i-lucide-user-plus" class="size-4" aria-hidden="true" />
        Add student
      </button>
      <ul class="ml-auto flex gap-2 text-[0.6875rem] text-muted md:gap-3 md:text-xs" aria-label="Module ring colours">
        <li class="flex items-center gap-1 md:gap-1.5"><span class="size-2 rounded-xs bg-emerald-700 md:size-2.5" aria-hidden="true" />Mastered</li>
        <li class="flex items-center gap-1 md:gap-1.5"><span class="size-2 rounded-xs bg-brand-500 md:size-2.5" aria-hidden="true" />Open</li>
        <li class="flex items-center gap-1 md:gap-1.5"><span class="size-2 rounded-xs bg-ink-300 md:size-2.5" aria-hidden="true" />Closed</li>
      </ul>
      <!-- A phone has no column headers to sort from, so one named list of orders stands in. -->
      <USelect
        v-if="students.length > 1"
        v-model="sortModel"
        :items="[...rosterSortOptions]"
        aria-label="Sort students"
        color="neutral"
        icon="i-lucide-arrow-up-down"
        :ui="selectUi"
        class="w-full md:hidden"
      />
    </div>

    <p v-if="notice" role="status" class="px-4 pb-3 text-sm text-emerald-800 md:px-5">{{ notice }}</p>
    <AddStudent v-if="adding" :course="course" @added="added" @close="adding = false" />

    <div v-if="!course.students.length" class="border-t border-default px-4 py-12 text-center md:px-5">
      <p class="text-sm font-medium text-highlighted">No students enrolled yet</p>
      <p class="mt-1 text-sm text-muted">Students show here once they enroll in {{ course.title }}, or once you add them by email.</p>
    </div>
    <div v-else-if="!students.length" class="border-t border-default px-4 py-12 text-center md:px-5">
      <p class="text-sm font-medium text-highlighted">No students match these filters</p>
      <p class="mt-1 text-sm text-muted">Try a different search, or clear a filter above.</p>
    </div>
    <InterviewControls
      v-if="interviews && course.students.length"
      v-model:minutes="minutes"
      :course="course"
      :interviews="interviews"
    />
    <template v-if="course.students.length && students.length">
      <!-- The pages lead the list, so the range and the way to the next page are seen first. -->
      <div
        v-if="shown.pageCount > 1"
        class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-default px-4 py-2 md:px-5"
      >
        <!-- On a phone the picker's highlighted number says where the list is, so the bar stays one row. -->
        <p class="text-sm text-muted tabular-nums max-sm:hidden">Showing {{ shown.from }}–{{ shown.to }} of {{ students.length }}</p>
        <PagePicker :model-value="shown.page" :page-count="shown.pageCount" label="Pages of students" @update:model-value="choosePage" />
      </div>

      <!-- Phones: each card is the link to the student's Staff review. -->
      <ul class="divide-y divide-default border-t border-default md:hidden">
        <li v-for="{ student, moduleName } in shown.students" :key="student.studentNumber">
          <NuxtLink
            :to="{ path: `/review/${student.studentNumber}`, query: carriedFrom(from) }"
            class="flex items-center gap-3 px-4 py-3 hover:bg-ink-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
            :aria-label="reviewLabel(student)"
            data-testid="student-progress"
          >
            <!-- No portrait: every student has the same default one, and the name needs the width. -->
            <!-- Spans, not p: the global p { text-wrap: pretty } would undo truncate's nowrap. -->
            <div class="min-w-0 flex-1">
              <span class="block truncate font-medium text-highlighted">{{ student.displayName }}</span>
              <span class="block truncate text-xs text-muted">
                <span class="tabular-nums">{{ student.studentNumber }}</span>
                <span data-testid="student-campus"> · {{ student.campus ?? 'No campus yet' }}</span>
              </span>
              <span class="mt-1 block truncate text-xs text-ink-700">
                {{ moduleName ?? (student.progress.percent === 100 ? 'Finished the course' : 'No module open') }}
              </span>
            </div>
            <ModuleRing :student="student" :modules="course.modules" class="size-9!" />
            <div class="w-14 shrink-0 text-right whitespace-nowrap">
              <span class="block text-sm font-semibold text-highlighted tabular-nums">{{ student.progress.percent }}%</span>
              <span class="block text-xs text-muted tabular-nums">{{ student.progress.mastered }} of {{ student.progress.total }}</span>
            </div>
            <UIcon name="i-lucide-chevron-right" class="-ml-1 size-5 shrink-0 text-ink-400" aria-hidden="true" />
          </NuxtLink>
          <!-- Outside the link, so the Interview button is a target of its own. -->
          <div class="flex items-center gap-2 px-4 pb-3">
            <InterviewStatus v-if="interviews" :student="student" :interviews="interviews" :minutes="minutes" :now="now ?? 0" />
            <button
            type="button"
            class="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-default text-ink-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
            :aria-label="`Remove ${student.displayName} from the course`"
            title="Remove from course"
            @click="askToRemove(student)"
          >
            <UIcon name="i-lucide-user-minus" class="size-4" aria-hidden="true" />
          </button>
          </div>
        </li>
      </ul>

      <!-- From md: a table, sorted from its column headers. -->
      <table class="w-full border-collapse text-left text-sm text-default max-md:hidden">
        <thead class="border-y border-default bg-ink-50 text-xs text-muted">
          <tr>
            <th
              v-for="column in columns"
              :key="column.key"
              scope="col"
              class="px-3 py-1 font-medium"
              :class="column.class"
              :aria-sort="ariaSort(column.key)"
            >
              <button
                type="button"
                class="group -mx-1.5 inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 hover:bg-ink-100 hover:text-highlighted"
                :class="sort.key === column.key ? 'text-highlighted' : ''"
                @click="sortBy(toggledSort(sort, column.key))"
              >
                {{ column.label }}
                <UIcon
                  :name="sortIcon(column.key)"
                  class="size-3.5"
                  :class="sort.key === column.key ? 'text-brand-700' : 'text-ink-400 group-hover:text-ink-600'"
                  aria-hidden="true"
                />
              </button>
            </th>
            <th scope="col" class="hidden px-3 py-1 font-medium lg:table-cell">Current module</th>
            <th v-if="interviews" scope="col" class="px-3 py-1 font-medium">Interview</th>
            <th scope="col" class="px-3 py-1 font-medium" :class="interviews ? 'max-xl:hidden' : ''" :aria-sort="ariaSort('enrolledAt')">
              <button
                type="button"
                class="group -mx-1.5 inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 hover:bg-ink-100 hover:text-highlighted"
                :class="sort.key === 'enrolledAt' ? 'text-highlighted' : ''"
                @click="sortBy(toggledSort(sort, 'enrolledAt'))"
              >
                Enrolled
                <UIcon
                  :name="sortIcon('enrolledAt')"
                  class="size-3.5"
                  :class="sort.key === 'enrolledAt' ? 'text-brand-700' : 'text-ink-400 group-hover:text-ink-600'"
                  aria-hidden="true"
                />
              </button>
            </th>
            <th scope="col" class="px-5 py-1"><span class="sr-only">Review</span></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="{ student, moduleName } in shown.students"
            :key="student.studentNumber"
            class="border-t border-default first:border-t-0 hover:bg-ink-50/60"
          >
            <td class="py-3 pr-3 pl-5">
              <div class="flex items-center gap-3">
                <StudentPortrait class="size-9 max-lg:hidden" />
                <div class="min-w-20">
                  <p class="font-medium text-highlighted [overflow-wrap:anywhere]">{{ student.displayName }}</p>
                  <p class="text-xs text-muted [overflow-wrap:anywhere]">{{ student.email }}</p>
                </div>
              </div>
            </td>
            <td class="px-3 py-3">
              <p class="whitespace-nowrap text-ink-700 tabular-nums">{{ student.studentNumber }}</p>
              <p class="text-xs whitespace-nowrap text-muted" data-testid="student-campus">{{ student.campus ?? 'No campus yet' }}</p>
            </td>
            <td class="px-3 py-3" data-testid="student-progress">
              <div class="flex items-center gap-3">
                <ModuleRing :student="student" :modules="course.modules" class="size-10!" />
                <div class="whitespace-nowrap">
                  <span class="block font-semibold text-highlighted tabular-nums">{{ student.progress.percent }}%</span>
                  <span class="block text-xs text-muted tabular-nums">{{ student.progress.mastered }} of {{ student.progress.total }} mastered</span>
                </div>
              </div>
            </td>
            <td class="hidden px-3 py-3 lg:table-cell">
              <span v-if="moduleName" class="text-ink-700">{{ moduleName }}</span>
              <span v-else class="text-muted">{{ student.progress.percent === 100 ? 'Finished' : 'None open' }}</span>
            </td>
            <td v-if="interviews" class="px-3 py-3">
              <div class="flex min-w-28 flex-col items-start gap-1 xl:flex-row xl:items-center xl:justify-between xl:gap-3">
                <InterviewStatus :student="student" :interviews="interviews" :minutes="minutes" :now="now ?? 0" />
              </div>
            </td>
            <td class="px-3 py-3 whitespace-nowrap text-ink-700" :class="interviews ? 'max-xl:hidden' : ''">
              <time :datetime="student.enrolledAt">{{ enrolledText(student.enrolledAt) }}</time>
            </td>
            <td class="py-3 pr-5 pl-3 text-right whitespace-nowrap">
              <NuxtLink
                :to="{ path: `/review/${student.studentNumber}`, query: carriedFrom(from) }"
                class="inline-flex min-h-8 items-center gap-1 rounded-md border border-default px-3 text-sm font-medium text-highlighted hover:border-brand-300 hover:bg-brand-50"
                :aria-label="`Review ${student.displayName}'s work`"
              >
                Review
                <UIcon name="i-lucide-chevron-right" class="size-4 text-ink-500" aria-hidden="true" />
              </NuxtLink>
              <button
                type="button"
                class="ml-2 inline-flex size-8 items-center justify-center rounded-md border border-default align-middle text-ink-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                :aria-label="`Remove ${student.displayName} from the course`"
                title="Remove from course"
                @click="askToRemove(student)"
              >
                <UIcon name="i-lucide-user-minus" class="size-4" aria-hidden="true" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </template>

    <div
      v-if="removing"
      role="alertdialog"
      aria-labelledby="remove-student-question"
      class="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md flex-col gap-3 rounded-xl border border-rose-300 bg-paper p-4 shadow-lg"
      @keydown.esc="removing = null"
    >
      <div id="remove-student-question" class="flex flex-col gap-1 [overflow-wrap:anywhere]">
        <p class="text-sm font-medium text-highlighted">Remove {{ removing.displayName }} ({{ removing.studentNumber }}) from the course?</p>
        <p class="text-sm text-ink-700">They can no longer open the course. Their work is kept, and is back if you add them again.</p>
      </div>
      <p v-if="removeError" role="alert" class="text-sm text-rose-700">{{ removeError }}</p>
      <div class="grid grid-cols-2 gap-2">
        <button ref="keepButton" type="button" class="min-h-11 rounded-md border border-default px-4 text-sm font-medium text-highlighted hover:bg-ink-50" @click="removing = null">Keep student</button>
        <button type="button" class="min-h-11 rounded-md bg-rose-700 px-4 text-sm font-medium text-paper hover:bg-rose-800 disabled:opacity-50" :disabled="removeBusy" @click="remove">{{ removeBusy ? 'Removing…' : 'Remove' }}</button>
      </div>
    </div>
  </section>
</template>
