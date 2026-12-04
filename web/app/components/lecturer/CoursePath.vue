<script setup lang="ts">
import type { LecturerCourse, LecturerStudent, ModuleMistakeKinds } from '#shared/lecturer'
import PagePicker from '~/components/lecturer/PagePicker.vue'
import StudentPortrait from '~/components/lecturer/StudentPortrait.vue'
import { carriedFrom } from '~/lecturer/place'
import { busiestStop, coursePath, listedStops, moduleMistakes, noStopChosen, pathStops, studentCountText, studentPage, type ChosenStop } from '~/lecturer/course-insights'

// The course as a list in course order, top to bottom, with a bar per module for how many students
// are working on it. Only the modules someone is on are listed until the lecturer asks for the
// empty ones too, so a course of a hundred modules stays short. The chosen module's students are
// listed beside it (under it on a phone), a page at a time. Under the list sit the module's common
// mistakes: its Mistake records by error kind over every enrolled student, which the filters can't
// narrow (the counts come with no student attached). The chosen module and page are the lecturer's place,
// kept in the URL by the page.
// from is the lecturer's place, carried to the Staff review so its Back link returns here.
const props = defineProps<{
  modules: LecturerCourse['modules']
  students: LecturerStudent[]
  mistakeKinds: ModuleMistakeKinds[]
  from: string
}>()
const chosen = defineModel<ChosenStop>('stop', { required: true })
const page = defineModel<number>('page', { required: true })

const stops = computed(() => pathStops(coursePath(props.modules, props.students)))
const tallest = computed(() => Math.max(1, ...stops.value.map(stop => stop.here.length)))
const showEmpty = ref(false)

// The module the lecturer picked; with none picked, the busiest one shows.
const current = computed(() => stops.value.find(stop => stop.id === chosen.value) ?? busiestStop(stops.value)!)

const shown = computed(() => studentPage(current.value.here, page.value))
const listing = computed(() => listedStops(stops.value, showEmpty.value, current.value.id))
// The chosen module's common mistakes; the stop for no module open has none.
const mistakes = computed(() => current.value.number ? moduleMistakes(props.modules, props.mistakeKinds, current.value.id) : null)
const largestMistake = computed(() => Math.max(1, ...(mistakes.value?.kinds.map(item => item.count) ?? [])))

function choose(id: ChosenStop) {
  chosen.value = id
  page.value = 1
}

// The chosen module may sit below the list's scrolled area; bring it into view within the list.
const list = ref<HTMLElement>()
onMounted(() => {
  const row = list.value?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (row && list.value) list.value.scrollTop = row.offsetTop - list.value.offsetTop - 8
})

// A change of filters starts from the first page, and lets go of a module it has emptied.
watch(() => props.students, () => {
  page.value = 1
  if (chosen.value && !stops.value.find(stop => stop.id === chosen.value)?.here.length) chosen.value = noStopChosen
})
</script>

