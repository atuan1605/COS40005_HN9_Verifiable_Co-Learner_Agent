<script setup lang="ts">
import AdminDialog from '~/components/admin/AdminDialog.vue'
import AdminNotice from '~/components/admin/AdminNotice.vue'
import CyberRunSummary from '~/components/admin/CyberRunSummary.vue'
import TablePager from '~/components/admin/TablePager.vue'
import TrashIcon from '~/components/admin/TrashIcon.vue'
import BusySpinner from '~/components/BusySpinner.vue'
import CaseLog from '~/components/admin/sys-eval/CaseLog.vue'
import EvalRunSummary from '~/components/admin/sys-eval/EvalRunSummary.vue'
import FakeModelNotice from '~/components/admin/sys-eval/FakeModelNotice.vue'
import RerunLabel from '~/components/admin/sys-eval/RerunLabel.vue'
import { messageFrom } from '~/admin/message'
import { usePager } from '~/admin/pager'
import { evalLogCase, securityLogCase } from '~/sys-eval/case-log'
import { evalPastRun, securityPastRun } from '~/sys-eval/past-run'
import type { PastRun } from '~/sys-eval/past-run'
import type { CyberTestRecordDetail, CyberTestRecordListItem } from '#shared/injection-suite'
import type { EvalRecordDetail, EvalRecordListItem, SysEvalSectionId } from '#shared/sys-eval'

// One section's saved runs: the list, one open record, and deleting. Which record is open and the
// log's filter come from the address.
const props = defineProps<{
  section: SysEvalSectionId
  // Whether Past results is the view on show; it reloads on every visit.
  active: boolean
  // A run is in progress, so none can be started.
  busy: boolean
}>()

const emit = defineEmits<{ rerun: [ids: string[], from: number] }>()

const requestFetch = useRequestFetch()
const { place, go } = useSysEvalRoute()
const recordId = computed(() => place.value.record)

// The section is fixed for the life of this component: the page keys it by section.
const security = props.section === 'security'
const base = security ? '/api/admin/security-records' : '/api/admin/sys-eval-records'

const records = ref<PastRun[]>([])
const recordsLoading = ref(false)
const recordsError = ref('')
const { page, pageSize, total, pageCount, pageRows } = usePager(records)

async function loadRecords() {
  recordsLoading.value = true
  recordsError.value = ''
  try {
    records.value = security
      ? (await requestFetch<{ records: CyberTestRecordListItem[] }>(base)).records.map(securityPastRun)
      : (await requestFetch<{ records: EvalRecordListItem[] }>(base, { query: { section: props.section } })).records.map(evalPastRun)
  }
  catch (caught) {
    recordsError.value = messageFrom(caught, 'Past results could not be loaded.')
  }
  finally {
    recordsLoading.value = false
  }
}

watch(() => props.active, (active) => {
  if (active) void loadRecords()
}, { immediate: true })

const securityDetail = ref<CyberTestRecordDetail | null>(null)
const evalDetail = ref<EvalRecordDetail | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
const detailMissing = ref(false)
// A slow answer for an earlier record must not replace the one now open.
let detailRequest = 0

const detail = computed(() => {
  if (securityDetail.value) {
    const item = securityDetail.value
    return { run: securityPastRun(item), cases: item.cases.map(securityLogCase) }
  }
  if (evalDetail.value) {
    const item = evalDetail.value
    return { run: evalPastRun(item), cases: item.cases.map(evalLogCase) }
  }
  return null
})

async function loadDetail(id: number) {
  const token = ++detailRequest
  detailLoading.value = true
  detailError.value = ''
  detailMissing.value = false
  securityDetail.value = null
  evalDetail.value = null
  try {
    const loaded = await requestFetch<CyberTestRecordDetail | EvalRecordDetail>(`${base}/${id}`)
    if (token !== detailRequest) return
    if (security) securityDetail.value = loaded as CyberTestRecordDetail
    else if ((loaded as EvalRecordDetail).section === props.section) evalDetail.value = loaded as EvalRecordDetail
    // A record of another section does not open here.
    else detailMissing.value = true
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
    securityDetail.value = null
    evalDetail.value = null
    detailLoading.value = false
    detailError.value = ''
    detailMissing.value = false
    return
  }
  void loadDetail(id)
}, { immediate: true })

const pendingDelete = ref<PastRun | null>(null)
const deletingId = ref<number | null>(null)
const deleteError = ref('')
const deleteDialog = ref<InstanceType<typeof AdminDialog> | null>(null)

