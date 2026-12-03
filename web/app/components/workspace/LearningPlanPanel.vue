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

const doneCount = computed(() => props.plan?.steps.filter(step => step.done).length ?? 0)
</script>

<template>
  <section
    class="flex flex-col gap-4 rounded-lg border border-ink-200 bg-paper p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5"
    aria-label="Learning plan"
  >
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-1">
        <h3 class="text-base font-semibold text-ink-900">
          <template v-if="!plan">No learning plan yet</template>
          <template v-else>{{ plan.agreed ? 'Your plan for this module' : 'The Teacher suggests this plan' }}</template>
        </h3>
        <p class="text-sm text-ink-600">
          <template v-if="!plan">The Teacher can lay out the steps for this module with you.</template>
          <template v-else-if="plan.agreed">{{ doneCount }} of {{ plan.steps.length }} steps done. Work through them in order.</template>
          <template v-else>Agree to it when you are ready to start.</template>
        </p>
      </div>
      <button
        v-if="!plan?.agreed"
        type="button"
        class="inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover disabled:cursor-wait disabled:opacity-70 md:min-h-9"
        :disabled="pending"
        :aria-busy="pending ? true : undefined"
        @click="plan ? emit('start') : emit('request')"
      >
        <BusySpinner v-if="pending" />
        {{ plan ? 'Start the plan' : 'Ask for a plan' }}
      </button>
    </div>

    <!-- A stepper: each step's marker sits on one line that joins the steps. -->
    <ol v-if="plan" class="flex flex-col">
      <li
        v-for="(step, index) in plan.steps"
        :key="step.id"
        class="relative flex gap-3 pb-4 last:pb-0"
      >
        <span
          v-if="index < plan.steps.length - 1"
          class="absolute top-7 bottom-1 left-3 w-px -translate-x-1/2"
          :class="stepState(index) === 'done' ? 'bg-emerald-300' : 'bg-ink-200'"
          aria-hidden="true"
        />
        <span
          class="relative grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums"
          :class="{
            'bg-emerald-600 text-paper': stepState(index) === 'done',
            'bg-accent text-on-accent ring-4 ring-brand-100': stepState(index) === 'current',
            'border border-ink-300 bg-paper text-ink-500': stepState(index) === 'next',
          }"
          aria-hidden="true"
        >
          <svg v-if="stepState(index) === 'done'" viewBox="0 0 24 24" class="size-3.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10" /></svg>
          <template v-else>{{ index + 1 }}</template>
        </span>
        <span class="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
          <span class="text-sm/5" :class="{
            'text-ink-500': stepState(index) === 'done',
            'font-semibold text-ink-900': stepState(index) === 'current',
            'text-ink-700': stepState(index) === 'next',
          }">
            <span class="sr-only">{{ stepState(index) === 'done' ? 'Done: ' : stepState(index) === 'current' ? 'Current step: ' : '' }}</span>
            <InlineText :text="step.title" />
          </span>
          <span
            v-if="step.reason"
            class="text-sm/5 text-ink-600"
            data-step-reason
          ><InlineText :text="step.reason" /></span>
          <span
            v-if="step.reading"
            class="inline-flex items-start gap-1.5 text-sm/5 text-brand-700"
            data-step-reading
          >
            <svg viewBox="0 0 24 24" class="mt-0.5 size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5zM12 6v13.5" /></svg>
            <span>Read §{{ step.reading.section }} of <em>{{ step.reading.documentTitle }}</em><template v-if="step.reading.page !== null">, p. {{ step.reading.page }}</template></span>
          </span>
        </span>
      </li>
    </ol>
  </section>
</template>
