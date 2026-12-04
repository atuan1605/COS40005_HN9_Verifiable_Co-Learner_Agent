<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import ReviewNavbar from '~/components/review/ReviewNavbar.vue'
import UnavailableNotice from '~/components/UnavailableNotice.vue'
import TraceActivity from '~/components/review/TraceActivity.vue'
import { stampText, zoneText } from '~/staff/local-time'
import type { KnowledgeTrace, KnowledgeTraceStep } from '#shared/staff-review'

// The path is set here, not by the file name: a `[studentNumber]/` folder beside
// `[studentNumber].vue` would nest this page inside the review page.
definePageMeta({ path: '/review/:studentNumber/tracing/:moduleId', middleware: 'signed-in' })

const route = useRoute()
// The lecturer's place on the lecturer page, kept on the links back to the review.
const fromQuery = useCarriedFrom()
// While the navbar's phone menu is open, the page under it is inert.
const menuOpen = ref(false)
const studentNumber = String(route.params.studentNumber)
const moduleId = String(route.params.moduleId)
useHead({ title: `Knowledge Tracing ${studentNumber}` })

// Opening the page is what writes the staff access log, so it is read once on
// the server, and again from the browser only when the reader asks to try again.
const { data, error, status, refresh } = useFetch<KnowledgeTrace>('/api/staff/knowledge-tracing', {
  key: `staff-knowledge-tracing-${studentNumber}-${moduleId}`,
  query: { studentNumber, moduleId },
  getCachedData: () => undefined,
  lazy: true,
})

const refused = computed(() => error.value?.statusCode === 403 || error.value?.statusCode === 401)
const missing = computed(() => error.value?.statusCode === 404)
const unavailable = computed(() => Boolean(error.value) && !refused.value && !missing.value)

const conversationLink = computed(() => ({ path: `/review/${studentNumber}/conversations/${moduleId}`, query: fromQuery.value }))

const percent = (value: number) => `${Math.round(value * 100)}%`
// Times are in the viewer's zone. It is UTC until the page mounts, so the server and the browser's
// first render draw the same text.
const timeZone = useViewerTimeZone()
const when = (time: string) => stampText(time, timeZone.value)

function evidenceText(step: KnowledgeTraceStep): string {
  return step.evidence.kind === 'submission'
    ? `Submission · ${step.evidence.exerciseId} · ${step.evidence.passed ? 'every test passed' : 'not every test passed'}`
    : `Quiz answer · ${step.evidence.questionId} · ${step.evidence.passed ? 'right' : 'wrong'}`
}

// How a step is drawn, keyed by its reason when it did not count, else by its tag.
// Neutral ink for `held`: amber is the Co-learner's and warnings' (docs/agents/palette.md).
type StepKey = KnowledgeTraceStep['tag'] | NonNullable<KnowledgeTraceStep['reason']>
const stepLook: Record<StepKey, { label: string, badge: string, note: string }> = {
  raised: { label: 'Raised', badge: 'bg-emerald-50 text-emerald-700', note: '' },
  held: { label: 'Held', badge: 'border border-ink-300 bg-default text-ink-800', note: 'Mastery never goes down, so it held where it was.' },
  did_not_count: { label: 'Did not count', badge: 'bg-ink-100 text-ink-700', note: '' },
  exercise_already_passed: { label: 'Did not count', badge: 'bg-ink-100 text-ink-700', note: 'The exercise was already passed, so later submissions on it are not evidence.' },
  question_already_answered_right: { label: 'Did not count', badge: 'bg-ink-100 text-ink-700', note: 'The question was already answered right, so later answers to it are not evidence.' },
}
const lookOf = (step: KnowledgeTraceStep) => stepLook[step.reason ?? step.tag]
</script>

<template>
  <div class="review-subpage flex min-h-dvh flex-col bg-muted">
    <ReviewNavbar @menu="menuOpen = $event" />
    <main :inert="menuOpen" class="phone-safe-bottom mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4 md:p-8">
      <NuxtLink :to="{ path: `/review/${studentNumber}`, query: fromQuery }" class="inline-flex min-h-11 items-center gap-1.5 self-start rounded-md text-sm font-medium text-brand-700 hover:text-brand-800 md:min-h-8">
        <UIcon name="i-lucide-arrow-left" class="size-4" aria-hidden="true" />
        Back to the review
      </NuxtLink>
      <p v-if="refused" role="alert" class="max-w-sm text-sm text-default">
        Only the lecturer of the student's course can see Knowledge Tracing.
      </p>
      <p v-else-if="missing" role="alert" class="max-w-sm text-sm text-default">
        There is no such module.
      </p>
      <UnavailableNotice v-else-if="unavailable" :pending="status === 'pending'" @retry="refresh()">
        This page is unavailable right now.
      </UnavailableNotice>
      <template v-else-if="data">
        <section class="page-enter flex flex-col gap-1">
          <h1 class="text-xl font-semibold tracking-tight text-highlighted [overflow-wrap:anywhere]">
            Knowledge Tracing · {{ data.moduleName }}
          </h1>
          <p class="text-sm text-muted [overflow-wrap:anywhere]">
            {{ data.student.displayName }} · <span class="font-mono">{{ data.student.studentNumber }}</span> · times in {{ zoneText(timeZone) }}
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
                  <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="lookOf(step).badge">{{ lookOf(step).label }}</span>
                  <span v-if="step.firstMastered" class="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">First mastered here</span>
                  <span v-if="step.thresholdChanged" class="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Threshold has changed since</span>
                </p>
                <p v-if="lookOf(step).note" class="text-xs text-muted">
                  {{ lookOf(step).note }}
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
        <p v-if="data.untimedMessageCount" class="text-xs text-muted" data-testid="untimed-messages">
          <NuxtLink :to="conversationLink" class="text-brand-700 underline underline-offset-2">
            {{ data.untimedMessageCount }} {{ data.untimedMessageCount === 1 ? 'message' : 'messages' }} without a time
          </NuxtLink>, so placed between no two steps.
        </p>
      </template>
      <PageLoading v-else label="Opening Knowledge Tracing" />
    </main>
  </div>
</template>
