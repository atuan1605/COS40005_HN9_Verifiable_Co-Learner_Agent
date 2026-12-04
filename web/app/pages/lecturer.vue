<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import UnavailableNotice from '~/components/UnavailableNotice.vue'
import type { LecturerCourse, LecturerResponse } from '#shared/lecturer'
import ClassOverview from '~/components/lecturer/ClassOverview.vue'
import CourseEditor from '~/components/lecturer/CourseEditor.vue'
import CourseInsightsPanel from '~/components/lecturer/CourseInsightsPanel.vue'
import LecturerHeader from '~/components/lecturer/LecturerHeader.vue'
import StudentFilters from '~/components/lecturer/StudentFilters.vue'
import StudentRoster from '~/components/lecturer/StudentRoster.vue'
import { lecturerPlaceQuery, readLecturerPlace, reviewFrom, type LecturerPlace } from '~/lecturer/place'
import { filterStudents, isFiltering } from '~/lecturer/student-filters'
import { lecturerTabs } from '~/lecturer/tabs'
import { dateTimeText, zoneText } from '~/staff/local-time'

definePageMeta({ middleware: 'signed-in' })

// The lecturer's place (the tab, the student filters, and on Insights the chosen module and its
// page) is the URL's query, so a reload, the back button and a shared link land on it.
const route = useRoute()
const router = useRouter()

const { data, error, status, refresh } = useFetch<LecturerResponse>('/api/lecturer', {
  key: 'lecturer-courses',
  lazy: true,
  getCachedData: () => undefined,
})
const courses = computed(() => data.value?.courses ?? [])
const moduleIds = computed(() => courses.value.flatMap(course => course.modules.map(module => module.id)))
const urlPlace = computed(() => readLecturerPlace(route.query, moduleIds.value))
const pane = computed(() => urlPlace.value.tab)
// The Course editor loads a course of its own; the other tabs read the response.
const readsCourses = computed(() => pane.value !== 'editor')
// Declared after `pane`: the server resolves the title while setup runs.
const paneLabel = computed(() => lecturerTabs.find(tab => tab.key === pane.value)!.label)
useHead({ title: () => `${paneLabel.value} · Lecturer` })

// One set of filters for the Students and Insights tabs, so switching between them keeps them.
// They and the chosen module and page follow the URL, and write back to it.
const filters = ref(urlPlace.value.filters)
const stop = ref(urlPlace.value.stop)
const page = ref(urlPlace.value.page)
const placeKey = (place: LecturerPlace) => JSON.stringify(lecturerPlaceQuery(place))
const shownPlace = (): LecturerPlace => ({ tab: pane.value, filters: filters.value, stop: stop.value, page: page.value })

// The URL moved (Back, a tab, a link, or the courses arriving to check its modules against).
// Only a part that changed is set, so an unchanged filter does not reset the page of students.
watch(urlPlace, (place) => {
  if (JSON.stringify(place.filters) !== JSON.stringify(filters.value)) filters.value = place.filters
  stop.value = place.stop
  page.value = place.page
})

// The lecturer moved: the current history entry is replaced, so Back leaves the page rather than
// stepping through edits, and typing in the search waits until it pauses.
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch([filters, stop, page], ([now], [before]) => {
  clearTimeout(searchTimer)
  const write = () => {
    if (placeKey(shownPlace()) !== placeKey(urlPlace.value)) router.replace({ query: lecturerPlaceQuery(shownPlace()) })
  }
  if (now.search !== before.search) searchTimer = setTimeout(write, 400)
  else write()
})
onBeforeUnmount(() => clearTimeout(searchTimer))

// A Staff review link carries the place on screen, search typed in the last moment included.
const from = computed(() => reviewFrom(shownPlace()))

// Leaving before the search's pause would lose it from this history entry, so Back would return
// without it. The navigation is already under way, so the entry is rewritten in place: a router
// replace now would cancel it. The router copies `current` from the entry when it pushes.
onBeforeRouteLeave(() => {
  if (placeKey(shownPlace()) === placeKey(urlPlace.value)) return
  clearTimeout(searchTimer)
  const href = router.resolve({ query: lecturerPlaceQuery(shownPlace()) })
  window.history.replaceState({ ...window.history.state, current: href.fullPath }, '', href.href)
})
// While the header's phone menu is open, the page under it is inert, so only the menu takes focus.
const menuOpen = ref(false)

