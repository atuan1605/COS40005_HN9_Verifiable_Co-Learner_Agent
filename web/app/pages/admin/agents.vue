<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import AdminTabs from '~/components/admin/AdminTabs.vue'
import CopyIdButton from '~/components/admin/CopyIdButton.vue'
import TablePager from '~/components/admin/TablePager.vue'
import { usePager } from '~/admin/pager'
import { rateText } from '~/admin/rate'
import { clockText, dayText } from '~/admin/time'
import type { AdminAgentRuns } from '#shared/admin'
import { runFailed, runSourceText, runStatusText, tokensText } from '~/staff/co-learner-run-text'
import { teacherPhaseText, teacherRunFailed, teacherRunStatusText } from '~/staff/teacher-run-text'
import { refusedRead } from '~/admin/message'

definePageMeta({ layout: 'admin', middleware: 'signed-in' })
useHead({ title: 'Agents' })

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
  'administrator-agent-runs',
  () => requestFetch<AdminAgentRuns>('/api/admin/agent-runs', { method: 'POST' }),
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
const coLearnerSource = ref<'' | 'submission' | 'run' | 'quiz_answer' | 'student_message' | 'snapshot'>('')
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
const coLearnerSources = ['submission', 'run', 'quiz_answer', 'student_message', 'snapshot'] as const

const refused = computed(() => refusedRead(error.value))

// One agent at a time; the other keeps its filters while hidden.
const agentTabs = [
  { id: 'teacher', label: 'Teacher agent' },
  { id: 'co-learner', label: 'Co-learner agent' },
  { id: 'interviewer', label: 'Interviewer' },
  { id: 'assistant', label: 'Assistant agent' },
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
  const interviewer = data.value.interviewer.totals
  const assistant = data.value.assistant?.totals
  return [
    {
      id: 'teacher' as const,
      note: 'One run per proposing turn, and one per Daily plan.',
      tiles: [
        { label: 'Runs', value: teacher.lastThirtyDays.runs.toLocaleString('en'), allTime: teacher.allTime.runs.toLocaleString('en') },
        countTile('Failed', teacher.lastThirtyDays.failed, teacher.lastThirtyDays.runs, teacher.allTime.failed),
        countTile('Step cap', teacher.lastThirtyDays.stepCap, teacher.lastThirtyDays.runs, teacher.allTime.stepCap),
        tokenTile(teacher.lastThirtyDays, teacher.allTime),
      ] satisfies Tile[],
    },
    {
      id: 'co-learner' as const,
      note: 'One run per Mistake analysis.',
      tiles: [
        { label: 'Runs', value: coLearner.lastThirtyDays.runs.toLocaleString('en'), allTime: coLearner.allTime.runs.toLocaleString('en') },
        countTile('Timed out', coLearner.lastThirtyDays.timeout, coLearner.lastThirtyDays.runs, coLearner.allTime.timeout),
        countTile('Blocked', coLearner.lastThirtyDays.blocked, coLearner.lastThirtyDays.runs, coLearner.allTime.blocked, false),
        tokenTile(coLearner.lastThirtyDays, coLearner.allTime),
      ] satisfies Tile[],
    },
    {
      id: 'interviewer' as const,
      note: 'Questions and analyses, counted on the Interview they were for.',
      tiles: [
        { label: 'Interviews', value: interviewer.lastThirtyDays.interviews.toLocaleString('en'), allTime: interviewer.allTime.interviews.toLocaleString('en') },
        tokenTile(interviewer.lastThirtyDays, interviewer.allTime),
      ] satisfies Tile[],
    },
    {
      id: 'assistant' as const,
      note: assistant ? 'One call per chat message and per module scanned.' : 'These counts could not be read.',
      tiles: assistant
        ? [
            { label: 'Calls', value: assistant.lastThirtyDays.calls.toLocaleString('en'), allTime: assistant.allTime.calls.toLocaleString('en') },
            { ...countTile('Failed', assistant.lastThirtyDays.failures, assistant.lastThirtyDays.calls, assistant.allTime.failures), rate: `${rateText(assistant.lastThirtyDays.failures, assistant.lastThirtyDays.calls)} of calls` },
            tokenTile(assistant.lastThirtyDays, assistant.allTime),
          ] satisfies Tile[]
        : [],
    },
  ]
})

