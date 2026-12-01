<script setup lang="ts">
import type { CourseDescription, RoadmapModule } from '#shared/turn'
import { groupByPart } from '~/workspace/course-parts'

// The course's syllabus in the middle column, laid out like a module's Learn view but in
// boxes: a title block, the facts, the mastery rule and one box per part. Every fact comes
// from the roadmap, so it sends no turn and holds no progress. A module the spec lists
// without content is not counted as teaching.
const props = defineProps<{
  course: string
  description?: CourseDescription
  modules: RoadmapModule[]
  masteryThreshold: number
}>()

const parts = computed(() => {
  let number = 0
  return groupByPart(props.modules).map(group => ({
    label: group.label,
    modules: group.modules.map(module => ({ id: module.id, name: module.name, summary: module.summary, number: ++number })),
  }))
})
const teachingCount = computed(() => props.modules.filter(module => module.available).length)
const thresholdPercent = computed(() => Math.round(props.masteryThreshold * 100))

const descriptionGroups = computed(() => props.description
  ? [
      { label: 'What you will learn', items: props.description.learn },
      { label: 'Who it is for', items: props.description.audience },
      { label: 'Languages', items: props.description.languages },
    ]
  : [])

const facts = computed(() => [
  { label: 'Parts', value: String(parts.value.length) },
  { label: 'Modules', value: String(teachingCount.value) },
  { label: 'Mastery threshold', value: `${thresholdPercent.value}%` },
])
</script>

<template>
  <section
    class="flex h-full min-h-0 min-w-0 flex-col border-r border-ink-200 bg-paper"
    aria-label="Syllabus"
  >
    <header class="shrink-0 overflow-hidden border-b border-ink-200 bg-paper px-4 py-3 [scrollbar-gutter:stable_both-edges] md:flex md:min-h-14 md:items-center md:px-8 md:py-0">
      <div class="mx-auto w-full max-w-[656px]">
        <h1 class="text-[18px] leading-6 font-semibold tracking-[-0.4px] text-balance text-ink-900">
          Syllabus
        </h1>
      </div>
    </header>
    <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-ink-50 [scrollbar-gutter:stable_both-edges]">
      <article class="mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-4 px-4 py-6 md:p-8">
        <div class="rounded-lg bg-feature px-5 py-5 text-on-feature">
          <h2 class="mt-1 text-xl leading-7 font-semibold tracking-[-0.3px] text-balance">
            {{ course }}
          </h2>
          <div v-if="description" class="mt-3 flex flex-col gap-3">
            <p class="font-mono text-[11px] leading-4 text-feature-accent">
              Expected time to complete: about {{ description.expectedHours }} hours
            </p>
            <section
              v-for="group in descriptionGroups"
              :key="group.label"
            >
              <h3 class="text-[11px] leading-4 font-semibold tracking-[0.4px] text-feature-muted uppercase">
                {{ group.label }}
              </h3>
              <ul class="mt-1 list-disc space-y-0.5 pl-5 text-sm leading-5 marker:text-feature-accent">
                <li
                  v-for="item in group.items"
                  :key="item"
                  class="text-pretty"
                >
                  {{ item }}
                </li>
              </ul>
            </section>
          </div>
          <dl class="mt-4 grid grid-cols-3 gap-3 border-t border-feature-line pt-4">
            <div
              v-for="fact in facts"
              :key="fact.label"
            >
              <dt class="text-[11px] leading-4 text-feature-muted">
                {{ fact.label }}
              </dt>
              <dd class="text-lg leading-6 font-semibold tabular-nums">
                {{ fact.value }}
              </dd>
            </div>
          </dl>
        </div>


        <h3 class="mt-2 border-l-4 border-brand-500 pl-2.5 text-sm leading-5 font-semibold text-ink-900">
          Schedule of topics
        </h3>
        <section
          v-for="part in parts"
          :key="part.label"
          class="overflow-hidden rounded-lg border border-ink-200 bg-paper"
        >
          <h4 class="flex items-center justify-between gap-3 border-b border-ink-200 bg-brand-50 px-5 py-2.5 text-xs leading-4 font-semibold tracking-[0.4px] text-brand-900 uppercase">
            <span class="min-w-0 text-pretty">{{ part.label }}</span>
          </h4>
          <ol class="divide-y divide-ink-100">
            <li
              v-for="module in part.modules"
              :key="module.id"
              class="flex items-start gap-3 px-5 py-3"
            >
              <span
                class="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-ink-100 font-mono text-[11px] leading-4 font-medium text-ink-600 tabular-nums"
                aria-hidden="true"
              >{{ module.number }}</span>
              <div class="min-w-0">
                <p class="text-sm leading-5 font-medium text-ink-900 text-pretty">
                  {{ module.name }}
                </p>
                <p
                  v-if="module.summary"
                  class="mt-0.5 text-[13px] leading-5 text-ink-500 text-pretty"
                >
                  {{ module.summary }}
                </p>
              </div>
            </li>
          </ol>
        </section>
      </article>
    </div>
  </section>
</template>