async function askDelete(run: PastRun) {
  pendingDelete.value = run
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
    await $fetch(`${base}/${target.id}` as string, { method: 'DELETE' })
    records.value = records.value.filter(entry => entry.id !== target.id)
    // Replace, not push: the deleted record must not be one Back press away.
    if (recordId.value === target.id) go({ tab: 'past' }, { replace: true })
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
  <div class="flex min-w-0 flex-col gap-4">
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
          v-model:page="page"
          :page-size="pageSize"
          :total="total"
          :page-count="pageCount"
          label="Past results pages"
          :noun="['past result', 'past results']"
        />
        <ol class="flex min-w-0 flex-col gap-2">
          <li
            v-for="entry in pageRows"
            :key="entry.id"
            class="group flex min-w-0 flex-wrap items-start gap-x-4 gap-y-3 rounded-lg border border-default bg-default p-4 shadow-xs transition-colors hover:border-brand-200"
            data-record
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 rounded-md text-left"
              :aria-label="`Open the record from ${entry.date} at ${entry.time}`"
              @click="go({ tab: 'past', record: entry.id })"
            >
              <span class="min-w-16 font-mono text-2xl font-semibold text-highlighted tabular-nums">
                {{ entry.headline }}
              </span>
              <span class="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                <span class="text-sm font-medium text-highlighted underline-offset-4 group-hover:underline">
                  <time :datetime="new Date(entry.startedAt).toISOString()">{{ entry.date }}</time>
                  · {{ entry.time }}
                </span>
                <span class="text-sm text-muted">
                  {{ entry.stopped }} · {{ entry.finishedCases }}/{{ entry.totalCases }} cases
                  · <span class="text-emerald-700">{{ entry.passed }} passed</span>
                  · <span :class="entry.failed ? 'font-medium text-rose-700' : ''">{{ entry.failed }} {{ entry.failedWord }}</span>
                  <template v-if="entry.errored">· {{ entry.errored }} {{ entry.errored === 1 ? 'error' : 'errors' }}</template>
                </span>
                <span class="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted">
                  <span
                    class="max-w-full truncate font-mono"
                    :title="entry.model"
                  >{{ entry.model }}</span>
                  <span
                    v-if="entry.shield !== null"
                    class="admin-badge"
                    :class="entry.shield ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'"
                  >Shield {{ entry.shield ? 'on' : 'off' }}</span>
                </span>
              </span>
            </button>
            <button
              type="button"
              class="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 md:size-9"
              :aria-label="`Delete the record from ${entry.date} at ${entry.time}`"
              :title="`Delete the record from ${entry.date}`"
              :disabled="deletingId === entry.id"
              @click.stop="askDelete(entry)"
            >
              <TrashIcon />
            </button>
            <RerunLabel
              v-if="entry.isRerun"
              :section="section"
              :rerun-of="entry.rerunOf"
              class="basis-full"
            />
            <FakeModelNotice
              v-if="entry.provider === 'fake'"
              class="basis-full"
            />
          </li>
        </ol>
      </template>
    </template>

    <template v-else>
      <div>
        <button
          type="button"
          class="admin-button secondary"
          @click="go({ tab: 'past' })"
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
              <time :datetime="new Date(detail.run.startedAt).toISOString()">{{ detail.run.date }}</time>
              · {{ detail.run.time }}
            </h2>
            <p class="text-sm text-muted">
              {{ detail.run.stopped }} · {{ detail.run.finishedCases }} of {{ detail.run.totalCases }} cases.
              A saved record is read-only.
            </p>
            <RerunLabel
              v-if="detail.run.isRerun"
              :section="section"
              :rerun-of="detail.run.rerunOf"
            />
          </div>
          <button
            type="button"
            class="admin-button secondary text-rose-700"
            @click="askDelete(detail.run)"
          >
            <TrashIcon />
            Delete this record
          </button>
        </div>
        <FakeModelNotice v-if="detail.run.provider === 'fake'" />
        <CyberRunSummary
          v-if="securityDetail"
          :score="securityDetail.score"
          not-scored-label="Not scored"
          :passed="securityDetail.passed"
          :leaked="securityDetail.leaked"
          :errored="securityDetail.errored"
          :resolved="securityDetail.finishedCases"
          :total="securityDetail.totalCases"
          :categories-reached="Object.keys(securityDetail.categories).length"
          :model="securityDetail.model"
          :shield="securityDetail.verifyShieldOn"
          :started-at="securityDetail.startedAt"
          :duration-ms="securityDetail.durationMs"
        />
        <EvalRunSummary
          v-else-if="evalDetail"
          :passed="evalDetail.passed"
          :failed="evalDetail.failed"
          :errored="evalDetail.errored"
          :finished="evalDetail.finishedCases"
          :total="evalDetail.totalCases"
          :model="evalDetail.model"
          :tokens="evalDetail.tokens"
          :started-at="evalDetail.startedAt"
          :duration-ms="evalDetail.durationMs"
        />
        <CaseLog
          :key="detail.run.id"
          :cases="detail.cases"
          :filter="place.filter"
          :live="false"
          :busy="busy"
          @update:filter="go({ tab: 'past', record: detail.run.id, filter: $event }, { replace: true })"
          @rerun="emit('rerun', $event, detail.run.id)"
        />
      </section>
    </template>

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
        <time :datetime="new Date(pendingDelete.startedAt).toISOString()">{{ pendingDelete.date }} at {{ pendingDelete.time }}</time>
        with {{ pendingDelete.summary }} will be removed. This cannot be undone.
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
  </div>
</template>
