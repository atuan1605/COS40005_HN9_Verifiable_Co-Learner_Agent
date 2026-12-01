<script setup lang="ts">
import type { RoadmapModule } from '#shared/turn'
import { groupByPart } from '~/workspace/course-parts'

// The course's syllabus in the middle column, laid out like a module's Learn view. Every
// fact comes from the roadmap: the parts, the modules in each with their summaries, and the
// mastery rule. A module the spec lists without content is not counted as teaching.
const props = defineProps<{
  course: string
  modules: RoadmapModule[]
  masteryThreshold: number
}>()

const parts = computed(() => groupByPart(props.modules))
const teachingCount = computed(() => props.modules.filter(module => module.available).length)
const thresholdPercent = computed(() => Math.round(props.masteryThreshold * 100))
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
    <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable_both-edges]">
      <article class="mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-6 px-4 py-6 md:p-8">
        <div class="flex flex-col gap-1">
          <h2 class="text-base leading-6 font-semibold text-ink-900 text-pretty">
            {{ course }}
          </h2>
          <p class="text-sm leading-6 text-ink-600">
            {{ parts.length }} {{ parts.length === 1 ? 'part' : 'parts' }}, {{ teachingCount }} {{ teachingCount === 1 ? 'module' : 'modules' }}
          </p>
        </div>
        <section class="flex flex-col gap-1">
          <h3 class="text-sm leading-5 font-semibold text-ink-900">
            Assessment and mastery
          </h3>
          <p class="text-sm leading-6 text-ink-700">
            A module is mastered when your understanding reaches {{ thresholdPercent }}% and you have passed one of its exercises.
          </p>
        </section>
        <section class="flex flex-col gap-4">
          <h3 class="text-sm leading-5 font-semibold text-ink-900">
            Schedule of topics
          </h3>
          <ol class="flex flex-col gap-5">
            <li
              v-for="part in parts"
              :key="part.label"
              class="flex flex-col gap-2"
            >
              <h4 class="text-xs leading-4 font-semibold tracking-[0.4px] text-ink-500 uppercase">
                {{ part.label }}
              </h4>
              <ul class="flex flex-col gap-2">
                <li
                  v-for="module in part.modules"
                  :key="module.id"
                  class="text-sm leading-6"
                >
                  <p class="font-medium text-ink-900">
                    {{ module.name }}
                  </p>
                  <p
                    v-if="module.summary"
                    class="text-ink-600 text-pretty"
                  >
                    {{ module.summary }}
                  </p>
                </li>
              </ul>
            </li>
          </ol>
        </section>
      </article>
    </div>
  </section>
</template>
