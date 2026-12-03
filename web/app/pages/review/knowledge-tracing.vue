<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import TraceActivity from '~/components/review/TraceActivity.vue'
import type { KnowledgeTrace, KnowledgeTraceStep } from '#shared/staff-review'

// The path is set here, not by the file name: a `[studentNumber]/` folder beside
// `[studentNumber].vue` would nest this page inside the review page.
definePageMeta({ path: '/review/:studentNumber/tracing/:moduleId', middleware: 'signed-in' })

const route = useRoute()
const studentNumber = String(route.params.studentNumber)
const moduleId = String(route.params.moduleId)
useHead({ title: `Knowledge Tracing ${studentNumber}` })

// Opening the page is what writes the staff access log, so it is read once on
// the server and not again from the browser.
const { data, error } = useFetch<KnowledgeTrace>('/api/staff/knowledge-tracing', {
  key: `staff-knowledge-tracing-${studentNumber}-${moduleId}`,
  query: { studentNumber, moduleId },
  getCachedData: () => undefined,
  lazy: true,
})

const refused = computed(() => error.value?.statusCode === 403 || error.value?.statusCode === 401)
const missing = computed(() => error.value?.statusCode === 404)
const unavailable = computed(() => Boolean(error.value) && !refused.value && !missing.value)

const conversationLink = `/review/${studentNumber}/conversations/${moduleId}`

const percent = (value: number) => `${Math.round(value * 100)}%`
// Times are in UTC, as on the review page, so the server and the browser draw the same text.
const when = (time: string) => time.replace('T', ' ').slice(0, 16)

function evidenceText(step: KnowledgeTraceStep): string {
  return step.evidence.kind === 'submission'
    ? `Submission · ${step.evidence.exerciseId} · ${step.evidence.passed ? 'every test passed' : 'not every test passed'}`
    : `Quiz answer · ${step.evidence.questionId} · ${step.evidence.passed ? 'right' : 'wrong'}`
}

const tagText: Record<KnowledgeTraceStep['tag'], string> = { raised: 'Raised', held: 'Held', did_not_count: 'Did not count' }
const tagClass: Record<KnowledgeTraceStep['tag'], string> = {
  raised: 'bg-emerald-50 text-emerald-700',
  held: 'bg-amber-50 text-amber-800',
  did_not_count: 'bg-ink-100 text-ink-700',
}

function reasonText(step: KnowledgeTraceStep): string {
  if (step.reason === 'exercise_already_passed') return 'The exercise was already passed, so later submissions on it are not evidence.'
  if (step.reason === 'question_already_answered_right') return 'The question was already answered right, so later answers to it are not evidence.'
  if (step.tag === 'held') return 'A mistake. Mastery never goes down for one, so it held where it was.'
  return ''
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-muted">
    <header class="phone-safe-top shrink-0 border-b border-default/80 bg-default px-4 py-3 md:px-8">
      <div class="mx-auto flex w-full max-w-3xl items-center justify-between gap-4">
        <NuxtLink :to="`/review/${studentNumber}`" class="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 underline underline-offset-4 md:min-h-0">
          Back to the review
        </NuxtLink>
      </div>
    </header>
    <main class="phone-safe-bottom mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4 md:p-8">
      <p v-if="refused" role="alert" class="max-w-sm text-sm text-default">
        Only the lecturer of the student's course can see Knowledge Tracing.
      </p>
      <p v-else-if="missing" role="alert" class="max-w-sm text-sm text-default">
        There is no such module.
      </p>
      <p v-else-if="unavailable" role="alert" class="max-w-sm text-sm text-default">
        This page is unavailable right now.
      </p>
      <template v-else-if="data">
        <section class="page-enter flex flex-col gap-1">
          <h1 class="text-xl font-semibold tracking-tight text-highlighted [overflow-wrap:anywhere]">
            Knowledge Tracing · {{ data.moduleName }}
          </h1>
          <p class="text-sm text-muted [overflow-wrap:anywhere]">
            {{ data.student.displayName }} · <span class="font-mono">{{ data.student.studentNumber }}</span> · times in UTC
          </p>
        </section>

        <p class="rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-ink-800" data-testid="tracing-note">
          This trace replays the evidence under the current mastery rules and today's threshold of {{ percent(data.threshold) }}.
          It is worked out now, is never stored, and changes nothing.
        </p>

        <p class="text-sm text-muted">
          Before any evidence, mastery starts at <span class="font-mono text-ink-700">{{ percent(data.prior) }}</span>.
        </p>

        <p v-if="!data.steps.length" class="text-sm text-muted">
          No evidence in this module yet.
        </p>
        <template v-else>
          <ol class="flex flex-col gap-2 text-sm" data-testid="tracing-steps">
            <li v-for="(step, index) in data.steps" :key="index" class="flex flex-col gap-2">
              <TraceActivity
                :activity="step.activity"
                :label="index === 0 ? 'Before this step' : 'Since the previous step'"
                :conversation-link="conversationLink"
              />
              <div
                class="flex flex-col gap-1 rounded-lg border border-default bg-default p-3 shadow-xs"
                :class="step.firstMastered ? 'border-l-4 border-l-emerald-500' : ''"
                :data-tag="step.tag"
              >
                <p class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span class="min-w-0 flex-1 text-default [overflow-wrap:anywhere]">{{ evidenceText(step) }}</span>
                  <time :datetime="step.time" class="font-mono text-xs text-ink-500">{{ when(step.time) }}</time>
                </p>
                <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span class="font-mono text-xs text-ink-700">{{ percent(step.before) }} → {{ percent(step.after) }}</span>
                  <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="tagClass[step.tag]">{{ tagText[step.tag] }}</span>
                  <span v-if="step.firstMastered" class="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">First mastered here</span>
                  <span v-if="step.thresholdChanged" class="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Threshold has changed since</span>
                </p>
                <p v-if="reasonText(step)" class="text-xs text-muted">
                  {{ reasonText(step) }}
                </p>
              </div>
            </li>
          </ol>
        </template>
        <TraceActivity
          :activity="data.trailingActivity"
          :label="data.steps.length ? 'After the last step' : 'Activity in this module'"
          :conversation-link="conversationLink"
        />
      </template>
      <PageLoading v-else label="Opening Knowledge Tracing" />
    </main>
  </div>
</template>
