<script setup lang="ts">
import { carriedFrom } from '~/lecturer/place'
import type { ReviewCoLearnerRun } from '#shared/staff-review'
import { runFailed, runSourceText, runStatusText, tokensText } from '~/staff/co-learner-run-text'
import { timeText } from '~/staff/time-text'

// The Co-learner's run log for the reviewed student: what each run cost, how long each stage took,
// how it ended, the analysis as checked and the model's raw output before the check. It holds no
// prompt or student message.
defineProps<{ runs: readonly ReviewCoLearnerRun[], studentNumber: string }>()
// Links to the review's other pages keep the lecturer's place.
const fromQuery = carriedFrom(useRoute().query.from)
const emit = defineEmits<{ showEvent: [eventId: number] }>()

function target(run: ReviewCoLearnerRun): string {
  return run.exerciseId ?? (run.questionId ? `question ${run.questionId}` : '')
}
</script>

<template>
  <section aria-labelledby="co-learner-runs-heading" class="flex flex-col gap-3" data-testid="review-co-learner-runs">
    <h2 id="co-learner-runs-heading" class="text-base font-semibold text-highlighted">
      Co-learner runs
    </h2>
    <p class="max-w-prose text-sm text-muted">
      Each time the Co-learner analysed failed work: the time each stage took, the tokens it used, how it ended and the analysis as the VerifyShield checked it, and the raw output the model returned before that check, which may quote code or an answer the check removed. Prompts and messages are not kept here.
    </p>
    <p v-if="!runs.length" class="text-sm text-muted">
      No Co-learner runs yet.
    </p>
    <div v-else class="overflow-x-auto rounded-lg border border-default bg-default shadow-xs">
      <table class="review-table w-full text-left text-sm">
        <thead class="border-b border-default bg-muted text-xs font-semibold tracking-wide text-muted uppercase">
          <tr>
            <th scope="col" class="px-3 py-2">When</th>
            <th scope="col" class="px-3 py-2">Source</th>
            <th scope="col" class="px-3 py-2">Module · exercise or question</th>
            <th scope="col" class="px-3 py-2">Outcome</th>
            <th scope="col" class="px-3 py-2">Model · check</th>
            <th scope="col" class="px-3 py-2">Tokens</th>
            <th scope="col" class="px-3 py-2">Checked analysis</th>
            <th scope="col" class="px-3 py-2">Raw output</th>
            <th scope="col" class="px-3 py-2">Evidence</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="run in runs" :key="run.turnId" class="border-b border-default align-top last:border-b-0">
            <td class="px-3 py-2 text-xs whitespace-nowrap text-muted" data-label="When">
              <time :datetime="run.startedAt">{{ timeText(run.startedAt) }}</time>
            </td>
            <td class="px-3 py-2 whitespace-nowrap text-default max-md:text-xs" data-label="Source">{{ runSourceText(run.source) }}</td>
            <td class="px-3 py-2 text-default max-md:text-xs" data-label="Module">
              {{ run.moduleName }}
              <span class="block font-mono text-xs text-muted max-md:inline">{{ target(run) }}</span>
            </td>
            <td class="lead px-3 py-2 max-md:font-medium" :class="runFailed(run) ? 'text-rose-700' : 'text-default'">{{ runStatusText(run) }}</td>
            <td class="px-3 py-2 font-mono text-xs whitespace-nowrap text-default" data-label="Model · check">{{ run.modelMs }} ms · {{ run.verificationMs }} ms</td>
            <td class="px-3 py-2 font-mono text-xs whitespace-nowrap text-default" data-label="Tokens">{{ tokensText(run.tokens) }}</td>
            <td class="lead px-3 py-2 text-default">
              <template v-if="run.analysis">
                <ul class="flex flex-col gap-1">
                  <li v-for="(mistake, index) in run.analysis.mistakes" :key="index" class="[overflow-wrap:anywhere]">
                    {{ mistake.observation }}
                    <span class="font-mono text-xs text-muted">({{ mistake.errorKind }}, {{ mistake.confidence }})</span>
                  </li>
                </ul>
                <p class="mt-1 text-xs text-muted">
                  Pattern {{ run.analysis.pattern ?? 'none' }} · focus {{ run.analysis.suggestedFocus }}
                </p>
              </template>
              <span v-else class="text-muted">None</span>
            </td>
            <td class="wide min-w-48 max-w-md px-3 py-2 text-default">
              <details v-if="run.rawOutput">
                <summary class="cursor-pointer text-xs font-medium text-brand-700 underline-offset-4 hover:underline max-md:py-3.5">
                  Show<span class="md:sr-only"> raw output</span>
                </summary>
                <pre class="mt-2 max-h-64 overflow-auto rounded-sm bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words">{{ run.rawOutput }}</pre>
              </details>
              <span v-else class="text-xs text-muted">Not kept<span class="md:sr-only"> raw output</span></span>
            </td>
            <td class="evidence px-3 py-2 text-xs whitespace-nowrap">
              <a
                v-if="run.evidence?.kind === 'submission'"
                :href="`#submission-${run.evidence.submissionId}`"
                class="inline-flex items-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11"
              >Open</a>
              <a
                v-else-if="run.evidence?.kind === 'event'"
                :href="`#event-${run.evidence.eventId}`"
                class="inline-flex items-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11"
                @click.exact.prevent="emit('showEvent', run.evidence.eventId)"
              >Open</a>
              <a
                v-else-if="run.evidence?.kind === 'snapshot'"
                :href="`#event-${run.evidence.eventId}`"
                class="inline-flex items-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11"
                @click.exact.prevent="emit('showEvent', run.evidence.eventId)"
              >Open (code not kept)</a>
              <NuxtLink
                v-else-if="run.evidence?.kind === 'message'"
                :to="{ path: `/review/${studentNumber}/conversations/${run.evidence.moduleId}`, query: fromQuery, hash: `#message-${run.evidence.messageId}` }"
                class="inline-flex items-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11"
              >Open</NuxtLink>
              <span v-else class="text-muted">Not available</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