<template>
  <section class="rounded-xl border border-default bg-default p-4 shadow-xs md:p-6" data-testid="course-path">
    <h3 class="text-base font-semibold text-highlighted">Where each student is now</h3>
    <p class="mt-1 text-sm text-muted">A student stands on the first module open to them. Choose a module to list its students.</p>

    <div class="mt-4 grid gap-6 md:grid-cols-2">
      <div>
        <!-- Course order top to bottom; a long list scrolls inside itself. Names wrap to two lines
             rather than hang on hover. -->
        <div ref="list" class="stop-list -mx-2 max-h-[22rem] overflow-y-auto px-2" role="group" aria-label="Modules">
          <button
            v-for="stop in listing.listed"
            :key="stop.id"
            type="button"
            class="grid min-h-11 w-full grid-cols-[1.5rem_minmax(0,1fr)_4rem_2rem] items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 md:min-h-9"
            :class="stop.id === current.id ? 'bg-brand-50 text-brand-800' : 'text-default hover:bg-ink-50'"
            :aria-pressed="stop.id === current.id"
            :aria-label="stop.number ? `${stop.number}. ${stop.name}: ${studentCountText(stop.here.length)} working here` : `${stop.name}: ${studentCountText(stop.here.length)}`"
            @click="choose(stop.id)"
          >
            <span class="text-right text-xs text-muted tabular-nums">{{ stop.number ?? '–' }}</span>
            <span class="line-clamp-2 text-sm [overflow-wrap:anywhere]" :class="stop.id === current.id ? 'font-medium' : ''" data-stop-name>{{ stop.name }}</span>
            <span class="h-1.5 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
              <span class="block h-full rounded-full bg-brand-500" :style="{ width: `${(stop.here.length * 100) / tallest}%` }" />
            </span>
            <span class="text-right text-sm tabular-nums" :class="stop.here.length ? 'font-semibold text-highlighted' : 'text-muted'">{{ stop.here.length }}</span>
          </button>
        </div>
        <button
          v-if="listing.hidden || showEmpty"
          type="button"
          class="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-brand-700 hover:bg-brand-50 md:min-h-8"
          :aria-expanded="showEmpty"
          @click="showEmpty = !showEmpty"
        >
          <UIcon :name="showEmpty ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-4" aria-hidden="true" />
          {{ showEmpty ? 'Hide empty modules' : `Show ${listing.hidden} empty ${listing.hidden === 1 ? 'module' : 'modules'}` }}
        </button>

        <section v-if="mistakes" class="mt-6 border-t border-default pt-6" data-testid="common-mistakes" aria-labelledby="common-mistakes-heading">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h4 id="common-mistakes-heading" class="text-sm font-semibold text-highlighted">Common mistakes</h4>
            <p class="text-xs text-muted tabular-nums">Module {{ current.number }} · {{ mistakes.total }} {{ mistakes.total === 1 ? 'record' : 'records' }}</p>
          </div>
          <p class="mt-1 text-xs text-muted">By kind, across every enrolled student: the filters don't narrow them.</p>
          <p v-if="!mistakes.total" class="mt-3 text-sm text-muted" role="status">No mistakes recorded in this module.</p>
          <ul v-else class="mt-3 flex flex-col gap-2" :aria-label="`Mistake kinds in ${current.name}`">
            <li v-for="item in mistakes.kinds" :key="item.kind" class="grid grid-cols-[5rem_minmax(0,1fr)_2rem] items-center gap-3">
              <span class="text-sm text-default">{{ item.label }}</span>
              <span class="h-1.5 rounded-full bg-ink-100" aria-hidden="true">
                <span class="block h-full rounded-full bg-brand-500" :style="{ width: `${(item.count / largestMistake) * 100}%` }" />
              </span>
              <span class="text-right text-sm font-semibold tabular-nums text-highlighted">{{ item.count }}</span>
            </li>
          </ul>
        </section>
      </div>

      <div class="max-md:border-t max-md:border-default max-md:pt-6">
        <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h4 class="text-base font-semibold text-highlighted [overflow-wrap:anywhere]">{{ current.number ? `${current.number}. ` : '' }}{{ current.name }}</h4>
          <p v-if="current.number" class="text-sm text-muted">{{ current.here.length }} working here, {{ current.mastered }} mastered it</p>
          <p v-else class="text-sm text-muted">{{ studentCountText(current.here.length) }}</p>
        </div>

        <p v-if="!current.here.length" class="mt-4 text-sm text-muted">
          {{ current.number ? 'Nobody is working on this module.' : 'Every student has a module open.' }}
        </p>
        <ul v-else class="mt-2 divide-y divide-default">
          <li v-for="student in shown.students" :key="student.studentNumber">
            <NuxtLink
              :to="{ path: `/review/${student.studentNumber}`, query: carriedFrom(from) }"
              class="-mx-2 flex min-h-12 items-center gap-3 rounded-md px-2 py-2 hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-brand-600"
              :aria-label="`Review ${student.displayName}'s work`"
            >
              <StudentPortrait class="size-8" />
              <span class="min-w-0 flex-1 truncate text-sm text-default">{{ student.displayName }}</span>
              <span class="hidden text-xs text-muted tabular-nums sm:block">{{ student.studentNumber }}</span>
              <span class="w-12 text-right text-sm font-semibold tabular-nums text-highlighted">{{ student.progress.percent }}%</span>
            </NuxtLink>
          </li>
        </ul>

        <div v-if="shown.pageCount > 1" class="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-muted" aria-live="polite">Showing {{ shown.from }}–{{ shown.to }} of {{ current.here.length }}</p>
          <PagePicker :model-value="shown.page" :page-count="shown.pageCount" label="Pages of students" @update:model-value="page = $event" />
        </div>
      </div>
    </div>
  </section>
</template>
