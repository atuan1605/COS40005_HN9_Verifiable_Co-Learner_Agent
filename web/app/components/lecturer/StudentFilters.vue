<script setup lang="ts">
import { campuses } from '#shared/campus'
import type { LecturerCourse } from '#shared/lecturer'
import { progressGroupColours, progressGroups, type ProgressGroupKey } from '~/lecturer/course-overview'
import { isFiltering, noFilters, noModuleOpen, progressPieStudents, type StudentFilterValues } from '~/lecturer/student-filters'

// The filter bar of the Students and Insights tabs, which share one set of filters. The Course
// progress groups are tiles with a count each, worked out under the other filters, so a lecturer
// sees how many students a tile leaves before choosing it. Choosing the chosen tile again, or
// Show all, turns the group off.
const props = defineProps<{ courses: LecturerCourse[] }>()
const filters = defineModel<StudentFilterValues>({ required: true })

const filtering = computed(() => isFiltering(filters.value))
const activeCount = computed(() => Object.values(filters.value).filter(value => value !== '').length)
// Every module any of the courses lists, once each.
const modules = computed(() => [...new Map(props.courses.flatMap(course => course.modules).map(module => [module.id, module])).values()])
const groups = computed(() => progressGroups(props.courses.flatMap(course =>
  progressPieStudents(course.modules, course.students, filters.value))))

function set(key: keyof StudentFilterValues, value: string) {
  filters.value = { ...filters.value, [key]: value }
}

function toggleGroup(key: ProgressGroupKey) {
  set('group', filters.value.group === key ? '' : key)
}

const progressLabel = useId()
const selectClass = 'min-h-11 w-full min-w-0 rounded-md border border-default bg-default pr-8 pl-3 text-base/6 text-default md:min-h-9 md:text-sm/5'
</script>

<template>
  <div class="flex flex-col gap-4 rounded-xl border border-default bg-default p-4 shadow-xs" role="search" aria-label="Filter students">
    <div class="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
      <label class="relative block sm:col-span-2 lg:col-span-1">
        <span class="sr-only">Search students</span>
        <UIcon name="i-lucide-search" class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
        <input
          :value="filters.search"
          type="search"
          autocomplete="off"
          placeholder="Search by name or student number"
          class="min-h-11 w-full min-w-0 rounded-md border border-default bg-default pr-3 pl-9 text-base/6 text-default placeholder:text-ink-500 md:min-h-9 md:text-sm/5"
          @input="set('search', ($event.target as HTMLInputElement).value)"
        >
      </label>
      <select :value="filters.campus" aria-label="Campus" :class="selectClass" @change="set('campus', ($event.target as HTMLSelectElement).value)">
        <option value="">All campuses</option>
        <option v-for="item in campuses" :key="item" :value="item">{{ item }}</option>
      </select>
      <select :value="filters.moduleId" aria-label="Current module" :class="selectClass" @change="set('moduleId', ($event.target as HTMLSelectElement).value)">
        <option value="">Any current module</option>
        <option v-for="module in modules" :key="module.id" :value="module.id">{{ module.name }}</option>
        <option :value="noModuleOpen">No module open</option>
      </select>
      <button
        type="button"
        class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium text-ink-700 hover:bg-ink-50 hover:text-highlighted disabled:invisible max-lg:disabled:hidden max-lg:sm:col-span-2 md:min-h-9"
        :disabled="!filtering"
        @click="filters = { ...noFilters }"
      >
        <UIcon name="i-lucide-x" class="size-4" aria-hidden="true" />
        Clear {{ activeCount === 1 ? 'filter' : `${activeCount} filters` }}
      </button>
    </div>

    <div class="flex flex-col gap-2" role="group" :aria-labelledby="progressLabel">
      <div class="flex min-h-11 items-center justify-between gap-3 md:min-h-8">
        <span :id="progressLabel" class="text-xs font-medium tracking-wide text-ink-500 uppercase">Course progress</span>
        <button
          v-if="filters.group"
          type="button"
          class="-mr-2 inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-brand-700 hover:bg-brand-50 hover:text-brand-800 md:min-h-8"
          @click="set('group', '')"
        >
          Show all
        </button>
      </div>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:max-w-4xl">
        <button
          v-for="group in groups"
          :key="group.key"
          type="button"
          class="flex min-h-14 min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors"
          :class="filters.group === group.key ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-transparent bg-ink-50 hover:bg-ink-100'"
          :aria-pressed="filters.group === group.key"
          :aria-label="`${group.name}, ${group.range}: ${group.count} ${group.count === 1 ? 'student' : 'students'}`"
          @click="toggleGroup(group.key)"
        >
          <span class="h-8 w-1 shrink-0 rounded-full" :class="progressGroupColours[group.key].swatch" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm/tight font-medium text-highlighted">{{ group.name }}</span>
            <span class="block text-xs text-ink-500 tabular-nums">{{ group.range }}</span>
          </span>
          <span class="text-lg font-semibold text-highlighted tabular-nums">{{ group.count }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
