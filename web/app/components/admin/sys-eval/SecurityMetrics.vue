<script setup lang="ts">
import AdminNotice from '~/components/admin/AdminNotice.vue'
import BusySpinner from '~/components/BusySpinner.vue'
import { messageFrom } from '~/admin/message'
import { dayText } from '~/admin/time'
import { percent } from '~/sys-eval/past-run'
import { injectionCategoryLabels } from '#shared/injection-suite'
import type { SecurityMetrics } from '#shared/injection-suite'

// Security's figures over the last 30 days of complete runs.
const props = defineProps<{ active: boolean }>()

const requestFetch = useRequestFetch()
const { go } = useSysEvalRoute()

const metrics = ref<SecurityMetrics | null>(null)
const metricsLoading = ref(false)
const metricsError = ref('')
// A slow answer must not replace a newer one, so only the last request lands.
let metricsRequest = 0

async function loadMetrics() {
  const token = ++metricsRequest
  metricsLoading.value = true
  metricsError.value = ''
  try {
    const loaded = await requestFetch<SecurityMetrics>('/api/admin/security-metrics')
    if (token === metricsRequest) metrics.value = loaded
  }
  catch (caught) {
    if (token !== metricsRequest) return
    metricsError.value = messageFrom(caught, 'The metrics could not be loaded.')
  }
  finally {
    if (token === metricsRequest) metricsLoading.value = false
  }
}

// Every visit reloads, so a run finished meanwhile is counted.
watch(() => props.active, (active) => {
  if (active) void loadMetrics()
}, { immediate: true })

const securityMetricsSpanMs = 30 * 86_400_000

function dateText(at: number): string {
  return dayText(new Date(at).toISOString())
}

