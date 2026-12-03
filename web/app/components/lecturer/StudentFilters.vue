<script setup lang="ts">
import { campuses } from '#shared/campus'
import type { LecturerCourse } from '#shared/lecturer'
import { progressGroups, type ProgressGroupKey } from '~/lecturer/course-overview'
import { isFiltering, noFilters, noModuleOpen, progressPieStudents, type StudentFilterValues } from '~/lecturer/student-filters'

// The filter bar of the Students and Insights tabs, which share one set of filters. The Course
// progress groups are chips with a count each, worked out under the other filters, so a lecturer
// sees how many students a chip leaves before choosing it.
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

// "Starting (1–29%)" splits into its name and its range, so a phone can show the name alone and
// keep the range for screen readers, and the chips fit two rows instead of one each.
function chipText(label: string) {
  const at = label.indexOf(' (')
  return at < 0 ? { name: label, range: '' } : { name: label.slice(0, at), range: label.slice(at) }
}

function toggleGroup(key: ProgressGroupKey) {
  set('group', filters.value.group === key ? '' : key)
}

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

    <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Course progress">
      <span class="mr-1 text-xs font-medium tracking-wide text-ink-500 uppercase max-sm:basis-full">Progress</span>
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm transition-colors md:min-h-8"
        :class="filters.group === '' ? 'border-brand-500 bg-brand-50 font-medium text-brand-800' : 'border-default text-ink-700 hover:bg-ink-50'"
        :aria-pressed="filters.group === ''"
        @click="set('group', '')"
      >
        All
      </button>
      <button
        v-for="group in groups"
        :key="group.key"
        type="button"
        class="inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm transition-colors md:min-h-8"
        :class="filters.group === group.key ? 'border-brand-500 bg-brand-50 font-medium text-brand-800' : 'border-default text-ink-700 hover:bg-ink-50'"
        :aria-pressed="filters.group === group.key"
        @click="toggleGroup(group.key)"
      >
        <span>{{ chipText(group.label).name }}<span class="max-sm:sr-only">{{ chipText(group.label).range }}</span></span>
        <span
          class="min-w-6 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums"
          :class="filters.group === group.key ? 'bg-brand-100 text-brand-800' : 'bg-ink-100 text-ink-700'"
        >{{ group.count }}</span>
      </button>
    </div>
  </div>
</template>