// A model or check time: under a second in milliseconds, above it in seconds.
function msText(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}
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
      description="What each agent costs and how often it fails, then the newest 200 runs of the Teacher agent and Co-learner agent. No student, prompt or code is shown. Times are UTC."
    />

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
      <div class="overflow-hidden rounded-xl border border-default bg-default shadow-xs">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-default px-4 py-3 md:px-6">
          <h2 class="text-xs font-medium tracking-wide text-muted uppercase">
            Last 30 days
          </h2>
          <p class="text-xs text-muted">
            {{ agent.note }}
          </p>
        </div>
        <dl class="grid grid-cols-2 divide-default lg:grid-cols-4 lg:divide-x">
          <div
            v-for="(tile, index) in agent.tiles"
            :key="tile.label"
            class="flex flex-col gap-1 px-4 py-4 md:px-6 md:py-5"
            :class="{ 'max-lg:border-t max-lg:border-default': index >= 2, 'max-lg:border-l max-lg:border-default': index % 2 === 1 }"
          >
            <dt class="text-sm text-muted">
              {{ tile.label }}
            </dt>
            <dd class="flex flex-col gap-1">
              <span class="flex flex-wrap items-baseline gap-x-2">
                <span
                  class="text-2xl font-semibold tracking-tight tabular-nums"
                  :class="tile.bad ? 'text-rose-700' : 'text-highlighted'"
                >{{ tile.value }}</span>
                <span
                  v-if="tile.rate"
                  class="text-sm text-muted tabular-nums"
                >{{ tile.rate }}</span>
              </span>
              <span class="text-xs text-muted tabular-nums">
                <template v-if="tile.detail">{{ tile.detail }} · </template>All time {{ tile.allTime }}
              </span>
            </dd>
          </div>
        </dl>
      </div>

      <template v-if="agent.id === 'teacher'">
        <p
          v-if="!data.teacherRuns.runs.length"
          class="rounded-xl border border-dashed border-ink-300 px-4 py-12 text-center text-sm text-muted"
        >
          The Teacher agent has not run yet.
        </p>
        <div
          v-else
          class="overflow-hidden rounded-xl border border-default bg-default shadow-xs"
        >
          <div class="flex flex-col gap-3 border-b border-default p-4">
            <h2 class="text-sm font-semibold text-highlighted">
              Newest 200 runs
            </h2>
            <div class="grid grid-cols-2 gap-3 md:flex md:items-end">
              <label class="admin-filter col-span-2 md:w-64">
                <span>Module</span>
                <select
                  v-model="teacherModule"
                  name="teacherModule"
                >
                  <option value="">
                    All modules
                  </option>
                  <option
                    v-for="name in teacherModules"
                    :key="name"
                    :value="name"
                  >
                    {{ name }}
                  </option>
                </select>
              </label>
              <label class="admin-filter md:w-36">
                <span>Kind</span>
                <select
                  v-model="teacherPhase"
                  name="teacherPhase"
                >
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
                <select
                  v-model="teacherOutcome"
                  name="teacherOutcome"
                >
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
          </div>
          <TablePager
            v-model:page="teacherPager.page"
            :page-size="teacherPager.pageSize"
            :total="teacherPager.total"
            :page-count="teacherPager.pageCount"
            label="Teacher agent runs pages"
            :noun="['run', 'runs']"
            class="border-b border-default px-4 py-2"
          />
          <p
            v-if="!teacherRuns.length"
            class="px-4 py-12 text-center text-sm text-muted"
          >
            No Teacher agent runs match these filters.
          </p>
          <div
            v-else
            class="overflow-x-auto"
          >
            <table class="admin-table stack">
              <caption class="sr-only">
                The newest Teacher agent runs
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    When
                  </th>
                  <th scope="col">
                    Module
                  </th>
                  <th scope="col">
                    Outcome
                  </th>
                  <th
                    scope="col"
                    class="md:text-right"
                  >
                    Model time
                  </th>
                  <th
                    scope="col"
                    class="md:text-right"
                  >
                    Tokens
                  </th>
                  <th scope="col">
                    Turn
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="run in teacherPager.pageRows"
                  :key="`${run.turnId}-${run.phase}`"
                >
                  <td
                    class="lead whitespace-nowrap max-md:order-[-3] max-md:self-center"
                    data-label="When"
                  >
                    <time
                      v-if="run.startedAt"
                      :datetime="run.startedAt"
                      class="flex gap-2 md:flex-col md:gap-0"
                    >
                      <span class="text-highlighted max-md:text-xs max-md:text-muted">{{ dayText(run.startedAt) }}</span>
                      <span class="num text-muted">{{ clockText(run.startedAt) }}</span>
                    </time>
                    <span
                      v-else
                      class="text-xs text-muted"
                    >Before times were kept</span>
                  </td>
                  <td
                    class="lead wide max-md:order-[-1]"
                    data-label="Module"
                  >
                    <span class="block text-highlighted">{{ run.moduleName }}</span>
                    <span class="block text-xs text-muted">{{ teacherPhaseText(run.phase) }}</span>
                  </td>
                  <td
                    class="lead end max-md:order-[-2]"
                    data-label="Outcome"
                  >
                    <span
                      class="admin-badge"
                      :class="teacherRunFailed(run) ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'"
                    >{{ teacherRunStatusText(run) }}</span>
                  </td>
                  <td
                    class="num md:text-right md:whitespace-nowrap"
                    data-label="Model time"
                  >
                    {{ msText(run.modelMs) }}
                  </td>
                  <td
                    class="num md:text-right md:whitespace-nowrap"
                    data-label="Tokens"
                  >
                    {{ tokensText(run.tokens) }}
                  </td>
                  <td data-label="Turn">
                    <span class="flex items-center gap-1">
                      <span class="num text-muted">{{ run.turnId.slice(0, 8) }}</span>
                      <CopyIdButton
                        :value="run.turnId"
                        label="turn ID"
                      />
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>

      <template v-else-if="agent.id === 'co-learner'">
        <p
          v-if="!data.coLearnerRuns.runs.length"
          class="rounded-xl border border-dashed border-ink-300 px-4 py-12 text-center text-sm text-muted"
        >
          The Co-learner agent has not run yet.
        </p>
        <div
          v-else
          class="overflow-hidden rounded-xl border border-default bg-default shadow-xs"
        >
          <div class="flex flex-col gap-3 border-b border-default p-4">
            <h2 class="text-sm font-semibold text-highlighted">
              Newest 200 runs
            </h2>
            <div class="grid grid-cols-2 gap-3 md:flex md:items-end">
              <label class="admin-filter col-span-2 md:w-64">
                <span>Module</span>
                <select
                  v-model="coLearnerModule"
                  name="coLearnerModule"
                >
                  <option value="">
                    All modules
                  </option>
                  <option
                    v-for="name in coLearnerModules"
                    :key="name"
                    :value="name"
                  >
                    {{ name }}
                  </option>
                </select>
              </label>
              <label class="admin-filter md:w-40">
                <span>Source</span>
                <select
                  v-model="coLearnerSource"
                  name="coLearnerSource"
                >
                  <option value="">
                    All sources
                  </option>
                  <option
                    v-for="source in coLearnerSources"
                    :key="source"
                    :value="source"
                  >
                    {{ runSourceText(source) }}
                  </option>
                </select>
              </label>
              <label class="admin-filter md:w-40">
                <span>Outcome</span>
                <select
                  v-model="coLearnerOutcome"
                  name="coLearnerOutcome"
                >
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
          </div>
          <TablePager
            v-model:page="coLearnerPager.page"
            :page-size="coLearnerPager.pageSize"
            :total="coLearnerPager.total"
            :page-count="coLearnerPager.pageCount"
            label="Co-learner agent runs pages"
            :noun="['run', 'runs']"
            class="border-b border-default px-4 py-2"
          />
          <p
            v-if="!coLearnerRuns.length"
            class="px-4 py-12 text-center text-sm text-muted"
          >
            No Co-learner agent runs match these filters.
          </p>
          <div
            v-else
            class="overflow-x-auto"
          >
            <table class="admin-table stack">
              <caption class="sr-only">
                The newest Co-learner agent runs
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    When
                  </th>
                  <th scope="col">
                    Module
                  </th>
                  <th scope="col">
                    Outcome
                  </th>
                  <th
                    scope="col"
                    class="md:text-right"
                  >
                    Model · check
                  </th>
                  <th
                    scope="col"
                    class="md:text-right"
                  >
                    Tokens
                  </th>
                  <th scope="col">
                    Raw output
                  </th>
                  <th scope="col">
                    Turn
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="run in coLearnerPager.pageRows"
                  :key="run.turnId"
                >
                  <td
                    class="lead whitespace-nowrap max-md:order-[-3] max-md:self-center"
                    data-label="When"
                  >
                    <time
                      v-if="run.startedAt"
                      :datetime="run.startedAt"
                      class="flex gap-2 md:flex-col md:gap-0"
                    >
                      <span class="text-highlighted max-md:text-xs max-md:text-muted">{{ dayText(run.startedAt) }}</span>
                      <span class="num text-muted">{{ clockText(run.startedAt) }}</span>
                    </time>
                    <span
                      v-else
                      class="text-xs text-muted"
                    >Before times were kept</span>
                  </td>
                  <td
                    class="lead wide max-md:order-[-1]"
                    data-label="Module"
                  >
                    <span class="block text-highlighted">{{ run.moduleName }}</span>
                    <span class="block text-xs text-muted">{{ runSourceText(run.source) }}</span>
                  </td>
                  <td
                    class="lead end max-md:order-[-2]"
                    data-label="Outcome"
                  >
                    <span
                      class="admin-badge"
                      :class="runFailed(run) ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'"
                    >{{ runStatusText(run) }}</span>
                  </td>
                  <td
                    class="num md:text-right md:whitespace-nowrap"
                    data-label="Model · check"
                  >
                    {{ msText(run.modelMs) }} · {{ msText(run.verificationMs) }}
                  </td>
                  <td
                    class="num md:text-right md:whitespace-nowrap"
                    data-label="Tokens"
                  >
                    {{ tokensText(run.tokens) }}
                  </td>
                  <td
                    class="wide max-md:order-1 md:min-w-48 md:max-w-md"
                    data-label="Raw output"
                  >
                    <details v-if="run.rawOutput">
                      <summary class="cursor-pointer text-brand-700 underline decoration-brand-200 underline-offset-4 hover:decoration-current">
                        Show
                      </summary>
                      <p class="mt-2 text-xs text-muted">
                        Before the VerifyShield screened it, so it may hold what the check removed.
                      </p>
                      <pre class="mt-1 max-h-64 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words">{{ run.rawOutput }}</pre>
                    </details>
                    <span
                      v-else
                      class="text-muted"
                    >Not kept</span>
                  </td>
                  <td data-label="Turn">
                    <span class="flex items-center gap-1">
                      <span class="num text-muted">{{ run.turnId.slice(0, 8) }}</span>
                      <CopyIdButton
                        :value="run.turnId"
                        label="turn ID"
                      />
                    </span>
                  </td>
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
