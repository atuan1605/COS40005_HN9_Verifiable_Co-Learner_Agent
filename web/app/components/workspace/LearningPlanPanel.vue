<script setup lang="ts">
import type { LearningPlanView } from '#shared/turn'
import BusySpinner from '../BusySpinner.vue'
import InlineText from './InlineText.vue'

const props = defineProps<{
  plan: LearningPlanView | null
  pending: boolean
}>()

const emit = defineEmits<{
  start: []
  request: []
}>()

// The view marks the current step and each done step on the steps themselves:
// a step is done only when the student's verified work shows it.
function stepState(index: number): 'done' | 'current' | 'next' {
  const step = props.plan?.steps[index]
  if (step?.done) return 'done'
  return step?.current ? 'current' : 'next'
}

function stepClass(state: 'done' | 'current' | 'next'): string {
  if (state === 'current') return 'border-brand-300 bg-brand-50'
  return 'border-ink-200 bg-paper'
}
</script>

<template>
  <section
    class="flex flex-col gap-3 rounded-[8px] border border-ink-200 bg-ink-50/70 px-4 py-4 md:px-5"
    aria-label="Learning plan"
  >
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex flex-col gap-1">
        <h3 v-if="!plan" class="text-sm leading-5 font-semibold text-ink-900">
          No learning plan yet
        </h3>
        <h3 v-else class="text-sm leading-5 font-semibold text-ink-900">
          {{ plan.agreed ? 'Your plan for this module' : 'The Teacher suggests this plan' }}
        </h3>
        <p v-if="plan" class="text-xs leading-5 text-ink-500">
          {{ plan.agreed ? 'Work through the steps in order.' : 'Agree to it when you are ready to start.' }}
        </p>
      </div>
      <button
        v-if="!plan?.agreed"
        type="button"
        class="inline-flex min-h-11 items-center gap-2 rounded-[6px] bg-accent px-3.5 text-xs font-medium text-on-accent hover:bg-accent-hover disabled:cursor-wait disabled:opacity-70 md:min-h-8"
        :disabled="pending"
        :aria-busy="pending ? true : undefined"
        @click="plan ? emit('start') : emit('request')"
      >
        <BusySpinner v-if="pending" />
        {{ plan ? 'Start' : 'Ask for a plan' }}
      </button>
      <span
        v-else
        class="rounded-[4px] bg-brand-50 px-1.5 py-0.5 font-mono text-[10px] leading-[15px] tracking-[0.25px] text-brand-700 uppercase"
      >In progress</span>
    </div>

    <ol v-if="plan" class="flex flex-col gap-1.5">
      <li
        v-for="(step, index) in plan.steps"
        :key="step.id"
        class="flex items-start gap-2 rounded-[6px] border px-3 py-2 text-[13px] leading-5"
        :class="stepClass(stepState(index))"
      >
        <span
          class="mt-0.5 font-mono text-[11px] leading-5"
          :class="stepState(index) === 'current' ? 'text-brand-600' : 'text-ink-400'"
        >{{ stepState(index) === 'done' ? '✓' : index + 1 }}</span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span
            :class="stepState(index) === 'done' ? 'text-ink-500 line-through decoration-ink-300' : 'text-ink-800'"
          ><InlineText :text="step.title" /></span>
          <span
            v-if="step.reason"
            class="text-xs leading-5 text-ink-500"
            data-step-reason
          ><InlineText :text="step.reason" /></span>
          <span
            v-if="step.reading"
            class="text-xs leading-5 text-brand-700"
            data-step-reading
          >Read §{{ step.reading.section }} of <em>{{ step.reading.documentTitle }}</em><template v-if="step.reading.page !== null">, p. {{ step.reading.page }}</template></span>
        </span>
        <span
          v-if="stepState(index) === 'current'"
          class="shrink-0 rounded-[4px] bg-brand-100 px-1.5 py-0.5 text-[10px] leading-[15px] font-medium text-brand-700"
        >Now</span>
      </li>
    </ol>
  </section>
</template>
