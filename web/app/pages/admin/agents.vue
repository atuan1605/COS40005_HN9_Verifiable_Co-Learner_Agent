<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminNotice from '~/components/admin/AdminNotice.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import AdminTabs from '~/components/admin/AdminTabs.vue'
import TablePager from '~/components/admin/TablePager.vue'
import { usePager } from '~/admin/pager'
import { rateText } from '~/admin/rate'
import { clockText, dayText } from '~/admin/time'
import type { AdminPayload } from '~/admin/decisions'
import { runFailed, runSourceText, runStatusText, tokensText } from '~/staff/co-learner-run-text'
import { teacherPhaseText, teacherRunFailed, teacherRunStatusText } from '~/staff/teacher-run-text'

definePageMeta({ layout: 'admin', middleware: 'signed-in' })
useHead({ title: 'Agents' })

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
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

// One agent at a time; the other keeps its filters while hidden.
const agentTabs = [
  { id: 'teacher', label: 'Teacher' },
  { id: 'co-learner', label: 'Co-learner' },
] as const
const agentTab = ref<typeof agentTabs[number]['id']>('teacher')

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

interface Tile {
  label: string
  // The last 30 days, large; then its share of the runs and the all-time figure, small.
  value: string
  rate?: string
  allTime: string
  detail?: string
  // A count of things that went wrong, shown in rose once it is above zero.
  bad?: boolean
}

function countTile(label: string, recent: number, recentRuns: number, ever: number, bad = true): Tile {
  return { label, value: recent.toLocaleString('en'), rate: `${rateText(recent, recentRuns)} of runs`, allTime: ever.toLocaleString('en'), bad: bad && recent > 0 }
}

function tokenTile(recent: { inputTokens: number, outputTokens: number }, ever: { inputTokens: number, outputTokens: number }): Tile {
  return {
    label: 'Tokens',
    value: compact.format(recent.inputTokens + recent.outputTokens),
    detail: tokensText({ input: recent.inputTokens, output: recent.outputTokens }),
    allTime: compact.format(ever.inputTokens + ever.outputTokens),
  }
}

