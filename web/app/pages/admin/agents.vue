<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminHeader from '~/components/admin/AdminHeader.vue'
import type { AdminPayload } from '~/admin/decisions'
import { runFailed, runSourceText, runStatusText, tokensText } from '~/staff/co-learner-run-text'
import { teacherPhaseText, teacherRunFailed, teacherRunStatusText } from '~/staff/teacher-run-text'
import { timeText } from '~/staff/time-text'

definePageMeta({ middleware: 'signed-in' })
useHead({ title: 'Agents' })

const requestFetch = useRequestFetch()
const { data, error } = useAsyncData(
  'administrator-agent-runs',
  () => requestFetch<AdminPayload>('/api/admin', { method: 'POST', body: { event: 'agentRuns' } }),
  { lazy: true },
)

const refused = computed(() => error.value?.statusCode === 403)
const unavailable = computed(() => Boolean(error.value) && !refused.value)
const spans = [
  { key: 'lastThirtyDays', label: 'Last 30 days' },
  { key: 'allTime', label: 'All time' },
] as const

// Each agent's totals as tiles, in the same order for both spans.
const agents = computed(() => {
  if (!data.value) return []
  const teacher = data.value.teacherRuns.totals
  const coLearner = data.value.coLearnerRuns.totals
  return [
    {
      id: 'teacher',
      name: 'Teacher',
      note: 'One run per proposing turn (propose, VerifyShield, reply) and per plan asked for when a module opens.',
      tiles: (span: typeof spans[number]['key']) => [
        { label: 'Runs', value: String(teacher[span].runs) },
        { label: 'Failed', value: String(teacher[span].failed) },
        { label: 'Step cap', value: String(teacher[span].stepCap) },
        { label: 'Tokens', value: tokensText({ input: teacher[span].inputTokens, output: teacher[span].outputTokens }), mono: true },
      ],
    },
    {
      id: 'co-learner',
      name: 'Co-learner',
      note: 'One run per Mistake analysis. Its raw output is what the model returned before the VerifyShield screened it, so it may quote code or an answer the check removed.',
      tiles: (span: typeof spans[number]['key']) => [
        { label: 'Runs', value: String(coLearner[span].runs) },
        { label: 'Timed out', value: String(coLearner[span].timeout) },
        { label: 'Blocked', value: String(coLearner[span].blocked) },
        { label: 'Tokens', value: tokensText({ input: coLearner[span].inputTokens, output: coLearner[span].outputTokens }), mono: true },
      ],
    },
  ]
})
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
      <template v-else-if="data">
        <div class="page-enter flex flex-col gap-1">
          <h1 class="text-xl font-semibold tracking-tight text-highlighted">
            Agents
          </h1>
          <p class="max-w-prose text-sm text-muted">
            What the Teacher and the Co-learner cost and how often they failed, over the last 30 days and over every run, then each agent's latest 200 runs across every student, newest first. No student, prompt or code is shown here; open a student's review for their runs, which writes the access log.
          </p>
        </div>

        <section
          v-for="agent in agents"
          :key="agent.id"
          :aria-labelledby="`${agent.id}-heading`"
          class="flex min-w-0 flex-col gap-4 rounded-lg border border-default bg-default p-4 shadow-xs"
        >
          <div class="flex flex-col gap-1">
            <h2 :id="`${agent.id}-heading`" class="text-lg font-semibold text-highlighted">
              {{ agent.name }}
            </h2>
            <p class="max-w-prose text-sm text-muted">
              {{ agent.note }}
            </p>
          </div>
          <div v-for="span in spans" :key="span.key" class="flex flex-col gap-2">
            <h3 class="text-sm font-semibold text-highlighted">
              {{ span.label }}
            </h3>
            <dl class="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
              <div v-for="tile in agent.tiles(span.key)" :key="tile.label" class="rounded-lg border border-default bg-muted p-3">
                <dt class="text-xs text-muted">{{ tile.label }}</dt>
                <dd :class="tile.mono ? 'font-mono text-sm font-semibold text-highlighted' : 'text-lg font-semibold text-highlighted'">
                  {{ tile.value }}
                </dd>
              </div>
            </dl>
          </div>

          <h3 class="text-sm font-semibold text-highlighted">
            The latest 200 runs
          </h3>

          <template v-if="agent.id === 'teacher'">
            <p v-if="!data.teacherRuns.runs.length" class="text-sm text-muted">
              The Teacher has not run yet.
            </p>
            <div v-else class="overflow-x-auto rounded-lg border border-default">
              <table class="w-full border-collapse text-left text-sm text-default">
                <caption class="sr-only">
                  The latest Teacher runs
                </caption>
                <thead class="border-b border-default bg-muted text-xs text-muted">
                  <tr>
                    <th scope="col" class="px-3 py-2 font-medium">When (UTC)</th>
                    <th scope="col" class="px-3 py-2 font-medium">Kind</th>
                    <th scope="col" class="px-3 py-2 font-medium">Module</th>
                    <th scope="col" class="px-3 py-2 font-medium">Outcome</th>
                    <th scope="col" class="px-3 py-2 font-medium">Time</th>
                    <th scope="col" class="px-3 py-2 font-medium">Tokens</th>
                    <th scope="col" class="px-3 py-2 font-medium">Turn</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="run in data.teacherRuns.runs" :key="run.turnId" class="border-t border-default align-top">
                    <td class="px-3 py-3 whitespace-nowrap">
                      <time :datetime="run.startedAt">{{ timeText(run.startedAt) }}</time>
                    </td>
                    <td class="px-3 py-3 whitespace-nowrap">{{ teacherPhaseText(run.phase) }}</td>
                    <td class="px-3 py-3">{{ run.moduleName }}</td>
                    <td class="px-3 py-3" :class="teacherRunFailed(run) ? 'text-rose-700' : ''">{{ teacherRunStatusText(run) }}</td>
                    <td class="px-3 py-3 font-mono text-xs whitespace-nowrap">{{ run.modelMs }} ms</td>
                    <td class="px-3 py-3 font-mono text-xs whitespace-nowrap">{{ tokensText(run.tokens) }}</td>
                    <td class="px-3 py-3 font-mono text-xs text-muted">{{ run.turnId.slice(0, 8) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <template v-else>
            <p v-if="!data.coLearnerRuns.runs.length" class="text-sm text-muted">
              The Co-learner has not run yet.
            </p>
            <div v-else class="overflow-x-auto rounded-lg border border-default">
              <table class="w-full border-collapse text-left text-sm text-default">
                <caption class="sr-only">
                  The latest Co-learner runs
                </caption>
                <thead class="border-b border-default bg-muted text-xs text-muted">
                  <tr>
                    <th scope="col" class="px-3 py-2 font-medium">When (UTC)</th>
                    <th scope="col" class="px-3 py-2 font-medium">Source</th>
                    <th scope="col" class="px-3 py-2 font-medium">Module</th>
                    <th scope="col" class="px-3 py-2 font-medium">Outcome</th>
                    <th scope="col" class="px-3 py-2 font-medium">Model · check</th>
                    <th scope="col" class="px-3 py-2 font-medium">Tokens</th>
                    <th scope="col" class="px-3 py-2 font-medium">Raw output</th>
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
                    <td class="min-w-48 max-w-md px-3 py-3">
                      <details v-if="run.rawOutput">
                        <summary class="cursor-pointer text-xs text-brand-700 underline-offset-4 hover:underline">
                          Show
                        </summary>
                        <pre class="mt-2 max-h-64 overflow-auto rounded-sm bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words">{{ run.rawOutput }}</pre>
                      </details>
                      <span v-else class="text-xs text-muted">Not kept</span>
                    </td>
                    <td class="px-3 py-3 font-mono text-xs text-muted">{{ run.turnId.slice(0, 8) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </section>
      </template>
      <PageLoading v-else label="Opening agent runs" />
    </main>
  </div>
</template>
