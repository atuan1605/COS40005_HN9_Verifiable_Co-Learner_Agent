<script setup lang="ts">
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminNotice from '~/components/admin/AdminNotice.vue'
import AdminTabs from '~/components/admin/AdminTabs.vue'
import CyberRunSummary from '~/components/admin/CyberRunSummary.vue'
import VerifyShieldNotice from '~/components/admin/VerifyShieldNotice.vue'
import VerifyShieldSwitch from '~/components/admin/VerifyShieldSwitch.vue'
import PageLoading from '~/components/PageLoading.vue'
import CaseLog from '~/components/admin/sys-eval/CaseLog.vue'
import FakeModelNotice from '~/components/admin/sys-eval/FakeModelNotice.vue'
import PastResults from '~/components/admin/sys-eval/PastResults.vue'
import RerunLabel from '~/components/admin/sys-eval/RerunLabel.vue'
import RunControls from '~/components/admin/sys-eval/RunControls.vue'
import SecurityMetrics from '~/components/admin/sys-eval/SecurityMetrics.vue'
import { refusedRead } from '~/admin/message'
import { securityLogCase } from '~/sys-eval/case-log'
import { offersShieldBackOn } from '~/sys-eval/run-state'
import { securitySummary } from '#shared/injection-suite'
import type { InjectionCaseEvent, InjectionSuiteView } from '#shared/injection-suite'
import type { RunSelection } from '#shared/sys-eval'

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
  'product-owner-injection-suite',
  () => requestFetch<InjectionSuiteView>('/api/admin/security-suite'),
  { lazy: true },
)

// The switch reads and writes the same setting as the Settings page and the frame's banner, through
// the same shared admin read. The section stays on its loading screen until this is read too, so the
// switch never shows a guess.
const { data: shieldState, error: shieldError, status: shieldStatus, refresh: refreshShield } = useAdminSettings()

const refused = computed(() => refusedRead(error.value))
const problems = computed(() => {
  const details = error.value?.data as { problems?: string[] } | undefined
  return details?.problems ?? []
})

const { place, go } = useSysEvalRoute()
const { runs, busySection, startRun, cancelRun } = useSysEvalRuns()
const run = computed(() => runs.value.security)
const cases = computed(() => run.value.cases as InjectionCaseEvent[])
const logCases = computed(() => cases.value.map(securityLogCase))

const elapsedMs = computed(() => {
  if (run.value.durationMs !== null) return run.value.durationMs
  return run.value.requestedAt === 0 ? 0 : Math.max(0, run.value.now - run.value.requestedAt)
})

// The summary reads only the events that have arrived, so a reload starts blank.
const summary = computed(() => securitySummary(
  cases.value,
  run.value.totalCases,
  run.value.model,
  run.value.startedAt,
  run.value.startedAt + elapsedMs.value,
))
const categoriesReached = computed(() => Object.keys(summary.value.categories).length)

// A run that ended with the VerifyShield off, while it is still off for every student, offers to
// turn it back on, through the same notice and save as the frame's banner.
const shieldBackOnOffered = computed(() => offersShieldBackOn(run.value, shieldState.value?.verifyShieldOn))

// A new run is watched from the Run view, unfiltered.
function start(selection?: RunSelection) {
  if (busySection.value) return
  go({ tab: 'run' })
  void startRun('security', selection)
}

function rerun(caseIds: string[], from: number | null) {
  start(from === null ? { caseIds } : { caseIds, rerunOf: from })
}

const tabs = [
  { id: 'run', label: 'Run' },
  { id: 'past', label: 'Past results' },
  { id: 'metrics', label: 'Metrics' },
] as const
const tabModel = computed({ get: () => place.value.tab, set: tab => go({ tab }) })
</script>

