<script setup lang="ts">
import type { ProgressView, RoadmapModule } from '#shared/turn'
import { courseProgress } from '#shared/course-progress'
import { groupByPart } from '~/workspace/course-parts'

const props = defineProps<{
  // The course's name, shown as the panel's heading.
  course: string
  modules: RoadmapModule[]
  masteryThreshold: number
  progress: ProgressView
  // Whether the Syllabus is open in the middle column.
  syllabusOpen?: boolean
  // The same for the Extra Materials.
  extrasOpen?: boolean
  // And for the Interview.
  interviewOpen?: boolean
  pendingModuleId?: string
  // The module a select turn is opening, marked busy for assistive tech.
  selectingModuleId?: string
}>()

const emit = defineEmits<{
  openSyllabus: []
  openExtras: []
  openInterview: []
  selectModule: [moduleId: string]
  prefetchModule: [moduleId: string]
}>()

function onHover(event: PointerEvent, module: RoadmapModule) {
  if (event.pointerType !== 'mouse' || module.state === 'closed') return
  emit('prefetchModule', module.id)
}

const progressSummary = computed(() => courseProgress(props.modules))
const thresholdPercent = computed(() => Math.round(props.masteryThreshold * 100))

// A closed module shows no mastery, so only an unlocked one reaches the bar.
function masteryPercent(module: RoadmapModule): number {
  return module.state === 'closed' ? 0 : Math.round(module.mastery * 100)
}

const groups = computed(() => groupByPart(props.modules))

// One row per module. The current module is the one featured row: tinted, with its
// mastery bar and the threshold tick; the others carry a status icon and a number.
function rowClass(module: RoadmapModule): string {
  if (module.state === 'closed') return 'cursor-default text-ink-500 active:!translate-y-0'
  if (module.current) return 'cursor-pointer bg-paper text-ink-900 shadow-[0_0_0_1px_var(--color-brand-300),0_1px_2px_rgba(15,23,42,0.06)]'
  return 'cursor-pointer text-ink-700 hover:bg-ink-100 hover:text-ink-900'
}

// The ring an unlocked module wears fills with its mastery.
function ringStyle(module: RoadmapModule) {
  return {
    background: `conic-gradient(var(--color-brand-500) ${masteryPercent(module) * 3.6}deg, var(--color-ink-200) 0)`,
    mask: 'radial-gradient(circle, transparent 5px, #000 5.5px)',
  }
}
</script>

