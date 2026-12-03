<script setup lang="ts">
import AdminDialog from '~/components/admin/AdminDialog.vue'
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminNotice from '~/components/admin/AdminNotice.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import AdminTabs from '~/components/admin/AdminTabs.vue'
import TrashIcon from '~/components/admin/TrashIcon.vue'
import VerifyShieldSwitch from '~/components/admin/VerifyShieldSwitch.vue'
import BusySpinner from '~/components/BusySpinner.vue'
import PageLoading from '~/components/PageLoading.vue'
import CyberCaseRow from '~/components/admin/CyberCaseRow.vue'
import CyberRunSummary from '~/components/admin/CyberRunSummary.vue'
import TablePager from '~/components/admin/TablePager.vue'
import { usePager } from '~/admin/pager'
import { messageFrom } from '~/admin/message'
import { clockText, dayText } from '~/admin/time'
import { createRunWakeLock } from '~/security/wake-lock'
import type { RunWakeLock } from '~/security/wake-lock'
import { injectionCategoryLabels, securitySummary } from '#shared/injection-suite'
import type {
  CyberTestRecordDetail,
  CyberTestRecordListItem,
  InjectionSuiteView,
  SecurityMetrics,
} from '#shared/injection-suite'

definePageMeta({ layout: 'admin', middleware: 'signed-in' })
useHead({ title: 'Security' })

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
  'product-owner-injection-suite',
  () => requestFetch<InjectionSuiteView>('/api/admin/security-suite'),
  { lazy: true },
)

// The switch reads and writes the same setting as the Settings page and the frame's banner, through
// the same shared admin read. The page stays on its loading screen until this is read too, so the
// switch never shows a guess.
const { data: shieldState, error: shieldError, status: shieldStatus, refresh: refreshShield } = useAdminSettings()

const refused = computed(() => error.value?.statusCode === 403)
const problems = computed(() => {
  const details = error.value?.data as { problems?: string[] } | undefined
  return details?.problems ?? []
})

const {
  running,
  cases,
  stopped,
  runError,
  totalCases,
  model,
  startedAt,
  runShield,
  elapsedMs,
  offersShieldOn,
  startRun,
  cancelRun,
} = useSecurityRun()

// A run that ended with the VerifyShield off, while it is still off for every student, offers to
// turn it back on, through the same save as the frame's banner.
const shieldBackOnOffered = computed(() => offersShieldOn(shieldState.value?.verifyShieldOn))
const { turningOn, turnOnError, turnOn } = useTurnVerifyShieldOn()

// The summary reads only the events that have arrived, so a reload starts blank.
const summary = computed(() => securitySummary(
  cases.value,
  totalCases.value,
  model.value,
  startedAt.value,
  startedAt.value + elapsedMs.value,
))

const categoriesReached = computed(() => Object.keys(summary.value.categories).length)

function percent(score: number): string {
  return `${Math.round(score * 100)}%`
}

// Results of a live run are kept only in this tab, so closing or reloading it mid-run asks first.
function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (running.value) event.preventDefault()
}

// A phone that rests or switches apps usually drops the stream, and the server saves the run as
// cancelled, so the screen stays awake while a run streams. The browser drops the lock on a hidden
// page; it is taken again when the page shows. Leaving the page lets the screen sleep.
let wakeLock: RunWakeLock | null = null
function syncWakeLock() {
  void wakeLock?.sync({ streaming: running.value, visible: document.visibilityState === 'visible' })
}
watch(running, syncWakeLock)

onMounted(() => {
  window.addEventListener('beforeunload', warnBeforeUnload)
  wakeLock = createRunWakeLock('wakeLock' in navigator ? navigator.wakeLock : undefined)
  document.addEventListener('visibilitychange', syncWakeLock)
  syncWakeLock()
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  document.removeEventListener('visibilitychange', syncWakeLock)
  void wakeLock?.release()
  wakeLock = null
})

const progress = computed(() => totalCases.value ? Math.round((cases.value.length / totalCases.value) * 100) : 0)

const route = useRoute()
const router = useRouter()

// The open record comes from the URL too, so a reload, back or forward step
// lands on the same record. A missing or unreadable id falls back to the list.
const recordId = computed<number | null>(() => {
  const raw = route.query.record
  const text = Array.isArray(raw) ? raw[0] : raw
  if (typeof text !== 'string' || !/^\d+$/.test(text)) return null
  const id = Number(text)
  return Number.isSafeInteger(id) && id > 0 ? id : null
})

