<script setup lang="ts">
import type { DailyPlanStepView, DailyPlanView } from '#shared/turn'
import BusySpinner from '../BusySpinner.vue'
import InlineText from './InlineText.vue'

const props = defineProps<{
  plan: DailyPlanView
  // The plan was asked for and did not come.
  failed: boolean
}>()

const emit = defineEmits<{
  open: [step: DailyPlanStepView]
  retry: []
}>()

const steps = computed(() => props.plan.status === 'ready' ? props.plan.steps : [])
const doneCount = computed(() => steps.value.filter(step => step.done).length)
</script>

<template>
  <section
    v-if="plan.status !== 'unavailable'"
    class="flex flex-col gap-2 rounded-lg border border-brand-300 bg-brand-50 p-3 shadow-sm"
    aria-label="Today's plan"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <h3 class="text-sm font-semibold text-ink-900">
        Today's plan
      </h3>
      <template v-if="plan.status === 'missing'">
        <template v-if="failed">
          <p role="alert" class="text-sm text-ink-700">Today's plan could not be made.</p>
          <button
            type="button"
            class="mt-1 inline-flex min-h-11 w-fit items-center rounded-md bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover md:min-h-9"
            @click="emit('retry')"
          >
            Try again
          </button>
        </template>
        <p v-else role="status" class="flex items-center gap-2 text-sm text-ink-700">
          <BusySpinner />
          Making today's plan…
        </p>
      </template>
      <p v-else class="text-xs text-ink-700 [overflow-wrap:anywhere]">
        <template v-if="plan.status === 'practise'">Practise {{ plan.moduleName }} more to open the next module.</template>
        <template v-else-if="plan.status === 'complete'">You have finished the course.</template>
        <template v-else-if="doneCount === steps.length">All done for today. You may go on.</template>
        <template v-else>{{ doneCount }} of {{ steps.length }} done.</template>
      </p>
    </div>

    <ol v-if="steps.length" class="flex flex-col gap-1.5">
      <li v-for="(step, index) in steps" :key="step.id">
        <button
          type="button"
          class="flex min-h-11 w-full gap-2.5 rounded-md border border-brand-200 bg-paper px-2.5 py-2 text-left shadow-xs hover:border-brand-500 hover:bg-brand-100"
          @click="emit('open', step)"
        >
          <span
            class="grid size-5 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums"
            :class="step.done ? 'bg-emerald-600 text-paper' : 'bg-accent text-on-accent'"
            aria-hidden="true"
          >
            <svg v-if="step.done" viewBox="0 0 24 24" class="size-3" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10" /></svg>
            <template v-else>{{ index + 1 }}</template>
          </span>
          <span class="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
            <span class="text-xs font-medium text-brand-700">{{ step.moduleName }}</span>
            <span class="text-sm/5 font-medium" :class="step.done ? 'text-ink-600' : 'text-ink-900'">
              <span v-if="step.done" class="sr-only">Done: </span>
              <InlineText :text="step.title" />
            </span>
            <span v-if="step.reason" class="text-xs text-ink-700" data-step-reason><InlineText :text="step.reason" /></span>
          </span>
        </button>
      </li>
    </ol>
  </section>
</template>
