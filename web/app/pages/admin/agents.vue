<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminHeader from '~/components/admin/AdminHeader.vue'
import TablePager from '~/components/admin/TablePager.vue'
import { usePager } from '~/admin/pager'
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

// Each table's filters narrow the runs already read, as they change.
const teacherModule = ref('')
const teacherPhase = ref<'' | 'turn' | 'plan'>('')
const teacherOutcome = ref<'' | 'ok' | 'quiet' | 'step_cap' | 'failed'>('')
const teacherRuns = computed(() => (data.value?.teacherRuns.runs ?? []).filter(run =>
  (!teacherModule.value || run.moduleName === teacherModule.value)
  && (!teacherPhase.value || run.phase === teacherPhase.value)
  && (!teacherOutcome.value || run.outcome === teacherOutcome.value)))
const teacherPager = reactive(usePager(teacherRuns, { resetOn: [teacherModule, teacherPhase, teacherOutcome] }))

const coLearnerModule = ref('')
const coLearnerSource = ref<'' | 'submission' | 'run' | 'quiz_answer' | 'student_message'>('')
const coLearnerOutcome = ref<'' | 'ok' | 'timeout' | 'blocked'>('')
const coLearnerRuns = computed(() => (data.value?.coLearnerRuns.runs ?? []).filter(run =>
  (!coLearnerModule.value || run.moduleName === coLearnerModule.value)
  && (!coLearnerSource.value || run.source === coLearnerSource.value)
  && (!coLearnerOutcome.value || run.outcome === coLearnerOutcome.value)))
const coLearnerPager = reactive(usePager(coLearnerRuns, { resetOn: [coLearnerModule, coLearnerSource, coLearnerOutcome] }))