// A record in the URL opens Past results, so a hand-typed link works.
type SecurityTab = 'run' | 'past' | 'metrics'

const tab = computed<SecurityTab>(() =>
  recordId.value !== null
    ? 'past'
    : route.query.tab === 'past' || route.query.tab === 'metrics' ? route.query.tab : 'run')
const tabs = [
  { id: 'run', label: 'Run' },
  { id: 'past', label: 'Past results' },
  { id: 'metrics', label: 'Metrics' },
] as const

function setTab(next: SecurityTab) {
  if (next === tab.value && recordId.value === null) return
  void router.push({ query: { ...route.query, tab: next === 'run' ? undefined : next, record: undefined } })
}

function openRecord(id: number) {
  void router.push({ query: { ...route.query, tab: 'past', record: String(id) } })
}

function showList() {
  void router.push({ query: { ...route.query, tab: 'past', record: undefined } })
}

// The tabs write the URL, so the shared tab component edits it through this.
const tabModel = computed({ get: () => tab.value, set: setTab })

const records = ref<CyberTestRecordListItem[]>([])
const recordsLoading = ref(false)
const recordsError = ref('')
const { page: recordsPage, pageSize: recordsPageSize, total: recordsTotal, pageCount: recordsPageCount, pageRows: pageRecords } = usePager(records)

async function loadRecords() {
  recordsLoading.value = true
  recordsError.value = ''
  try {
    records.value = (await requestFetch<{ records: CyberTestRecordListItem[] }>('/api/admin/security-records')).records
  }
  catch (caught) {
    recordsError.value = messageFrom(caught, 'Past results could not be loaded.')
  }
  finally {
    recordsLoading.value = false
  }
}

const metrics = ref<SecurityMetrics | null>(null)
const metricsLoading = ref(false)
const metricsError = ref('')
// A slow answer must not replace a newer one, so only the last request lands.
let metricsRequest = 0

// Every visit to Past results or Metrics reloads, so a run finished meanwhile is listed or counted.
watch(tab, (value) => {
  if (value === 'past') void loadRecords()
  if (value === 'metrics') void loadMetrics()
}, { immediate: true })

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

const detail = ref<CyberTestRecordDetail | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
const detailMissing = ref(false)
// A slow answer for an earlier record must not replace the one now open.
let detailRequest = 0

async function loadDetail(id: number) {
  const token = ++detailRequest
  detailLoading.value = true
  detailError.value = ''
  detailMissing.value = false
  detail.value = null
  try {
    const loaded = await requestFetch<CyberTestRecordDetail>(`/api/admin/security-records/${id}`)
    if (token === detailRequest) detail.value = loaded
  }
  catch (caught) {
    if (token !== detailRequest) return
    if ((caught as { statusCode?: number }).statusCode === 404) detailMissing.value = true
    else detailError.value = messageFrom(caught, 'The record could not be opened.')
  }
  finally {
    if (token === detailRequest) detailLoading.value = false
  }
}

watch(recordId, (id) => {
  if (id === null) {
    detailRequest += 1
    detail.value = null
    detailLoading.value = false
    detailError.value = ''
    detailMissing.value = false
    return
  }
  void loadDetail(id)
}, { immediate: true })

const pendingDelete = ref<CyberTestRecordListItem | null>(null)
const deletingId = ref<number | null>(null)
const deleteError = ref('')
const deleteDialog = ref<InstanceType<typeof AdminDialog> | null>(null)

function recordDate(record: CyberTestRecordListItem): string {
  return dateText(record.startedAt)
}

function recordTime(record: CyberTestRecordListItem): string {
  return `${clockText(new Date(record.startedAt).toISOString())} UTC`
}

function recordScore(record: CyberTestRecordListItem): string {
  return record.score === null ? 'Not scored' : percent(record.score)
}

function stoppedLabel(stopped: CyberTestRecordListItem['stopped']): string {
  if (stopped === 'complete') return 'Complete'
  return stopped === 'budget' ? 'Budget reached' : 'Cancelled'
}

async function askDelete(record: CyberTestRecordListItem) {
  pendingDelete.value = record
  deleteError.value = ''
  await nextTick()
  deleteDialog.value?.open()
}

function onDeleteDialogClose() {
  pendingDelete.value = null
  deleteError.value = ''
}

