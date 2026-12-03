<script setup lang="ts">
import { campuses } from '#shared/campus'
import type { LecturerCourse } from '#shared/lecturer'
import { progressGroupRanges } from '~/lecturer/course-overview'
import { isFiltering, noFilters, noModuleOpen, type StudentFilterValues } from '~/lecturer/student-filters'

// The filter bar of the Students and Insights tabs, which share one set of filters, each a native
// control so phones get their own picker. On a phone only the search shows, with a Filters button
// that unfolds the rest and counts the ones set, so the bar doesn't push the class figures and the
// students below the fold. The counts per Course progress group are the page's to show, not the
// filter's.
const props = defineProps<{ courses: LecturerCourse[] }>()
const filters = defineModel<StudentFilterValues>({ required: true })

const filtering = computed(() => isFiltering(filters.value))
const activeCount = computed(() => Object.values(filters.value).filter(value => value !== '').length)
// Every module any of the courses lists, once each.
const modules = computed(() => [...new Map(props.courses.flatMap(course => course.modules).map(module => [module.id, module])).values()])
// The filters behind the phone's Filters button: all but the search.
const foldedCount = computed(() => [filters.value.campus, filters.value.moduleId, filters.value.group].filter(Boolean).length)
const unfolded = ref(false)
const foldedId = useId()

function set(key: keyof StudentFilterValues, value: string) {
  filters.value = { ...filters.value, [key]: value }
}

const selectClass = 'min-h-11 w-full min-w-0 rounded-md border border-default bg-default pr-8 pl-3 text-base/6 text-default md:min-h-9 md:text-sm/5'
</script>

<template>
  <div class="rounded-xl border border-default bg-default p-4 shadow-xs" role="search" aria-label="Filter students">
    <div class="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,2fr)_repeat(3,minmax(0,1fr))_auto]">
      <div class="flex gap-2 sm:contents">
        <label class="relative block min-w-0 flex-1 sm:col-span-2 lg:col-span-1">
          <span class="sr-only">Search students</span>
          <UIcon name="i-lucide-search" class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
          <input
            :value="filters.search"
            type="search"
            autocomplete="off"
            placeholder="Name or student number…"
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
        <select :value="filters.campus" aria-label="Campus" :class="selectClass" @change="set('campus', ($event.target as HTMLSelectElement).value)">
          <option value="">All campuses</option>
          <option v-for="item in campuses" :key="item" :value="item">{{ item }}</option>
        </select>
        <select :value="filters.moduleId" aria-label="Current module" :class="selectClass" @change="set('moduleId', ($event.target as HTMLSelectElement).value)">
          <option value="">Any current module</option>
          <option v-for="module in modules" :key="module.id" :value="module.id">{{ module.name }}</option>
          <option :value="noModuleOpen">No module open</option>
        </select>
        <select :value="filters.group" aria-label="Course progress" :class="selectClass" @change="set('group', ($event.target as HTMLSelectElement).value)">
          <option value="">Any progress</option>
          <option v-for="group in progressGroupRanges" :key="group.key" :value="group.key">{{ group.name }} ({{ group.range }})</option>
        </select>
        <button
          type="button"
          class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium text-ink-700 hover:bg-ink-50 hover:text-highlighted disabled:invisible max-lg:disabled:hidden md:min-h-9"
          :disabled="!filtering"
          @click="filters = { ...noFilters }"
        >
          <UIcon name="i-lucide-x" class="size-4" aria-hidden="true" />
          Clear {{ activeCount === 1 ? 'filter' : `${activeCount} filters` }}
        </button>
      </div>
    </div>
  </div>
</template>
