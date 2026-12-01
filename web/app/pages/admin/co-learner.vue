<script setup lang="ts">
import AdminHeader from '~/components/admin/AdminHeader.vue'
import type { AdminPayload } from '~/admin/decisions'
import { runFailed, runSourceText, runStatusText, tokensText } from '~/staff/co-learner-run-text'
import { timeText } from '~/staff/time-text'

definePageMeta({ middleware: 'signed-in' })
useHead({ title: 'Co-learner runs' })

const requestFetch = useRequestFetch()
const { data, error } = await useAsyncData(
  'administrator-co-learner-runs',
  () => requestFetch<AdminPayload>('/api/admin', { method: 'POST', body: { event: 'coLearnerRuns' } }),
)

const refused = computed(() => error.value?.statusCode === 403)
const unavailable = computed(() => Boolean(error.value) && !refused.value)
const totals = computed(() => data.value?.coLearnerRuns.totals)
const spans = [
  { key: 'lastThirtyDays', label: 'Last 30 days' },
  { key: 'allTime', label: 'All time' },
] as const
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-muted">
    <AdminHeader />
    <main class="phone-safe-bottom mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-4 md:p-8">
      <p v-if="refused" role="alert" class="max-w-sm text-sm text-default">
        This page is for the administrator.
      </p>
      <p v-else-if="unavailable" role="alert" class="max-w-sm text-sm text-default">
        This page is unavailable right now.
      </p>
      <section v-else-if="data && totals" class="page-enter flex min-w-0 flex-col gap-4">
        <div class="flex flex-col gap-1">
          <h1 class="text-xl font-semibold tracking-tight text-highlighted">
            Co-learner runs
          </h1>
          <p class="max-w-prose text-sm text-muted">
            What the Co-learner cost and how often it failed, over the last 30 days and over every run, then the latest 200 runs across every student, newest first. No student, analysis, prompt or code is shown here; open a student's review to read their runs' analyses, which writes the access log.
          </p>
        </div>
        <div v-for="span in spans" :key="span.key" class="flex flex-col gap-2">
          <h2 class="text-sm font-semibold text-highlighted">
            {{ span.label }}
          </h2>
          <dl class="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs text-muted">Runs</dt>
              <dd class="text-lg font-semibold text-highlighted">{{ totals[span.key].runs }}</dd>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs text-muted">Timed out</dt>
              <dd class="text-lg font-semibold text-highlighted">{{ totals[span.key].timeout }}</dd>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs text-muted">Blocked</dt>
              <dd class="text-lg font-semibold text-highlighted">{{ totals[span.key].blocked }}</dd>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs text-muted">Tokens</dt>
              <dd class="font-mono text-sm font-semibold text-highlighted">
                {{ tokensText({ input: totals[span.key].inputTokens, output: totals[span.key].outputTokens }) }}
              </dd>
            </div>
          </dl>
        </div>
        <h2 class="text-sm font-semibold text-highlighted">
          The latest 200 runs
        </h2>
        <p v-if="!data.coLearnerRuns.runs.length" class="text-sm text-muted">
          The Co-learner has not run yet.
        </p>
        <div v-else class="overflow-x-auto rounded-lg border border-default bg-default shadow-xs">
          <table class="w-full border-collapse text-left text-sm text-default">
            <caption class="sr-only">
              The latest Co-learner runs
            </caption>
            <thead class="border-y border-default bg-muted text-xs text-muted">
              <tr>
                <th scope="col" class="px-3 py-2 font-medium">When (UTC)</th>
                <th scope="col" class="px-3 py-2 font-medium">Source</th>
                <th scope="col" class="px-3 py-2 font-medium">Module</th>
                <th scope="col" class="px-3 py-2 font-medium">Outcome</th>
                <th scope="col" class="px-3 py-2 font-medium">Model · check</th>
                <th scope="col" class="px-3 py-2 font-medium">Tokens</th>
                <th scope="col" class="px-3 py-2 font-medium">Turn</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="run in data.coLearnerRuns.runs" :key="run.turnId" class="border-t border-default align-top">
                <td class="px-3 py-3 whitespace-nowrap">
                  <time :datetime="run.startedAt">{{ timeText(run.startedAt) }}</time>
                </td>
                <td class="px-3 py-3 whitespace-nowrap">{{ runSourceText(run.source) }}</td>
                <td class="px-3 py-3">{{ run.moduleName }}</td>
                <td class="px-3 py-3" :class="runFailed(run) ? 'text-rose-700' : ''">{{ runStatusText(run) }}</td>
                <td class="px-3 py-3 font-mono text-xs whitespace-nowrap">{{ run.modelMs }} ms · {{ run.verificationMs }} ms</td>
                <td class="px-3 py-3 font-mono text-xs whitespace-nowrap">{{ tokensText(run.tokens) }}</td>
                <td class="px-3 py-3 font-mono text-xs text-muted">{{ run.turnId.slice(0, 8) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>
  </div>
</template>
