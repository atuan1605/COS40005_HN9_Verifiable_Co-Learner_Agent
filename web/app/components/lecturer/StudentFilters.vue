<script setup lang="ts">
import { campuses } from '#shared/campus'
import type { LecturerCourse } from '#shared/lecturer'
import { progressGroupRanges } from '~/lecturer/course-overview'
import { isFiltering, noFilters, noModuleOpen, type StudentFilterValues } from '~/lecturer/student-filters'

// The filter bar of the Students and Insights tabs, which share one set of filters. The search and
// the Course progress filter always show; on a phone campus and current module fold behind a
// Filters button that counts the ones set, so the bar doesn't push the class figures and the
// students below the fold. Course progress is a row of chips that scrolls sideways rather than
// wrapping, and a select on a phone, where most of the row would sit past the edge. The counts per
// Course progress group are the page's to show, not the filter's.
const props = defineProps<{ courses: LecturerCourse[] }>()
const filters = defineModel<StudentFilterValues>({ required: true })

const filtering = computed(() => isFiltering(filters.value))
const activeCount = computed(() => Object.values(filters.value).filter(value => value !== '').length)
// Every module any of the courses lists, once each.
const modules = computed(() => [...new Map(props.courses.flatMap(course => course.modules).map(module => [module.id, module])).values()])
// The filters behind the phone's Filters button.
const foldedCount = computed(() => [filters.value.campus, filters.value.moduleId].filter(Boolean).length)
const unfolded = ref(false)
const foldedId = useId()

function set(key: keyof StudentFilterValues, value: string) {
  filters.value = { ...filters.value, [key]: value }
}

const progressChips = [{ key: '', name: 'All', range: '' }, ...progressGroupRanges] as const

// A chip chosen through a link or a reload may sit past the row's edge; bring it into view.
const chipRow = ref<HTMLElement>()
onMounted(() => chipRow.value?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))

// Clear goes away once it has worked, so focus moves to the search rather than being lost.
const searchInput = useTemplateRef<HTMLInputElement>('searchInput')
function clearFilters() {
  filters.value = { ...noFilters }
  searchInput.value?.focus()
}

// Campus and current module are Nuxt UI selects, so the open list matches the field's width in
// every browser and long module names wrap inside it. A select's option can't have an empty value,
// so "any" stands in for the filters' '' on the select alone.
const anyValue = 'any'
function selectModel(key: 'campus' | 'moduleId' | 'group') {
  return computed({
    get: () => filters.value[key] || anyValue,
    set: (value: string) => set(key, value === anyValue ? '' : value),
  })
}
const campusModel = selectModel('campus')
const moduleModel = selectModel('moduleId')
const groupModel = selectModel('group')
const groupItems = [
  { label: 'Any progress', value: anyValue },
  ...progressGroupRanges.map(group => ({ label: `${group.name} (${group.range})`, value: group.key })),
]
const campusItems = computed(() => [{ label: 'All campuses', value: anyValue }, ...campuses.map(item => ({ label: item, value: item }))])
const moduleItems = computed(() => [
  { label: 'Any current module', value: anyValue },
  ...modules.value.map(module => ({ label: module.name, value: module.id })),
  { label: 'No module open', value: noModuleOpen },
])
const selectUi = {
  base: 'min-h-11 w-full min-w-0 rounded-md border border-default bg-default ps-3 pe-8 text-base/6 text-default ring-0 md:min-h-9 md:text-sm/5',
  content: 'max-h-[min(20rem,var(--reka-select-content-available-height,20rem))]',
  item: 'min-h-11 items-center text-base md:min-h-9 md:text-sm',
  itemLabel: 'whitespace-normal [overflow-wrap:anywhere]',
}
</script>

<template>
  <div class="flex flex-col gap-3 rounded-xl border border-default bg-default p-4 shadow-xs" role="search" aria-label="Filter students">
    <div class="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,2fr)_repeat(2,minmax(0,1fr))]">
      <div class="flex gap-2 sm:contents">
        <label class="relative block min-w-0 flex-1 sm:col-span-2 lg:col-span-1">
          <span class="sr-only">Search students</span>
          <UIcon name="i-lucide-search" class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
          <input
            ref="searchInput"
            :value="filters.search"
            type="search"
            autocomplete="off"
            placeholder="Name or number…"
            class="min-h-11 w-full min-w-0 rounded-md border border-default bg-default pr-3 pl-9 text-base/6 text-default placeholder:text-ink-500 md:min-h-9 md:text-sm/5"
            @input="set('search', ($event.target as HTMLInputElement).value)"
          >
        </label>
        <button
          type="button"
          class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-default px-3 text-sm font-medium text-ink-700 hover:bg-ink-50 sm:hidden"
          :aria-expanded="unfolded"
          :aria-controls="foldedId"
          @click="unfolded = !unfolded"
        >
          <UIcon name="i-lucide-sliders-horizontal" class="size-4" aria-hidden="true" />
          Filters
          <span v-if="foldedCount" class="min-w-5 rounded-full bg-brand-100 px-1.5 text-center text-xs font-semibold text-brand-800 tabular-nums">{{ foldedCount }}</span>
        </button>
      </div>
      <!-- On a phone these fold behind the Filters button; from sm they are grid cells like the search. -->
      <div :id="foldedId" class="contents" :class="unfolded ? '' : 'max-sm:hidden'">
        <USelect v-model="campusModel" :items="campusItems" aria-label="Campus" color="neutral" :ui="selectUi" />
        <USelect v-model="moduleModel" :items="moduleItems" aria-label="Current module" color="neutral" :ui="selectUi" />
      </div>
    </div>

    <!-- The chips (a select on a phone), then Clear at the row's end once any filter is set. Each
         chip's tap target is the full 44px row; the pill drawn inside it is smaller. -->
    <div class="flex items-center gap-2">
      <USelect v-model="groupModel" :items="groupItems" aria-label="Course progress" color="neutral" :ui="selectUi" class="flex-1 sm:hidden" />
      <div ref="chipRow" class="chip-scroll -ml-4 hidden min-w-0 flex-1 items-center sm:flex gap-1.5 overflow-x-auto pl-4" :class="filtering ? '' : '-mr-4'" role="group" aria-label="Course progress">
        <button
          v-for="chip in progressChips"
          :key="chip.key"
          type="button"
          class="group flex min-h-11 shrink-0 items-center md:min-h-9"
          :aria-pressed="filters.group === chip.key"
          @click="set('group', chip.key)"
        >
          <span
            class="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors"
            :class="filters.group === chip.key ? 'border-brand-500 bg-brand-50 font-medium text-brand-800' : 'border-default text-ink-700 group-hover:bg-ink-50'"
          >
            {{ chip.name }}
            <span v-if="chip.range" class="text-xs tabular-nums" :class="filters.group === chip.key ? 'text-brand-700' : 'text-ink-500'">{{ chip.range }}</span>
          </span>
        </button>
      </div>
      <button
        v-if="filtering"
        type="button"
        class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-brand-700 hover:bg-brand-50 hover:text-brand-800 md:min-h-8"
        @click="clearFilters"
      >
        <UIcon name="i-lucide-x" class="size-4" aria-hidden="true" />
        Clear<span class="max-sm:sr-only"> {{ activeCount === 1 ? 'filter' : `${activeCount} filters` }}</span>
      </button>
    </div>
  </div>
</template>
