<script setup lang="ts">
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminNotice from '~/components/admin/AdminNotice.vue'
import AdminTabs from '~/components/admin/AdminTabs.vue'
import PageLoading from '~/components/PageLoading.vue'
import CaseLog from '~/components/admin/sys-eval/CaseLog.vue'
import EvalRunSummary from '~/components/admin/sys-eval/EvalRunSummary.vue'
import FakeModelNotice from '~/components/admin/sys-eval/FakeModelNotice.vue'
import PastResults from '~/components/admin/sys-eval/PastResults.vue'
import RerunLabel from '~/components/admin/sys-eval/RerunLabel.vue'
import RunControls from '~/components/admin/sys-eval/RunControls.vue'
import { refusedRead } from '~/admin/message'
import { evalLogCase } from '~/sys-eval/case-log'
import { evalTally, tokenText } from '~/sys-eval/past-run'
import { sectionLabels, sectionRules } from '~/sys-eval/sections'
import type { EvalCaseEvent, EvalSectionId, EvalSetView, RunSelection } from '#shared/sys-eval'

// One of the four sections beside Security. The page keys it by section.
const props = defineProps<{ section: EvalSectionId }>()

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
  `sys-eval-set-${props.section}`,
  () => requestFetch<EvalSetView>('/api/admin/sys-eval-set', { query: { section: props.section } }),
  { lazy: true },
)

const { place, go } = useSysEvalRoute()
const { runs, busySection, startRun, cancelRun } = useSysEvalRuns()
const run = computed(() => runs.value[props.section])
const cases = computed(() => run.value.cases as EvalCaseEvent[])
const logCases = computed(() => cases.value.map(evalLogCase))
const tally = computed(() => evalTally(cases.value))

const elapsedMs = computed(() => {
  if (run.value.durationMs !== null) return run.value.durationMs
  return run.value.requestedAt === 0 ? 0 : Math.max(0, run.value.now - run.value.requestedAt)
})

const usual = computed(() => {
  const tokens = data.value?.usualTokens
  return tokens && tokens.input + tokens.output > 0 ? `A whole run usually uses ${tokenText(tokens)}.` : undefined
})

// A saved run can change the usual token use.
watch(() => run.value.recordId, (id) => {
  if (id !== null) void refresh()
})

// A new run is watched from the Run view, unfiltered.
function start(selection?: RunSelection) {
  if (busySection.value) return
  go({ tab: 'run' })
  void startRun(props.section, selection)
}

function rerun(caseIds: string[], from: number | null) {
  start(from === null ? { caseIds } : { caseIds, rerunOf: from })
}

const tabs = [
  { id: 'run', label: 'Run' },
  { id: 'past', label: 'Past results' },
] as const
// Metrics is Security's alone, so the address never says it here.
const tabModel = computed<'run' | 'past'>({
  get: () => place.value.tab === 'past' ? 'past' : 'run',
  set: tab => go({ tab }),
})
</script>

<template>
  <AdminLoadFailed
    v-if="error"
    :refused="refusedRead(error)"
    @retry="refresh()"
  />
  <section
    v-else-if="data"
    class="page-enter flex min-w-0 flex-col gap-6"
  >
    <div class="flex flex-col gap-1">
      <h2 class="text-lg font-semibold tracking-tight text-highlighted max-lg:sr-only">
        {{ sectionLabels[section].label }}
      </h2>
      <p class="max-w-prose text-sm text-muted">
        {{ sectionRules[section] }}
      </p>
    </div>
    <AdminNotice v-if="section === 'research'">
      Standard is the baseline: it hands on whatever the search finds, so its prerequisite-gap and
      insufficient-evidence questions are expected to fail.
    </AdminNotice>

    <AdminTabs
      v-model="tabModel"
      :tabs="tabs"
      :label="`${sectionLabels[section].label} views`"
    />

    <div
      v-show="tabModel === 'run'"
      id="run-panel"
      role="tabpanel"
      aria-labelledby="run-tab"
      class="flex min-w-0 flex-col gap-4 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6"
    >
      <RunControls
        :section="section"
        :run="run"
        :set-size="data.cases.length"
        :busy-section="busySection"
        :note="usual"
        @start="start()"
        @cancel="cancelRun(section)"
      />
      <FakeModelNotice v-if="run.provider === 'fake'" />
      <RerunLabel
        v-if="run.isRerun"
        :section="section"
        :rerun-of="run.rerunOf"
      />
      <template v-if="run.startedAt">
        <EvalRunSummary
          :passed="tally.passed"
          :failed="tally.failed"
          :errored="tally.errored"
          :finished="cases.length"
          :total="run.totalCases"
          :model="run.model"
          :tokens="tally.tokens"
          :started-at="run.startedAt"
          :duration-ms="elapsedMs"
        />
        <CaseLog
          v-if="logCases.length"
          :key="run.requestedAt"
          :cases="logCases"
          :filter="place.filter"
          live
          :busy="busySection !== null"
          @update:filter="go({ filter: $event }, { replace: true })"
          @rerun="rerun($event, run.recordId)"
        />
      </template>
      <p
        v-else
        class="rounded-lg border border-dashed border-ink-300 px-4 py-8 text-center text-sm text-muted"
      >
        Run the set to see each case pass or fail, and why.
      </p>
    </div>

    <div
      v-show="tabModel === 'past'"
      id="past-panel"
      role="tabpanel"
      aria-labelledby="past-tab"
    >
      <PastResults
        :section="section"
        :active="tabModel === 'past'"
        :busy="busySection !== null"
        @rerun="rerun"
      />
    </div>
  </section>
  <PageLoading
    v-else
    :label="`Opening ${sectionLabels[section].label}`"
  />
</template>
