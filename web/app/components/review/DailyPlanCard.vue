<script setup lang="ts">
import type { ReviewDailyPlan } from '#shared/staff-review'
import { timeText } from '~/staff/time-text'

// One day's plan on the staff review, folded to its day.
const props = defineProps<{ plan: ReviewDailyPlan }>()

const doneCount = computed(() => props.plan.steps.filter(step => step.done).length)
</script>

<template>
  <details class="rounded-lg border border-default bg-default text-sm shadow-xs">
    <summary class="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 rounded-lg p-3 hover:bg-muted">
      <span class="font-medium text-highlighted">{{ plan.day }}</span>
      <span class="text-muted">{{ plan.source === 'teacher' ? 'Made by the Teacher agent' : 'Made by the fallback' }}</span>
      <span class="text-muted">{{ doneCount }} of {{ plan.steps.length }} done</span>
      <time :datetime="plan.time" class="ml-auto text-xs text-muted">{{ timeText(plan.time) }}</time>
    </summary>
    <ol class="list-decimal border-t border-default py-3 pr-3 pl-8 text-default">
      <li v-for="(step, index) in plan.steps" :key="index" class="[overflow-wrap:anywhere]">
        {{ step.title }}
        <span class="text-muted">· {{ step.moduleName }} · {{ step.done ? 'Done' : 'Not done' }}</span>
        <p v-if="step.reason" class="text-muted">{{ step.reason }}</p>
      </li>
    </ol>
  </details>
</template>
