<script setup lang="ts">
import type { InterviewQuote, StaffInterview } from '#shared/interview'
import { analysisNote, interviewOutcome, timeTakenText } from '~/review/interviews'

// One Interview: its log, and for the owning lecturer its analysis. A reader who was sent no
// analysis sees nothing about one.
const props = defineProps<{
  interview: StaffInterview
  title: string
  retrying: boolean
  retryFailed: boolean
  // The list is being read again.
  checking: boolean
}>()
defineEmits<{ retry: [], check: [] }>()

const note = computed(() => analysisNote(props.interview))
const analysis = computed(() => props.interview.analysis?.status === 'ready' ? props.interview.analysis.analysis : null)

// Each statement of the analysis that rests on answers, with them beside it.
const statements = computed(() => analysis.value
  ? [
      {
        heading: 'Topics',
        rows: analysis.value.topics.map(topic => ({ title: topic.moduleName, notYetStudied: topic.notYetStudied, text: topic.explained, quotes: topic.quotes })),
      },
      {
        heading: 'Misunderstood or left vague',
        rows: analysis.value.unclear.map(item => ({ title: '', notYetStudied: false, text: item.point, quotes: item.quotes })),
      },
    ].filter(group => group.rows.length)
  : [])
const quoteKey = (quote: InterviewQuote) => `${quote.number}:${quote.text}`
const button = 'min-h-11 rounded-md border border-default px-4 text-sm font-medium text-highlighted hover:border-brand-300 hover:bg-brand-50 disabled:opacity-50'
</script>

<template>
  <details class="group/record mt-3 rounded-lg border border-default bg-default shadow-xs" data-testid="review-interview">
    <summary class="flex min-h-11 cursor-pointer list-none items-center gap-2 p-3 text-sm [&::-webkit-details-marker]:hidden">
      <span aria-hidden="true" class="text-xs text-muted transition-transform group-open/record:rotate-90">▶</span>
      <span class="min-w-0 [overflow-wrap:anywhere]">
        <strong class="text-highlighted">{{ title }}</strong>
        <span class="block text-muted">{{ interviewOutcome(interview) }}</span>
      </span>
    </summary>
    <div class="flex min-w-0 flex-col gap-4 border-t border-default p-3">
      <ol class="flex flex-col gap-3">
        <li v-for="turn in interview.turns" :key="turn.number" class="min-w-0 text-sm">
          <p class="font-medium text-highlighted [overflow-wrap:anywhere]">{{ turn.number }}. {{ turn.question }}</p>
          <p v-if="turn.answer === null" class="mt-1 text-muted">Not answered.</p>
          <template v-else>
            <p class="mt-1 rounded-sm bg-muted p-3 whitespace-pre-wrap text-default [overflow-wrap:anywhere]">{{ turn.answer }}</p>
            <p class="mt-1 text-xs text-muted">
              Took {{ timeTakenText(turn) }}
              <span v-if="turn.pasted" class="ml-1 rounded-sm bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">Pasted text</span>
            </p>
          </template>
        </li>
      </ol>

      <section v-if="analysis" class="flex flex-col gap-3 border-t border-default pt-3 text-sm" data-testid="interview-analysis">
        <h3 class="text-sm font-semibold text-highlighted">Written by AI, not a grade</h3>
        <p class="max-w-prose text-default [overflow-wrap:anywhere]">{{ analysis.summary }}</p>
        <div v-for="group in statements" :key="group.heading">
          <h4 class="text-xs font-semibold tracking-wide text-muted uppercase">{{ group.heading }}</h4>
          <ul class="mt-1 divide-y divide-default">
            <li v-for="(row, index) in group.rows" :key="index" class="grid grid-cols-[minmax(0,1fr)] gap-2 py-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-4">
              <div class="min-w-0 [overflow-wrap:anywhere]">
                <p v-if="row.title" class="font-medium text-highlighted">
                  {{ row.title }}
                  <span v-if="row.notYetStudied" class="ml-1 rounded-sm bg-ink-100 px-1.5 py-0.5 text-xs font-normal text-ink-700">Not yet studied</span>
                </p>
                <p class="text-default">{{ row.text }}</p>
              </div>
              <ul class="flex min-w-0 flex-col gap-1">
                <li v-for="quote in row.quotes" :key="quoteKey(quote)" class="border-l-2 border-brand-200 pl-2 text-muted [overflow-wrap:anywhere]">
                  <q class="text-default">{{ quote.text }}</q> (answer {{ quote.number }})
                </li>
              </ul>
            </li>
          </ul>
        </div>
        <div v-if="analysis.followUps.length">
          <h4 class="text-xs font-semibold tracking-wide text-muted uppercase">Questions to ask in person</h4>
          <ul class="mt-1 list-disc pl-5 text-default">
            <li v-for="(question, index) in analysis.followUps" :key="index" class="[overflow-wrap:anywhere]">{{ question }}</li>
          </ul>
        </div>
      </section>
      <div v-else-if="note" class="flex flex-wrap items-center gap-3 border-t border-default pt-3 text-sm" data-testid="interview-analysis">
        <p role="status" class="text-muted">{{ note }}</p>
        <button v-if="interview.analysis?.status === 'failed'" type="button" :class="button" :disabled="retrying" @click="$emit('retry')">
          {{ retrying ? 'Asking again…' : 'Try again' }}
        </button>
        <button v-else-if="interview.analysis?.status === 'pending'" type="button" :class="button" :disabled="checking" @click="$emit('check')">
          Check again
        </button>
        <p v-if="retryFailed" role="alert" class="text-rose-700">That did not work. Try again.</p>
      </div>
    </div>
  </details>
</template>
