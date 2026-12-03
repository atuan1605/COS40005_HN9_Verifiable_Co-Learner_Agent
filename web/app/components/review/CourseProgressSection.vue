<script setup lang="ts">
import { carriedFrom } from '~/lecturer/place'
import type { ReviewMastery } from '#shared/staff-review'

// The student's Course progress on the staff review: the x/total figure, then
// each module with its mastery and whether the student can open it. Each
// module's row is the link to its Knowledge Tracing.
defineProps<{ mastery: ReviewMastery, studentNumber: string }>()
// Links to the review's other pages keep the lecturer's place.
const fromQuery = carriedFrom(useRoute().query.from)

const percent = (share: number) => Math.round(share * 100)
</script>

<template>
  <section aria-labelledby="course-progress-heading" class="flex flex-col gap-3" data-testid="review-course-progress">
    <h2 id="course-progress-heading" class="text-base font-semibold text-highlighted">
      Course progress
    </h2>
    <div class="rounded-lg border border-default bg-default text-sm shadow-xs">
      <div class="border-b border-default p-3">
        <p class="font-mono text-xs text-ink-700">
          {{ mastery.progress.mastered }}/{{ mastery.progress.total }} · {{ mastery.progress.percent }}%
        </p>
        <div
          class="mt-1 h-2 overflow-hidden rounded-full bg-ink-100"
          role="progressbar"
          aria-label="Course progress"
          :aria-valuenow="mastery.progress.percent"
          :aria-valuetext="`${mastery.progress.mastered} of ${mastery.progress.total} modules mastered`"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div class="h-full rounded-full bg-brand-500" :style="{ width: `${mastery.progress.percent}%` }" />
        </div>
      </div>
      <ul class="flex flex-col divide-y divide-default">
        <li v-for="module in mastery.modules" :key="module.moduleId">
          <NuxtLink
            :to="{ path: `/review/${studentNumber}/tracing/${module.moduleId}`, query: fromQuery }"
            class="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 hover:bg-ink-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500"
            :aria-label="`${module.name}, ${percent(module.mastery)}% mastery${module.state === 'mastered' ? ', mastered' : ''}, ${module.state === 'closed' ? 'closed' : 'unlocked'}. How mastery got here`"
          >
            <span class="min-w-0 flex-1 text-default [overflow-wrap:anywhere]">{{ module.name }}</span>
            <span class="h-1.5 w-24 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
              <span class="block h-full rounded-full" :class="module.state === 'mastered' ? 'bg-emerald-500' : 'bg-brand-500'" :style="{ width: `${percent(module.mastery)}%` }" />
            </span>
            <span class="w-10 text-right font-mono text-xs text-ink-700">{{ percent(module.mastery) }}%</span>
            <span
              class="w-20 rounded-full py-0.5 text-center text-xs font-medium"
              :class="module.state === 'closed' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'"
            >{{ module.state === 'closed' ? 'Closed' : 'Unlocked' }}</span>
            <span class="text-xs font-medium text-brand-700 underline underline-offset-4">How mastery got here</span>
          </NuxtLink>
        </li>
      </ul>
    </div>
  </section>
</template>