// The modules named in an agent's runs, for its Module filter.
function moduleNames(runs: readonly { moduleName: string }[]): string[] {
  return [...new Set(runs.map(run => run.moduleName))].sort()
}
const teacherModules = computed(() => moduleNames(data.value?.teacherRuns.runs ?? []))
const coLearnerModules = computed(() => moduleNames(data.value?.coLearnerRuns.runs ?? []))
const coLearnerSources = ['submission', 'run', 'quiz_answer', 'student_message'] as const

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
          <h1 class="text-2xl font-semibold tracking-tight text-highlighted">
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
          class="flex min-w-0 flex-col gap-5 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6"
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
              <div v-for="tile in agent.tiles(span.key)" :key="tile.label" class="rounded-lg border border-default bg-ink-50 p-3">
                <dt class="text-xs font-medium tracking-wide text-muted uppercase">{{ tile.label }}</dt>
                <dd :class="tile.mono ? 'font-mono text-sm font-semibold text-highlighted' : 'text-2xl font-semibold text-highlighted tabular-nums'">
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
            <div v-else class="overflow-hidden rounded-lg border border-default bg-default">
              <div class="grid grid-cols-2 gap-3 border-b border-default p-3 md:flex md:items-end">
                <label class="admin-filter col-span-2 md:w-64">
                  <span>Module</span>
                  <select v-model="teacherModule" name="teacherModule">
                    <option value="">
                      All modules
                    </option>
                    <option v-for="name in teacherModules" :key="name" :value="name">
                      {{ name }}
                    </option>
                  </select>
                </label>
                <label class="admin-filter md:w-36">
                  <span>Kind</span>
                  <select v-model="teacherPhase" name="teacherPhase">
                    <option value="">
                      All kinds
                    </option>
                    <option value="turn">
                      Turn
                    </option>
                    <option value="plan">
                      Plan
                    </option>
                  </select>
                </label>
                <label class="admin-filter md:w-44">
                  <span>Outcome</span>
                  <select v-model="teacherOutcome" name="teacherOutcome">
                    <option value="">
                      All outcomes
                    </option>
                    <option value="ok">
                      Replied
                    </option>
                    <option value="quiet">
                      Quiet or blocked
                    </option>
                    <option value="step_cap">
                      Step cap
                    </option>
                    <option value="failed">
                      Failed
                    </option>
                  </select>
                </label>
              </div>
              <TablePager
                v-model:page="teacherPager.page"
                :page-size="teacherPager.pageSize"
                :total="teacherPager.total"
                :page-count="teacherPager.pageCount"
                label="Teacher runs pages"
                :noun="['run', 'runs']"
                class="border-b border-default px-3 py-2"
              />
              <p v-if="!teacherRuns.length" class="px-4 py-10 text-center text-sm text-muted">
                No Teacher runs match these filters.
              </p>
              <div v-else class="overflow-x-auto">
                <table class="admin-table stack">
                  <caption class="sr-only">
                    The latest Teacher runs
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">When (UTC)</th>
                      <th scope="col">Kind</th>
                      <th scope="col">Module</th>
                      <th scope="col">Outcome</th>
                      <th scope="col">Time</th>
                      <th scope="col">Tokens</th>
                      <th scope="col">Turn</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="run in teacherPager.pageRows" :key="`${run.turnId}-${run.phase}`">
                      <td class="lead whitespace-nowrap text-muted max-md:order-[-3] max-md:self-center max-md:text-xs" data-label="When">
                        <time :datetime="run.startedAt">{{ timeText(run.startedAt) }}</time>
                      </td>
                      <td class="whitespace-nowrap" data-label="Kind">{{ teacherPhaseText(run.phase) }}</td>
                      <td class="lead wide font-medium text-highlighted max-md:order-[-1] md:font-normal md:text-default" data-label="Module">{{ run.moduleName }}</td>
                      <td class="lead end max-md:order-[-2]" data-label="Outcome"><span class="admin-badge" :class="teacherRunFailed(run) ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'">{{ teacherRunStatusText(run) }}</span></td>
                      <td class="num md:whitespace-nowrap" data-label="Time">{{ run.modelMs }} ms</td>
                      <td class="num md:whitespace-nowrap" data-label="Tokens">{{ tokensText(run.tokens) }}</td>
                      <td class="num text-muted" data-label="Turn">{{ run.turnId.slice(0, 8) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </template>

          <template v-else>
            <p v-if="!data.coLearnerRuns.runs.length" class="text-sm text-muted">
              The Co-learner has not run yet.
            </p>
            <div v-else class="overflow-hidden rounded-lg border border-default bg-default">
              <div class="grid grid-cols-2 gap-3 border-b border-default p-3 md:flex md:items-end">
                <label class="admin-filter col-span-2 md:w-64">
                  <span>Module</span>
                  <select v-model="coLearnerModule" name="coLearnerModule">
                    <option value="">
                      All modules
                    </option>
                    <option v-for="name in coLearnerModules" :key="name" :value="name">
                      {{ name }}
                    </option>
                  </select>
                </label>
                <label class="admin-filter md:w-40">
                  <span>Source</span>
                  <select v-model="coLearnerSource" name="coLearnerSource">
                    <option value="">
                      All sources
                    </option>
                    <option v-for="source in coLearnerSources" :key="source" :value="source">
                      {{ runSourceText(source) }}
                    </option>
                  </select>
                </label>
                <label class="admin-filter md:w-40">
                  <span>Outcome</span>
                  <select v-model="coLearnerOutcome" name="coLearnerOutcome">
                    <option value="">
                      All outcomes
                    </option>
                    <option value="ok">
                      Checked
                    </option>
                    <option value="timeout">
                      Timed out
                    </option>
                    <option value="blocked">
                      Blocked
                    </option>
                  </select>
                </label>
              </div>
              <TablePager
                v-model:page="coLearnerPager.page"
                :page-size="coLearnerPager.pageSize"
                :total="coLearnerPager.total"
                :page-count="coLearnerPager.pageCount"
                label="Co-learner runs pages"
                :noun="['run', 'runs']"
                class="border-b border-default px-3 py-2"
              />
              <p v-if="!coLearnerRuns.length" class="px-4 py-10 text-center text-sm text-muted">
                No Co-learner runs match these filters.
              </p>
              <div v-else class="overflow-x-auto">
                <table class="admin-table stack">
                  <caption class="sr-only">
                    The latest Co-learner runs
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">When (UTC)</th>
                      <th scope="col">Source</th>
                      <th scope="col">Module</th>
                      <th scope="col">Outcome</th>
                      <th scope="col">Model · check</th>
                      <th scope="col">Tokens</th>
                      <th scope="col">Raw output</th>
                      <th scope="col">Turn</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="run in coLearnerPager.pageRows" :key="run.turnId">
                      <td class="lead whitespace-nowrap text-muted max-md:order-[-3] max-md:self-center max-md:text-xs" data-label="When">
                        <time :datetime="run.startedAt">{{ timeText(run.startedAt) }}</time>
                      </td>
                      <td class="whitespace-nowrap" data-label="Source">{{ runSourceText(run.source) }}</td>
                      <td class="lead wide font-medium text-highlighted max-md:order-[-1] md:font-normal md:text-default" data-label="Module">{{ run.moduleName }}</td>
                      <td class="lead end max-md:order-[-2]" data-label="Outcome"><span class="admin-badge" :class="runFailed(run) ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'">{{ runStatusText(run) }}</span></td>
                      <td class="num md:whitespace-nowrap" data-label="Model · check">{{ run.modelMs }} ms · {{ run.verificationMs }} ms</td>
                      <td class="num md:whitespace-nowrap" data-label="Tokens">{{ tokensText(run.tokens) }}</td>
                      <td class="wide max-md:order-1 md:min-w-48 md:max-w-md" data-label="Raw output">
                        <details v-if="run.rawOutput">
                          <summary class="cursor-pointer text-xs text-brand-700 underline-offset-4 hover:underline">
                            Show
                          </summary>
                          <pre class="mt-2 max-h-64 overflow-auto rounded-sm bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words">{{ run.rawOutput }}</pre>
                        </details>
                        <span v-else class="text-xs text-muted">Not kept</span>
                      </td>
                      <td class="num text-muted" data-label="Turn">{{ run.turnId.slice(0, 8) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </template>
        </section>
      </template>
      <PageLoading v-else label="Opening agent runs" />
    </main>
  </div>
</template>