// Each agent's last 30 days as tiles, with every run so far beside each figure.
const agents = computed(() => {
  if (!data.value) return []
  const teacher = data.value.teacherRuns.totals
  const coLearner = data.value.coLearnerRuns.totals
  return [
    {
      id: 'teacher' as const,
      note: 'One run per proposing turn (propose, VerifyShield, reply) and per plan asked for when a module opens.',
      tiles: [
        { label: 'Runs', value: teacher.lastThirtyDays.runs.toLocaleString('en'), allTime: teacher.allTime.runs.toLocaleString('en') },
        countTile('Failed', teacher.lastThirtyDays.failed, teacher.lastThirtyDays.runs, teacher.allTime.failed),
        countTile('Step cap', teacher.lastThirtyDays.stepCap, teacher.lastThirtyDays.runs, teacher.allTime.stepCap),
        tokenTile(teacher.lastThirtyDays, teacher.allTime),
      ] satisfies Tile[],
    },
    {
      id: 'co-learner' as const,
      note: 'One run per Mistake analysis. Raw output is what the model returned before the VerifyShield screened it, so it may quote code or an answer the check removed.',
      tiles: [
        { label: 'Runs', value: coLearner.lastThirtyDays.runs.toLocaleString('en'), allTime: coLearner.allTime.runs.toLocaleString('en') },
        countTile('Timed out', coLearner.lastThirtyDays.timeout, coLearner.lastThirtyDays.runs, coLearner.allTime.timeout),
        countTile('Blocked', coLearner.lastThirtyDays.blocked, coLearner.lastThirtyDays.runs, coLearner.allTime.blocked, false),
        tokenTile(coLearner.lastThirtyDays, coLearner.allTime),
      ] satisfies Tile[],
    },
  ]
})
</script>
<template>
  <AdminLoadFailed
    v-if="error"
    :refused="refused"
    @retry="refresh()"
  />
  <section
    v-else-if="data"
    class="page-enter flex min-w-0 flex-col gap-6"
  >
    <AdminPageTitle
      title="Agents"
      description="What the Teacher and the Co-learner cost and how often they failed, then each agent's latest 200 runs across every student. Times are UTC."
    />
    <AdminNotice tone="info">
      No student, prompt or code is shown here. Open a student's review for their runs; that opening is written to the access log.
    </AdminNotice>

    <AdminTabs
      v-model="agentTab"
      :tabs="agentTabs"
      label="Agents"
    />

        <section
          v-for="agent in agents"
          v-show="agentTab === agent.id"
          :id="`${agent.id}-panel`"
          :key="agent.id"
          role="tabpanel"
          :aria-labelledby="`${agent.id}-tab`"
          class="flex min-w-0 flex-col gap-6"
        >
          <p class="max-w-prose text-sm text-muted">
            {{ agent.note }}
          </p>
          <div class="flex flex-col gap-3">
            <h2 class="text-sm font-semibold text-highlighted">
              Last 30 days
            </h2>
            <dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div
                v-for="tile in agent.tiles"
                :key="tile.label"
                class="flex flex-col gap-1 rounded-lg border border-default bg-default p-4 shadow-xs"
              >
                <dt class="text-xs font-medium tracking-wide text-muted uppercase">
                  {{ tile.label }}
                </dt>
                <dd class="flex flex-col gap-1">
                  <span class="flex flex-wrap items-baseline gap-x-2">
                    <span
                      class="font-semibold tabular-nums"
                      :class="[tile.label === 'Runs' ? 'text-3xl' : 'text-xl', tile.bad ? 'text-rose-700' : 'text-highlighted']"
                    >{{ tile.value }}</span>
                    <span
                      v-if="tile.rate"
                      class="text-sm text-muted tabular-nums"
                    >{{ tile.rate }}</span>
                  </span>
                  <span
                    v-if="tile.detail"
                    class="text-xs text-muted tabular-nums"
                  >{{ tile.detail }}</span>
                  <span class="text-xs text-muted tabular-nums">All time: {{ tile.allTime }}</span>
                </dd>
              </div>
            </dl>
          </div>

          <h2 class="text-sm font-semibold text-highlighted">
            The latest 200 runs
          </h2>

          <template v-if="agent.id === 'teacher'">
            <p v-if="!data.teacherRuns.runs.length" class="text-sm text-muted">
              The Teacher has not run yet.
            </p>
            <div v-else class="overflow-hidden rounded-xl border border-default bg-default shadow-xs">
              <div class="grid grid-cols-2 gap-3 border-b border-default p-4 md:flex md:items-end">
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
                class="border-b border-default px-4 py-2"
              />
              <p v-if="!teacherRuns.length" class="px-4 py-12 text-center text-sm text-muted">
                No Teacher runs match these filters.
              </p>
              <div v-else class="overflow-x-auto">
                <table class="admin-table stack">
                  <caption class="sr-only">
                    The latest Teacher runs
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">When</th>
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
                      <td class="lead whitespace-nowrap max-md:order-[-3] max-md:self-center" data-label="When">
                        <time v-if="run.startedAt" :datetime="run.startedAt" class="flex gap-2 md:flex-col md:gap-0">
                          <span class="text-highlighted max-md:text-xs max-md:text-muted">{{ dayText(run.startedAt) }}</span>
                          <span class="num text-muted">{{ clockText(run.startedAt) }}</span>
                        </time>
                        <span v-else class="text-xs text-muted">Before times were kept</span>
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
            <div v-else class="overflow-hidden rounded-xl border border-default bg-default shadow-xs">
              <div class="grid grid-cols-2 gap-3 border-b border-default p-4 md:flex md:items-end">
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
                class="border-b border-default px-4 py-2"
              />
              <p v-if="!coLearnerRuns.length" class="px-4 py-12 text-center text-sm text-muted">
                No Co-learner runs match these filters.
              </p>
              <div v-else class="overflow-x-auto">
                <table class="admin-table stack">
                  <caption class="sr-only">
                    The latest Co-learner runs
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">When</th>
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
                      <td class="lead whitespace-nowrap max-md:order-[-3] max-md:self-center" data-label="When">
                        <time v-if="run.startedAt" :datetime="run.startedAt" class="flex gap-2 md:flex-col md:gap-0">
                          <span class="text-highlighted max-md:text-xs max-md:text-muted">{{ dayText(run.startedAt) }}</span>
                          <span class="num text-muted">{{ clockText(run.startedAt) }}</span>
                        </time>
                        <span v-else class="text-xs text-muted">Before times were kept</span>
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
                          <pre class="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words">{{ run.rawOutput }}</pre>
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
  </section>
  <PageLoading
    v-else
    label="Opening agent runs"
  />
</template>
