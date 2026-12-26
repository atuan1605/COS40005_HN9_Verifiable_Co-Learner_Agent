<script setup lang="ts">
import type { CourseDescription, RoadmapModule } from '#shared/turn'
import { groupByPart } from '~/workspace/course-parts'

// The course's syllabus in the middle column, read like a course outline: the course
// and its facts, how a module is mastered, what the student will learn, then the topics
// part by part. Every fact comes from the roadmap, so it sends no turn and holds no
// progress. A module the spec lists without content is not counted as teaching.
const props = defineProps<{
  course: string
  description?: CourseDescription
  modules: Pick<RoadmapModule, 'id' | 'name' | 'part' | 'summary' | 'available'>[]
  masteryThreshold: number
  // Shown inside the lecturer's Course editor, which has its own heading and way back.
  preview?: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

// "Part 1: First programs" reads as a small "Part 1" over the title "First programs".
function splitPart(label: string): { number: string, title: string } {
  const match = /^(part\s+\d+)\s*[:.\-–]\s*(.+)$/i.exec(label)
  return match ? { number: match[1]!, title: match[2]! } : { number: '', title: label }
}

const parts = computed(() => {
  let number = 0
  return groupByPart(props.modules).map(group => ({
    label: group.label,
    ...splitPart(group.label),
    modules: group.modules.map(module => ({
      id: module.id,
      name: module.name,
      summary: module.summary,
      available: module.available,
      number: module.available ? ++number : null,
    })),
  }))
})
const teachingCount = computed(() => props.modules.filter(module => module.available).length)
const thresholdPercent = computed(() => Math.round(props.masteryThreshold * 100))

const facts = computed(() => [
  props.description ? `About ${props.description.expectedHours} hours` : null,
  `${parts.value.length} ${parts.value.length === 1 ? 'part' : 'parts'}`,
  `${teachingCount.value} ${teachingCount.value === 1 ? 'module' : 'modules'}`,
  ...(props.description?.languages ?? []),
].filter((fact): fact is string => Boolean(fact)))
</script>

<template>
  <section
    class="flex h-full min-h-0 min-w-0 flex-col border-r border-ink-200 bg-paper"
    aria-label="Syllabus"
  >
    <header v-if="!preview" class="shrink-0 border-b border-ink-200 bg-paper px-4 [scrollbar-gutter:stable_both-edges] max-md:sr-only md:flex md:h-14 md:items-center md:px-8">
      <div class="mx-auto flex w-full max-w-[656px] items-center justify-between gap-4">
        <h1 class="text-lg font-semibold tracking-tight text-ink-900">
          Syllabus
        </h1>
        <button
          type="button"
          class="-mr-2 inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
          Back to module
        </button>
      </div>
    </header>

    <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable_both-edges]">
      <article class="@container mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-10 px-4 pt-6 pb-12 md:px-8 md:pt-10">
        <!-- The course: its name, then the facts on one quiet line. -->
        <div class="flex flex-col gap-3">
          <p class="text-sm font-medium text-brand-700">
            Course syllabus
          </p>
          <h2 class="text-2xl/tight font-semibold tracking-tight text-ink-900 md:text-3xl/tight">
            {{ course }}
          </h2>
          <ul class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-600" aria-label="Course facts">
            <li
              v-for="(fact, index) in facts"
              :key="fact"
              class="flex items-center gap-2"
            >
              <span v-if="index > 0" class="size-1 rounded-full bg-ink-300" aria-hidden="true" />
              {{ fact }}
            </li>
          </ul>
        </div>

        <!-- The one rule that decides what opens next. -->
        <div class="flex gap-3 rounded-lg bg-brand-50 p-4 text-sm/6 text-ink-800">
          <svg viewBox="0 0 24 24" class="mt-0.5 size-5 shrink-0 text-brand-600" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="5" /><path d="m8.5 12.5-1.5 8.5 5-3 5 3-1.5-8.5" /></svg>
          <p>
            <span class="font-semibold text-ink-900">Master a module to open the next.</span>
            A module is mastered when your mastery reaches <span class="font-semibold text-ink-900 tabular-nums">{{ thresholdPercent }}%</span> and you have passed at least one of its exercises.
          </p>
        </div>

        <div v-if="description" class="grid gap-8 @xl:grid-cols-2">
          <section class="flex flex-col gap-3">
            <h3 class="text-sm font-semibold text-ink-900">
              What you will learn
            </h3>
            <ul class="flex flex-col gap-2">
              <li
                v-for="item in description.learn"
                :key="item"
                class="flex gap-2.5 text-sm/6 text-ink-700"
              >
                <svg viewBox="0 0 24 24" class="mt-1 size-4 shrink-0 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
                <span class="text-pretty">{{ item }}</span>
              </li>
            </ul>
          </section>
          <section class="flex flex-col gap-3">
            <h3 class="text-sm font-semibold text-ink-900">
              Who it is for
            </h3>
            <ul class="flex flex-col gap-2">
              <li
                v-for="item in description.audience"
                :key="item"
                class="flex gap-2.5 text-sm/6 text-ink-700"
              >
                <svg viewBox="0 0 24 24" class="mt-1 size-4 shrink-0 text-ink-400" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></svg>
                <span class="text-pretty">{{ item }}</span>
              </li>
            </ul>
          </section>
        </div>

        <!-- The topics, part by part: the part on the left, its modules on the right. -->
        <section class="flex flex-col gap-2" aria-labelledby="syllabus-topics">
          <h3 id="syllabus-topics" class="text-lg font-semibold tracking-tight text-ink-900">
            Topics
          </h3>
          <div
            v-for="part in parts"
            :key="part.label"
            class="grid gap-x-8 gap-y-3 border-t border-ink-200 pt-6 pb-4 first-of-type:border-t-0 @xl:grid-cols-[9rem_minmax(0,1fr)]"
          >
            <div class="flex flex-col gap-0.5">
              <p v-if="part.number" class="text-xs font-medium text-ink-500">
                {{ part.number }}
              </p>
              <h4 class="text-sm font-semibold text-ink-900 text-pretty">
                {{ part.title }}
              </h4>
            </div>
            <ol class="flex flex-col gap-4">
              <li
                v-for="module in part.modules"
                :key="module.id"
                class="flex gap-3"
              >
                <span
                  class="w-5 shrink-0 text-right text-sm/6 font-medium text-ink-400 tabular-nums"
                  aria-hidden="true"
                >{{ module.number ?? '–' }}</span>
                <div class="flex min-w-0 flex-col gap-0.5">
                  <p
                    class="text-sm/6 font-medium text-pretty"
                    :class="module.available ? 'text-ink-900' : 'text-ink-500'"
                  >
                    {{ module.name }}
                    <span v-if="!module.available" class="ml-1 text-xs font-normal text-ink-500">Coming later</span>
                  </p>
                  <p
                    v-if="module.summary"
                    class="text-sm/6 text-ink-600 text-pretty"
                  >
                    {{ module.summary }}
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>
      </article>
    </div>
  </section>
</template>