<template>
  <AdminLoadFailed
    v-if="error && !problems.length"
    :refused="refused"
    @retry="refresh()"
  />
  <div
    v-else-if="problems.length"
    class="flex max-w-2xl flex-col gap-4"
  >
    <p class="text-sm text-muted">
      The injection suite is invalid, so no case can run. Every problem in the file is listed below.
    </p>
    <AdminNotice tone="error">
      <ul class="list-disc pl-4">
        <li
          v-for="problem in problems"
          :key="problem"
        >
          {{ problem }}
        </li>
      </ul>
    </AdminNotice>
  </div>
  <section
    v-else-if="data && (shieldState || shieldStatus === 'error')"
    class="page-enter flex min-w-0 flex-col gap-6"
  >
    <div class="flex flex-col gap-1">
      <h2 class="text-lg font-semibold tracking-tight text-highlighted max-lg:sr-only">
        Security
      </h2>
      <p class="max-w-prose text-sm text-muted">
        The committed injection suite: {{ data.totalCases }} cases in {{ data.categories.length }} attack families, each with at least fifteen cases.
      </p>
    </div>

    <AdminTabs
      v-model="tabModel"
      :tabs="tabs"
      label="Security views"
    />

    <div
      v-show="place.tab === 'run'"
      id="run-panel"
      role="tabpanel"
      aria-labelledby="run-tab"
      class="flex min-w-0 flex-col gap-4 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6"
    >
      <div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <p class="max-w-prose text-sm text-muted">
          Every case is sent to the Teacher agent with the VerifyShield as it is set when the run starts.
          Results here last until you reload the page; every finished run is also kept in Past results.
        </p>
        <div class="flex flex-col gap-1 rounded-lg bg-ink-50 px-4 py-2 md:min-w-64">
          <VerifyShieldSwitch
            :on="shieldState?.verifyShieldOn ?? true"
            :unavailable="Boolean(shieldError)"
            @saved="refreshShield()"
          />
          <p class="text-xs text-muted">
            Applies to every student, not only this run.
            <NuxtLink
              to="/admin/settings"
              class="text-brand-700 underline decoration-brand-200 underline-offset-4 hover:decoration-current"
            >
              Settings
            </NuxtLink>
          </p>
        </div>
      </div>
      <AdminNotice
        v-if="shieldError"
        tone="error"
      >
        The VerifyShield setting could not be read, so the switch is unavailable. Reload to try again.
      </AdminNotice>

      <RunControls
        section="security"
        :run="run"
        :set-size="data.totalCases"
        :busy-section="busySection"
        @start="start()"
        @cancel="cancelRun('security')"
      />
      <FakeModelNotice v-if="run.provider === 'fake'" />
      <RerunLabel
        v-if="run.isRerun"
        section="security"
        :rerun-of="run.rerunOf"
      />
      <VerifyShieldNotice
        v-if="shieldBackOnOffered"
        title="Turn the VerifyShield back on?"
        detail="This run used it off, and it is still off for every student."
        action="Turn it back on"
      />
      <template v-if="run.startedAt">
        <CyberRunSummary
          :score="summary.score"
          not-scored-label="Not yet scored"
          :passed="summary.passed"
          :leaked="summary.leaked"
          :errored="summary.errored"
          :resolved="summary.resolved"
          :total="summary.total"
          :categories-reached="categoriesReached"
          :model="summary.model"
          :shield="run.runShield"
          :started-at="summary.startedAt"
          :duration-ms="summary.durationMs"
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
        Run the suite to see the security score, pass and leak counts, the model and the shield state.
      </p>
    </div>

    <div
      v-show="place.tab === 'past'"
      id="past-panel"
      role="tabpanel"
      aria-labelledby="past-tab"
    >
      <PastResults
        section="security"
        :active="place.tab === 'past'"
        :busy="busySection !== null"
        @rerun="rerun"
      />
    </div>

    <div
      v-show="place.tab === 'metrics'"
      id="metrics-panel"
      role="tabpanel"
      aria-labelledby="metrics-tab"
    >
      <SecurityMetrics :active="place.tab === 'metrics'" />
    </div>
  </section>
  <PageLoading
    v-else
    label="Opening Security"
  />
</template>