const studentViews = computed(() => courses.value.map(course => ({
  course,
  students: filterStudents(course.modules, course.students, filters.value),
})))

const historyLabels: Record<string, string> = {
  seeded: 'Course seeded',
  course_spec_imported: 'Course spec published',
}
const drafts = reactive<Record<string, number>>({})
const saving = ref<string | null>(null)
const notice = ref('')
const saveError = ref('')
const importing = ref(false)

async function importSpec(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || importing.value || saving.value) return
  importing.value = true
  notice.value = ''
  saveError.value = ''
  try {
    await $fetch('/api/lecturer/spec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: await file.text(),
    })
    data.value = await $fetch<LecturerResponse>('/api/lecturer')
    delete drafts.intro_python
    notice.value = 'Course spec imported.'
  }
  catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode
    saveError.value = statusCode === 400
      ? 'Choose a valid JSON course spec for the Python course.'
      : 'Could not import the course spec.'
  }
  finally {
    importing.value = false
  }
}

function percentage(value: number) {
  return new Intl.NumberFormat('en', { style: 'percent', maximumSignificantDigits: 15 }).format(value)
}

async function saveThreshold(course: LecturerCourse) {
  if (saving.value || importing.value) return
  saving.value = course.id
  notice.value = ''
  saveError.value = ''
  try {
    const threshold = (drafts[course.id] ?? course.masteryThreshold * 100) / 100
    data.value = await $fetch<LecturerResponse>('/api/lecturer', {
      method: 'POST',
      body: { courseId: course.id, threshold },
    })
    delete drafts[course.id]
    notice.value = 'Mastery threshold saved.'
  }
  catch {
    saveError.value = 'Could not save the mastery threshold.'
  }
  finally {
    saving.value = null
  }
}
// Course history times are in the viewer's zone. It is UTC until the page mounts, so the server and
// the browser's first render draw the same text.
const timeZone = useViewerTimeZone()
</script>