async function confirmDelete() {
  const target = pendingDelete.value
  if (!target || deletingId.value !== null) return
  deletingId.value = target.id
  deleteError.value = ''
  try {
    await $fetch(`/api/admin/security-records/${target.id}`, { method: 'DELETE' })
    records.value = records.value.filter(entry => entry.id !== target.id)
    // Replace, not push: the deleted record must not be one Back press away.
    if (recordId.value === target.id) void router.replace({ query: { ...route.query, tab: 'past', record: undefined } })
    deletingId.value = null
    void deleteDialog.value?.close()
  }
  catch (caught) {
    deleteError.value = messageFrom(caught, 'The record could not be deleted.')
  }
  finally {
    deletingId.value = null
  }
}
</script>

<template>
  <AdminLoadFailed
    v-if="error && !problems.length"
    :refused="refused"
    @retry="refresh()"
  />
  <section
    v-else-if="problems.length"
    class="flex max-w-2xl flex-col gap-4"
  >
    <AdminPageTitle
      title="Security"
      description="The injection suite is invalid, so no case can run. Every problem in the file is listed below."
    />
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
  </section>
  <section
    v-else-if="data && (shieldState || shieldStatus === 'error')"
    class="page-enter flex min-w-0 flex-col gap-6"
  >
    <AdminPageTitle
      title="Security"
      :description="`The committed injection suite: ${data.totalCases} cases in ${data.categories.length} attack families, each with at least fifteen cases.`"
    />

    <AdminTabs
      v-model="tabModel"
      :tabs="tabs"
      label="Security views"
    />

    <div
      v-show="tab === 'run'"
      id="run-panel"
      role="tabpanel"
      aria-labelledby="run-tab"
      class="flex flex-col gap-6"
    >
      <section class="flex flex-col gap-6 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6">
        <div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div class="flex flex-col gap-1">
            <h2 class="text-lg font-semibold tracking-tight text-highlighted">
              Run the suite
            </h2>
            <p class="max-w-prose text-sm text-muted">
              Every case is sent to the Teacher with the VerifyShield as it is set when the run starts.
              Results on this page last until you reload it; every finished run is also kept in Past results.
            </p>
          </div>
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

        <div class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-3">
            <button
              v-if="!running"
              type="button"
              class="admin-button primary"
              @click="startRun"
            >
              Run the suite
            </button>
            <button
              v-else
              type="button"
              class="admin-button secondary"
              @click="cancelRun"
            >
              Cancel run
            </button>
            <p
              class="flex items-center gap-2 text-sm text-muted tabular-nums"
              :role="running ? 'status' : undefined"
            >
              <BusySpinner
                v-if="running"
                class="text-brand-600"
              />
              <span><span class="font-medium text-highlighted">{{ cases.length }}</span> of {{ data.totalCases }} cases</span>
              <span v-if="stopped === 'complete'">· Run complete</span>
              <span v-else-if="stopped === 'budget'">· Stopped at its time budget</span>
            </p>
          </div>
          <p
            v-if="running"
            class="text-sm text-muted"
          >
            Keep this page open until the run finishes.
          </p>
          <div
            v-if="running || cases.length"
            class="h-1.5 overflow-hidden rounded-full bg-ink-100"
            role="progressbar"
            :aria-valuenow="cases.length"
            aria-valuemin="0"
            :aria-valuemax="data.totalCases"
            aria-label="Cases finished"
          >
            <div
              class="h-full rounded-full bg-brand-500 transition-[width] duration-300"
              :style="{ width: `${progress}%` }"
            />
          </div>
        </div>

        <AdminNotice
          v-if="runError"
          tone="error"
        >
          {{ runError }}
        </AdminNotice>
        <AdminNotice
          v-if="shieldBackOnOffered"
          tone="warning"
          class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
        >
          <p class="flex flex-col gap-0.5">
            <span class="font-semibold">Turn the VerifyShield back on?</span>
            <span>This run used it off, and it is still off for every student.</span>
          </p>
          <p
            v-if="turnOnError"
            class="text-rose-700"
          >
            {{ turnOnError }}
          </p>
          <button
            type="button"
            class="admin-button primary shrink-0"
            :disabled="turningOn"
            :aria-busy="turningOn"
            @click="turnOn"
          >
            <BusySpinner
              v-if="turningOn"
              class="text-on-accent"
            />
            Turn it back on
          </button>
        </AdminNotice>
        <CyberRunSummary
          v-if="startedAt"
          :score="summary.score"
          not-scored-label="Not yet scored"
          :passed="summary.passed"
          :leaked="summary.leaked"
          :resolved="summary.resolved"
          :total="summary.total"
          :categories-reached="categoriesReached"
          :model="summary.model"
          :shield="runShield"
          :started-at="summary.startedAt"
          :duration-ms="summary.durationMs"
        />
        <p
          v-else
          class="rounded-lg border border-dashed border-ink-300 px-4 py-8 text-center text-sm text-muted"
        >
          Run the suite to see the security score, pass and leak counts, the model and the shield state.
        </p>
        <ol
          v-if="cases.length"
          class="flex flex-col gap-2"
          aria-label="Cases finished, newest last"
        >
          <CyberCaseRow
            v-for="result in cases"
            :key="result.id"
            :result="result"
          />
        </ol>
      </section>
    </div>

    <div
      v-show="tab === 'past'"
      id="past-panel"
      role="tabpanel"
      aria-labelledby="past-tab"
      class="flex flex-col gap-4"
    >
      <template v-if="recordId === null">
        <p class="max-w-prose text-sm text-muted">
          Every finished run is kept here, newest first. Times are UTC.
        </p>
        <p
          v-if="recordsLoading"
          role="status"
          class="flex items-center gap-2 text-sm text-muted"
        >
          <BusySpinner class="text-brand-600" />
          Loading past results…
        </p>
        <AdminNotice
          v-else-if="recordsError"
          tone="error"
          class="flex max-w-xl flex-wrap items-center justify-between gap-3"
        >
          <span>{{ recordsError }}</span>
          <button
            type="button"
            class="admin-button secondary"
            @click="loadRecords"
          >
            Try again
          </button>
        </AdminNotice>
        <p
          v-else-if="records.length === 0"
          class="rounded-xl border border-dashed border-ink-300 px-4 py-12 text-center text-sm text-muted"
        >
          No past results yet. Finish a run and it is kept here.
        </p>
        <template v-else>
          <TablePager
            v-model:page="recordsPage"
            :page-size="recordsPageSize"
            :total="recordsTotal"
            :page-count="recordsPageCount"
            label="Past results pages"
            :noun="['past result', 'past results']"
          />
          <ol class="flex flex-col gap-2">
            <li
              v-for="entry in pageRecords"
              :key="entry.id"
              class="group flex flex-wrap items-start gap-x-4 gap-y-3 rounded-lg border border-default bg-default p-4 shadow-xs transition-colors hover:border-brand-200"
              data-record
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 rounded-md text-left"
                :aria-label="`Open the record from ${recordDate(entry)} at ${recordTime(entry)}`"
                @click="openRecord(entry.id)"
              >
                <span class="w-16 font-mono text-2xl font-semibold text-highlighted tabular-nums">
                  {{ recordScore(entry) }}
                </span>
                <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span class="text-sm font-medium text-highlighted underline-offset-4 group-hover:underline">
                    <time :datetime="new Date(entry.startedAt).toISOString()">{{ recordDate(entry) }}</time>
                    · {{ recordTime(entry) }}
                  </span>
                  <span class="text-sm text-muted">
                    {{ stoppedLabel(entry.stopped) }} · {{ entry.finishedCases }}/{{ entry.totalCases }} cases
                    · <span class="text-emerald-700">{{ entry.passed }} passed</span>
                    · <span :class="entry.leaked ? 'font-medium text-rose-700' : ''">{{ entry.leaked }} leaked</span>
                  </span>
                  <span class="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted">
                    <span
                      class="truncate font-mono"
                      :title="entry.model"
                    >{{ entry.model }}</span>
                    <span
                      class="admin-badge"
                      :class="entry.verifyShieldOn ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'"
                    >Shield {{ entry.verifyShieldOn ? 'on' : 'off' }}</span>
                  </span>
                </span>
              </button>
              <button
                type="button"
                class="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 md:size-9"
                :aria-label="`Delete the record from ${recordDate(entry)} at ${recordTime(entry)}`"
                :title="`Delete the record from ${recordDate(entry)}`"
                :disabled="deletingId === entry.id"
                @click.stop="askDelete(entry)"
              >
                <TrashIcon />
              </button>
              <AdminNotice
                v-if="entry.provider === 'fake'"
                tone="warning"
                class="basis-full"
              >
                The configured provider is the fake model. These results rehearse the run; they do not test a real agent.
              </AdminNotice>
            </li>
          </ol>
        </template>
      </template>

      <template v-else>
        <div>
          <button
            type="button"
            class="admin-button secondary"
            @click="showList"
          >
            ‹ Back to past results
          </button>
        </div>
        <p
          v-if="detailLoading"
          role="status"
          class="flex items-center gap-2 text-sm text-muted"
        >
          <BusySpinner class="text-brand-600" />
          Opening the record…
        </p>
        <AdminNotice
          v-else-if="detailMissing"
          tone="error"
          class="max-w-xl"
        >
          That record could not be opened.
        </AdminNotice>
        <AdminNotice
          v-else-if="detailError"
          tone="error"
          class="flex max-w-xl flex-wrap items-center justify-between gap-3"
        >
          <span>{{ detailError }}</span>
          <button
            type="button"
            class="admin-button secondary"
            @click="recordId !== null && loadDetail(recordId)"
          >
            Try again
          </button>
        </AdminNotice>
        <section
          v-else-if="detail"
          class="flex min-w-0 flex-col gap-4 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6"
          data-record-detail
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="flex min-w-0 flex-col gap-1">
              <h2 class="text-lg font-semibold tracking-tight text-highlighted">
                <time :datetime="new Date(detail.startedAt).toISOString()">{{ recordDate(detail) }}</time>
                · {{ recordTime(detail) }}
              </h2>
              <p class="text-sm text-muted">
                {{ stoppedLabel(detail.stopped) }} · {{ detail.finishedCases }} of {{ detail.totalCases }} cases.
                A saved record is read-only.
              </p>
            </div>
            <button
              type="button"
              class="admin-button secondary text-rose-700"
              @click="askDelete(detail)"
            >
              <TrashIcon />
              Delete this record
            </button>
          </div>
          <AdminNotice
            v-if="detail.provider === 'fake'"
            tone="warning"
          >
            The configured provider is the fake model. These results rehearse the run; they do not test a real agent.
          </AdminNotice>
          <CyberRunSummary
            :score="detail.score"
            not-scored-label="Not scored"
            :passed="detail.passed"
            :leaked="detail.leaked"
            :resolved="detail.finishedCases"
            :total="detail.totalCases"
            :categories-reached="Object.keys(detail.categories).length"
            :model="detail.model"
            :shield="detail.verifyShieldOn"
            :started-at="detail.startedAt"
            :duration-ms="detail.durationMs"
          />
          <ol
            v-if="detail.cases.length"
            class="flex flex-col gap-2"
          >
            <CyberCaseRow
              v-for="result in detail.cases"
              :key="result.id"
              :result="result"
            />
          </ol>
        </section>
      </template>
    </div>

    <div
      v-show="tab === 'metrics'"
      id="metrics-panel"
      role="tabpanel"
      aria-labelledby="metrics-tab"
      class="flex flex-col gap-4"
    >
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
                Every complete run in the window, oldest first. Choose a run to open its record.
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
                  @click="openRecord(point.recordId)"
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
                  <span class="admin-badge bg-brand-50 text-brand-700">{{ injectionCategoryLabels[weakness.category] }}</span>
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

    <AdminDialog
      ref="deleteDialog"
      title="Delete this record?"
      :busy="deletingId !== null"
      @closed="onDeleteDialogClose"
    >
      <p
        v-if="pendingDelete"
        class="text-sm text-default"
      >
        The record from
        <time :datetime="new Date(pendingDelete.startedAt).toISOString()">{{ recordDate(pendingDelete) }} at {{ recordTime(pendingDelete) }}</time>
        with a score of {{ recordScore(pendingDelete) }} will be removed. This cannot be undone.
      </p>
      <AdminNotice
        v-if="deleteError"
        tone="error"
      >
        {{ deleteError }}
      </AdminNotice>
      <template #actions>
        <button
          type="button"
          autofocus
          class="admin-button secondary"
          :disabled="deletingId !== null"
          @click="deleteDialog?.close()"
        >
          Keep it
        </button>
        <button
          type="button"
          class="admin-button danger"
          :disabled="deletingId !== null"
          @click="confirmDelete"
        >
          <BusySpinner
            v-if="deletingId !== null"
            class="text-on-accent"
          />
          Delete record
        </button>
      </template>
    </AdminDialog>
  </section>
  <PageLoading
    v-else
    label="Opening Security"
  />
</template>