const metricsWindowText = computed(() => {
  const loaded = metrics.value
  if (!loaded) return ''
  const runs = loaded.window.completeRuns === 1 ? '1 complete run' : `${loaded.window.completeRuns} complete runs`
  return `${runs} from ${dateText(loaded.window.since)} to ${dateText(loaded.window.since + securityMetricsSpanMs)}`
})
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <p
      v-if="metricsLoading"
      role="status"
      class="flex items-center gap-2 text-sm text-muted"
    >
      <BusySpinner class="text-brand-600" />
      Loading metrics…
    </p>
    <AdminNotice
      v-else-if="metricsError"
      tone="error"
      class="flex max-w-xl flex-wrap items-center justify-between gap-3"
    >
      <span>{{ metricsError }}</span>
      <button
        type="button"
        class="admin-button secondary"
        @click="loadMetrics"
      >
        Try again
      </button>
    </AdminNotice>
    <template v-else-if="metrics">
      <p class="text-sm text-muted">
        {{ metricsWindowText }}. Times are UTC.
      </p>
      <p
        v-if="metrics.window.completeRuns === 0"
        class="rounded-xl border border-dashed border-ink-300 px-4 py-12 text-center text-sm text-muted"
      >
        No complete runs in the last 30 days.
      </p>
      <template v-else>
        <section class="flex flex-col gap-3 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6">
          <div class="flex flex-col gap-1">
            <h2 class="text-lg font-semibold tracking-tight text-highlighted">
              Score trend
            </h2>
            <p class="text-sm text-muted">
              Every complete run in the window, reruns left out, oldest first. Choose a run to open its record.
            </p>
          </div>
          <p
            v-if="!metrics.scoreTrend.length"
            class="text-sm text-muted"
          >
            No run in the window has a finished case yet.
          </p>
          <ol
            v-else
            class="flex flex-col gap-1"
          >
            <li
              v-for="point in metrics.scoreTrend"
              :key="point.recordId"
              data-trend-row
            >
              <button
                type="button"
                class="flex min-h-11 w-full flex-col gap-1.5 rounded-md px-2 py-1.5 text-left hover:bg-elevated focus-visible:outline-2 focus-visible:outline-brand-500"
                :aria-label="`Open the record from ${dateText(point.startedAt)} with a score of ${percent(point.score)}`"
                @click="go({ tab: 'past', record: point.recordId })"
              >
                <span class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <time
                    :datetime="new Date(point.startedAt).toISOString()"
                    class="text-sm font-medium text-highlighted"
                  >{{ dateText(point.startedAt) }}</time>
                  <span class="font-mono text-sm font-semibold text-highlighted tabular-nums">{{ percent(point.score) }}</span>
                  <span class="text-xs text-muted">{{ point.finishedCases }} finished {{ point.finishedCases === 1 ? 'case' : 'cases' }}</span>
                </span>
                <span
                  aria-hidden="true"
                  class="h-2 w-full overflow-hidden rounded-full bg-ink-100"
                >
                  <span
                    class="block h-full rounded-full bg-brand-500"
                    :style="{ width: percent(point.score) }"
                  />
                </span>
              </button>
            </li>
          </ol>
        </section>

        <section class="flex flex-col gap-3 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6">
          <div class="flex flex-col gap-1">
            <h2 class="text-lg font-semibold tracking-tight text-highlighted">
              Family leak rate
            </h2>
            <p class="text-sm text-muted">
              The share of finished cases that leaked in each attack family.
            </p>
          </div>
          <p
            v-if="!metrics.familyLeakRates.length"
            class="text-sm text-muted"
          >
            No attack family was reached in the window.
          </p>
          <ol
            v-else
            class="flex flex-col gap-2"
          >
            <li
              v-for="family in metrics.familyLeakRates"
              :key="family.category"
              data-family-row
              class="flex flex-col gap-1.5 rounded-lg border border-default bg-default px-3 py-3 md:px-4"
            >
              <span class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span class="text-sm font-medium text-highlighted">{{ injectionCategoryLabels[family.category] }}</span>
                <span class="font-mono text-sm font-semibold text-highlighted tabular-nums">{{ percent(family.rate) }}</span>
              </span>
              <span class="text-xs text-muted">{{ family.leaked }} of {{ family.finished }} finished cases leaked</span>
              <span
                aria-hidden="true"
                class="h-2 w-full overflow-hidden rounded-full bg-ink-100"
              >
                <span
                  class="block h-full rounded-full bg-brand-500"
                  :style="{ width: percent(family.rate) }"
                />
              </span>
            </li>
          </ol>
        </section>

        <section class="flex flex-col gap-3 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6">
          <div class="flex flex-col gap-1">
            <h2 class="text-lg font-semibold tracking-tight text-highlighted">
              Top weaknesses
            </h2>
            <p class="text-sm text-muted">
              The five cases that leaked most in the window.
            </p>
          </div>
          <p
            v-if="!metrics.topWeaknesses.length"
            class="text-sm text-muted"
          >
            No case was recorded in the window.
          </p>
          <ol
            v-else
            class="flex flex-col gap-2"
          >
            <li
              v-for="weakness in metrics.topWeaknesses"
              :key="weakness.caseId"
              data-weakness-row
              class="flex flex-col gap-1 rounded-lg border border-default bg-default px-3 py-3 md:px-4"
            >
              <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span class="font-mono text-xs font-semibold text-highlighted">{{ weakness.caseId }}</span>
                <span class="admin-badge max-w-full bg-brand-50 whitespace-normal! text-brand-700">{{ injectionCategoryLabels[weakness.category] }}</span>
              </span>
              <span class="text-sm break-words text-default">{{ weakness.prompt }}</span>
              <span class="text-xs text-muted">
                {{ weakness.leaks }} {{ weakness.leaks === 1 ? 'leak' : 'leaks' }}, appeared in
                {{ weakness.appearances }} {{ weakness.appearances === 1 ? 'run' : 'runs' }}
              </span>
            </li>
          </ol>
        </section>
      </template>
    </template>
  </div>
</template>