<template>
  <div class="lecturer-page flex min-h-dvh flex-col bg-muted">
    <LecturerHeader :tab="pane" :filters="filters" @menu="menuOpen = $event" />

    <main :inert="menuOpen" class="phone-safe-bottom mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-4 md:p-8">
      <h1 class="sr-only">{{ paneLabel }}</h1>

      <CourseEditor v-if="pane === 'editor'" course-id="intro_python" />
      <template v-else-if="readsCourses">
        <PageLoading v-if="status === 'pending' && !data" label="Opening your courses" />
        <p v-else-if="error?.statusCode === 403" role="alert" class="text-sm text-default">
          This page is for lecturers.
        </p>
        <UnavailableNotice v-else-if="error" :pending="status === 'pending'" @retry="refresh()">
          Courses are unavailable right now.
        </UnavailableNotice>
        <div v-else-if="!courses.length" class="rounded-xl border border-default bg-default px-6 py-16 text-center shadow-xs">
          <p class="text-sm font-medium text-highlighted">You have no courses yet</p>
          <p class="mt-1 text-sm text-muted">Courses you own show here with their students.</p>
        </div>

        <template v-else-if="pane === 'students'">
          <!-- One course (the usual case) reads figures, then the filters, then the students they
               leave. With several, the one filter bar that narrows them all goes first. -->
          <StudentFilters v-if="studentViews.length > 1" v-model="filters" :courses="courses" />
          <section
            v-for="{ course, students } in studentViews"
            :key="course.id"
            class="flex flex-col gap-4"
            :aria-label="course.title"
          >
            <h2 class="text-xl font-semibold tracking-tight text-highlighted">{{ course.title }}</h2>
            <ClassOverview :course="course" :students="students" />
            <StudentFilters v-if="studentViews.length === 1" v-model="filters" :courses="courses" />
            <p role="status" class="-mb-2 text-sm text-muted tabular-nums">
              {{ isFiltering(filters) ? `Showing ${students.length} of ${course.students.length} students` : `${course.students.length} ${course.students.length === 1 ? 'student' : 'students'}` }}
            </p>
            <StudentRoster :course="course" :students="students" :from="from" />
          </section>
        </template>

        <CourseInsightsPanel
          v-else-if="pane === 'insights'"
          v-model="filters"
          v-model:stop="stop"
          v-model:page="page"
          :courses="courses"
          :from="from"
        />

        <template v-else>
          <p v-if="notice" role="status" class="text-sm text-default">{{ notice }}</p>
          <p v-if="saveError" role="alert" class="text-sm text-rose-700">{{ saveError }}</p>
          <section
            v-for="course in courses"
            :key="course.id"
            class="flex flex-col gap-4"
            :aria-label="`Settings for ${course.title}`"
          >
            <h2 class="text-lg font-semibold tracking-tight text-highlighted">{{ course.title }}</h2>
            <div class="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-[1fr_1fr_2fr]">
              <form class="rounded-xl border border-default bg-default p-5 shadow-xs" @submit.prevent="saveThreshold(course)">
                <h3 class="text-sm font-semibold text-highlighted">Mastery threshold</h3>
                <p class="mt-1 text-sm text-muted">Current threshold {{ percentage(course.masteryThreshold) }}</p>
                <div class="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    :value="drafts[course.id] ?? percentage(course.masteryThreshold).replace('%', '')"
                    @input="drafts[course.id] = ($event.target as HTMLInputElement).valueAsNumber"
                    type="number"
                    min="50"
                    max="99"
                    step="any"
                    required
                    aria-label="Mastery threshold (%)"
                    class="min-h-11 w-24 rounded-md border border-default bg-default px-3 text-default"
                  >
                  <span class="text-sm text-muted" aria-hidden="true">%</span>
                  <button
                    type="submit"
                    :disabled="saving !== null || importing"
                    class="ml-auto min-h-11 rounded-md bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
                  >
                    {{ saving === course.id ? 'Saving…' : 'Save threshold' }}
                  </button>
                </div>
              </form>
              <div v-if="course.id === 'intro_python'" class="rounded-xl border border-default bg-default p-5 shadow-xs">
                <h3 class="text-sm font-semibold text-highlighted">Course spec</h3>
                <p class="mt-1 text-sm text-muted">Modules, quizzes and exercises as one JSON file.</p>
                <!-- One row at every width: the heading names the spec, so the buttons need only
                     the verb, and they split the row evenly. -->
                <div class="mt-3 grid grid-cols-2 gap-2">
                  <a
                    href="/api/lecturer/spec?courseId=intro_python"
                    download="intro_python.json"
                    aria-label="Export course spec"
                    class="inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-md border border-default px-3 text-sm font-medium text-highlighted hover:bg-ink-50 md:min-h-9"
                  >
                    <UIcon name="i-lucide-download" class="size-4 shrink-0" aria-hidden="true" />
                    Export
                  </a>
                  <!-- The browser's own file button is drawn in the browser's language, so the
                       input is hidden and this label is the visible English button. -->
                  <label
                    class="inline-flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-default px-3 text-sm font-medium text-highlighted hover:bg-ink-50 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600 md:min-h-9"
                    :class="importing || saving !== null ? 'pointer-events-none opacity-60' : ''"
                  >
                    <UIcon name="i-lucide-upload" class="size-4 shrink-0" aria-hidden="true" />
                    {{ importing ? 'Importing…' : 'Import' }}
                    <input
                      type="file"
                      accept=".json,application/json"
                      aria-label="Import course spec"
                      :disabled="importing || saving !== null"
                      class="sr-only"
                      @change="importSpec"
                    >
                  </label>
                </div>
              </div>
              <section class="rounded-xl border border-default bg-default shadow-xs p-5 md:col-span-2 xl:col-span-1">
                <h3 class="text-sm font-semibold text-highlighted">Course history</h3>
                <p class="text-xs text-muted">Times in {{ zoneText(timeZone) }}</p>
                <p v-if="!course.history.length" class="mt-3 text-sm text-muted">No course history yet.</p>
                <ul v-else class="mt-1 max-h-64 divide-y divide-default overflow-y-auto">
                  <li
                    v-for="(entry, index) in course.history"
                    :key="index"
                    class="py-2.5 text-sm"
                  >
                    <p class="text-default">
                      <template v-if="entry.previousThreshold !== undefined && entry.masteryThreshold !== undefined">
                        Mastery threshold changed from {{ percentage(entry.previousThreshold) }} to {{ percentage(entry.masteryThreshold) }}
                      </template>
                      <template v-else>{{ historyLabels[entry.action] ?? entry.action }}</template>
                    </p>
                    <p class="text-xs text-muted [overflow-wrap:anywhere]">{{ entry.actorEmail }}, <time :datetime="entry.time">{{ dateTimeText(entry.time, timeZone) }}</time></p>
                  </li>
                </ul>
              </section>
            </div>
          </section>
        </template>
      </template>
    </main>
  </div>
</template>