<template>
  <aside aria-label="Course roadmap" class="h-full min-h-0 min-w-0 flex-col border-r border-ink-200 bg-ink-50 md:max-lg:block md:max-lg:h-auto md:max-lg:overflow-x-auto md:max-lg:overflow-y-hidden md:max-lg:border-r-0 md:max-lg:border-b lg:flex">
    <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:max-lg:w-max md:max-lg:min-w-full md:max-lg:flex-none md:max-lg:flex-row md:max-lg:items-center md:max-lg:gap-6 md:max-lg:overflow-visible md:max-lg:py-3 lg:gap-6 lg:px-3 lg:pt-0">
      <!-- The course and how far through it the student is. On lg it is at least h-14, like its
           neighbours, and grows so a long course name is shown whole rather than cut off. -->
      <div class="flex flex-col gap-2 md:max-lg:w-44 md:max-lg:shrink-0 lg:sticky lg:top-0 lg:z-10 lg:-mx-3 lg:min-h-14 lg:shrink-0 lg:justify-center lg:py-2 lg:gap-1.5 lg:border-b lg:border-ink-200 lg:bg-paper lg:px-4">
        <!-- Wraps over up to two lines; the hover title keeps any rest of a very long name. -->
        <h2 class="text-sm/5 font-semibold text-ink-900" :title="course">
          <span class="line-clamp-2 break-words">{{ course }}</span>
        </h2>
        <div class="flex items-center gap-2">
          <div
            class="h-1 min-w-12 flex-1 overflow-hidden rounded-full bg-ink-200"
            role="progressbar"
            aria-label="Course progress"
            :aria-valuenow="progressSummary.percent"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div
              class="h-full rounded-full bg-emerald-500 transition-[width]"
              :style="{ width: `${progressSummary.percent}%` }"
            />
          </div>
          <p class="shrink-0 text-xs text-ink-500 tabular-nums">
            {{ progressSummary.mastered }} of {{ progressSummary.total }} mastered
          </p>
        </div>
      </div>

      <ul class="flex flex-col gap-0.5 md:max-lg:flex-row md:max-lg:flex-nowrap md:max-lg:items-center md:max-lg:gap-1">
        <li
          class="md:max-lg:shrink-0"
          :aria-current="syllabusOpen ? 'true' : undefined"
        >
          <button
            type="button"
            class="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-md px-2.5 text-left text-sm"
            :class="syllabusOpen
              ? 'bg-paper font-semibold text-ink-900 shadow-[0_0_0_1px_var(--color-brand-300),0_1px_2px_rgba(15,23,42,0.06)]'
              : 'font-medium text-ink-700 hover:bg-ink-100 hover:text-ink-900'"
            @click="emit('openSyllabus')"
          >
            <svg viewBox="0 0 24 24" class="size-5 shrink-0 text-ink-500" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></svg>
            Syllabus
          </button>
        </li>
        <li
          class="md:max-lg:shrink-0"
          :aria-current="extrasOpen ? 'true' : undefined"
        >
          <button
            type="button"
            class="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-md px-2.5 text-left text-sm whitespace-nowrap"
            :class="extrasOpen
              ? 'bg-paper font-semibold text-ink-900 shadow-[0_0_0_1px_var(--color-brand-300),0_1px_2px_rgba(15,23,42,0.06)]'
              : 'font-medium text-ink-700 hover:bg-ink-100 hover:text-ink-900'"
            @click="emit('openExtras')"
          >
            <UIcon name="i-lucide-folder-open" class="size-5 shrink-0 text-ink-500" aria-hidden="true" />
            Extra Materials
          </button>
        </li>
        <li
          class="md:max-lg:shrink-0"
          :aria-current="interviewOpen ? 'true' : undefined"
        >
          <button
            type="button"
            class="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-md px-2.5 text-left text-sm"
            :class="interviewOpen
              ? 'bg-paper font-semibold text-ink-900 shadow-[0_0_0_1px_var(--color-brand-300),0_1px_2px_rgba(15,23,42,0.06)]'
              : 'font-medium text-ink-700 hover:bg-ink-100 hover:text-ink-900'"
            @click="emit('openInterview')"
          >
            <UIcon name="i-lucide-messages-square" class="size-5 shrink-0 text-ink-500" aria-hidden="true" />
            Interview
          </button>
        </li>
        <template
          v-for="group in groups"
          :key="group.label"
        >
          <li
            role="presentation"
            class="px-2.5 pt-4 pb-1 md:max-lg:shrink-0 md:max-lg:pt-0 md:max-lg:pb-0 md:max-lg:pl-4"
          >
            <h3 class="text-xs font-medium text-ink-500 md:max-lg:whitespace-nowrap">
              {{ group.label }}
            </h3>
          </li>
          <li
            v-for="module in group.modules"
            :key="module.id"
            class="md:max-lg:w-56 md:max-lg:shrink-0"
            :aria-current="module.current ? 'true' : undefined"
          >
            <button
              type="button"
              class="flex w-full flex-col gap-2 rounded-md px-2.5 py-2 text-left"
              :class="rowClass(module)"
              :aria-busy="pendingModuleId === module.id || selectingModuleId === module.id ? true : undefined"
              @pointerenter="onHover($event, module)"
              @click="emit('selectModule', module.id)"
            >
              <span class="flex w-full items-start gap-3">
                <span
                  v-if="module.state === 'mastered'"
                  class="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-paper"
                >
                  <svg viewBox="0 0 24 24" class="size-3.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
                  <span class="sr-only">Mastered:</span>
                </span>
                <svg
                  v-else-if="module.state === 'closed'"
                  viewBox="0 0 24 24"
                  class="mt-px size-5 shrink-0 p-0.5 text-ink-400"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  role="img"
                  aria-label="Locked:"
                ><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                <span
                  v-else
                  class="mt-px size-5 shrink-0 rounded-full"
                  :style="ringStyle(module)"
                  aria-hidden="true"
                />
                <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span
                    class="text-sm text-pretty"
                    :class="module.current ? 'font-semibold' : 'font-medium'"
                  >{{ module.name }}</span>
                  <span v-if="module.state === 'closed'" class="text-xs text-ink-500 text-pretty">
                    {{ module.closedReason }}
                  </span>
                  <span v-else-if="module.masteryReason" class="text-xs text-ink-600 text-pretty">
                    {{ module.masteryReason }}
                  </span>
                </span>
                <span
                  v-if="module.state !== 'closed'"
                  class="mt-0.5 shrink-0 text-xs tabular-nums"
                  :class="module.current ? 'font-medium text-ink-700' : 'text-ink-500'"
                >
                  <span class="sr-only">Mastery </span>{{ masteryPercent(module) }}%
                </span>
              </span>
              <!-- The current module's bar, with a tick at the mastery threshold. -->
              <span
                v-if="module.current && module.state !== 'closed'"
                class="relative ml-8 block h-1 rounded-full bg-ink-200"
                aria-hidden="true"
              >
                <span
                  class="absolute inset-y-0 left-0 rounded-full"
                  :class="module.state === 'mastered' ? 'bg-emerald-500' : 'bg-brand-500'"
                  :style="{ width: `${masteryPercent(module)}%` }"
                />
                <span
                  class="absolute -inset-y-1 w-0.5 rounded-full bg-ink-700"
                  :style="{ left: `${thresholdPercent}%` }"
                  :title="`Mastery threshold ${thresholdPercent}%`"
                />
              </span>
            </button>
          </li>
        </template>
      </ul>
    </div>
  </aside>
</template>
