<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import BusySpinner from '~/components/BusySpinner.vue'
import CopyIdButton from '~/components/admin/CopyIdButton.vue'
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import TablePager from '~/components/admin/TablePager.vue'
import VerdictDrawer from '~/components/admin/VerdictDrawer.vue'
import { agentText, averageMasteryText, copyIdLabel, masterySentence, searchFailedText, chainBreakDetail, chainBreakTitle, filterDecisions, studentNumberText, type DecisionFilters } from '~/admin/decisions'
import type { AdminDecision, AdminDecisions, AdminDecisionsRequest } from '#shared/admin'
import { clockText, dayText } from '~/admin/time'
import { usePager } from '~/admin/pager'
import type { DecisionAgent } from '#shared/turn'
import { refusedRead } from '~/admin/message'

definePageMeta({
  layout: 'admin',
  middleware: 'signed-in',
})

// Verdict and student ask the server again; agent, move and VerifyShield narrow the
// decisions already read. Every filter but the student applies as it changes, and the
// student applies on Find, since a half-typed number or ID matches nothing. The student
// is a Student number or an account ID; the server turns a number into its ID.
const verdict = ref<'' | 'allow' | 'block' | 'downgrade' | 'trim'>('')
const studentId = ref('')
const appliedStudentId = ref('')
const filters = reactive<DecisionFilters>({ agent: '', move: '', shield: '' })
const openDecision = ref<AdminDecision | null>(null)
let opener: HTMLElement | null = null

function decisionRequest(): AdminDecisionsRequest {
  return {
    ...(verdict.value ? { verdict: verdict.value } : {}),
    ...(appliedStudentId.value ? { studentId: appliedStudentId.value } : {}),
  }
}

const requestFetch = useRequestFetch()
const { data, error, status, refresh } = useAsyncData(
  'product-owner',
  () => requestFetch<AdminDecisions>('/api/admin/decisions', { method: 'POST', body: decisionRequest() }),
  { lazy: true, watch: [verdict, appliedStudentId] },
)
const loading = computed(() => status.value === 'pending')

const decisions = computed(() => filterDecisions(data.value?.decisions ?? [], filters))
const { page, pageSize, total, pageCount, pageRows: pageDecisions } = usePager(decisions, {
  resetOn: [verdict, appliedStudentId, () => filters.agent, () => filters.move, () => filters.shield],
})

// Every move in the decisions read, plus the one being filtered on, so the choice never vanishes.
const moves = computed(() => {
  const seen = new Set((data.value?.decisions ?? []).map(decision => decision.proposedMove))
  if (filters.move) seen.add(filters.move)
  return [...seen].sort()
})
const agents: readonly DecisionAgent[] = ['teacher', 'co_learner', 'deskmate']
const filtersOn = computed(() => Boolean(verdict.value || appliedStudentId.value || filters.agent || filters.move || filters.shield))

const refused = computed(() => refusedRead(error.value))

useHead({ title: 'Decisions' })

// Find always reads again, even for the same ID, so pressing it is never silent.
function findStudent() {
  const next = studentId.value.trim()
  studentId.value = next
  if (next === appliedStudentId.value) void refresh()
  else appliedStudentId.value = next
}

function onlyStudent(id: string) {
  studentId.value = id
  findStudent()
}

function clearFilters() {
  verdict.value = ''
  studentId.value = ''
  appliedStudentId.value = ''
  filters.agent = ''
  filters.move = ''
  filters.shield = ''
}

// A click anywhere on a desktop row opens its verdict, unless it landed on a control of its own.
function onRowClick(decision: AdminDecision, event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('button, a')) return
  const row = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  opener = row?.querySelector<HTMLElement>('[data-verdict-button]') ?? null
  openDecision.value = decision
}

function openVerdict(decision: AdminDecision, event: MouseEvent) {
  opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  openDecision.value = decision
}

function closeVerdict() {
  if (!openDecision.value) return
  openDecision.value = null
  // Focus goes back to the verdict the drawer was opened from.
  nextTick(() => opener?.focus())
}



const verdictTones = {
  allow: 'bg-emerald-50 text-emerald-700',
  block: 'bg-rose-50 text-rose-700',
  downgrade: 'bg-amber-50 text-amber-800',
  trim: 'bg-sky-50 text-sky-700',
  stepCap: 'bg-ink-100 text-ink-600',
  searchFailed: 'bg-ink-100 text-ink-600',
} as const

function verdictKey(decision: AdminDecision): keyof typeof verdictTones {
  if (decision.outcome === 'search_failed') return 'searchFailed'
  return decision.outcome === 'step_cap' || !decision.verdict ? 'stepCap' : decision.verdict
}

const searchFailedLabel = searchFailedText.charAt(0).toUpperCase() + searchFailedText.slice(1)
const verdictLabels = { allow: 'Allow', block: 'Block', downgrade: 'Downgrade', trim: 'Trim', stepCap: 'Step cap', searchFailed: searchFailedLabel } as const

// Where a downgrade sent the move: "→ redirect_to_module · out_of_course".
function downgradeText(decision: AdminDecision): string | null {
  if (decision.verdict !== 'downgrade' || !decision.ruledMove) return null
  return `→ ${decision.ruledMove}${decision.ruledScope ? ` · ${decision.ruledScope}` : ''}`
}

function agentTone(decision: AdminDecision): string {
  if (decision.agent === 'teacher') return 'bg-brand-50 text-brand-700'
  if (decision.agent === 'co_learner') return 'bg-amber-50 text-amber-800'
  return 'bg-ink-100 text-ink-600'
}

// How the decisions on screen split by verdict, for the tiles above the table.
const tally = computed(() => {
  const counts = { allow: 0, block: 0, downgrade: 0, trim: 0, stepCap: 0, searchFailed: 0 }
  for (const decision of decisions.value) counts[verdictKey(decision)] += 1
  return counts
})
const tiles = computed(() => {
  const total = decisions.value.length
  return (['allow', 'downgrade', 'block', 'trim'] as const).map(key => ({
    key,
    label: verdictLabels[key],
    count: tally.value[key],
    share: total ? Math.round((tally.value[key] / total) * 100) : 0,
  }))
})
const tileBars = { allow: 'bg-emerald-500', downgrade: 'bg-amber-500', block: 'bg-rose-500', trim: 'bg-sky-500' } as const
</script>

<template>
  <AdminLoadFailed
    v-if="error"
    :refused="refused"
    @retry="refresh()"
  />
  <template v-else-if="data">
    <section class="page-enter flex min-w-0 flex-col gap-6">
      <AdminPageTitle
        title="Decisions"
        description="Every move an agent proposed and what the VerifyShield ruled on it, in a log that shows any later edit. Open a row to see each rule it checked. Times are UTC."
      >
        <p
          v-if="data.chain.status === 'verified'"
          class="admin-badge bg-emerald-50 text-emerald-700"
          title="Every stored decision still matches its own hash and the decision before it."
        >
          Log verified
        </p>
      </AdminPageTitle>

      <section
        v-if="data.chain.status === 'broken'"
        role="alert"
        class="flex flex-col gap-4 rounded-xl border border-rose-200 bg-rose-50 p-4 md:p-5"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex min-w-0 flex-col gap-0.5">
            <h2 class="text-base font-semibold text-rose-800">
              {{ chainBreakTitle(data.chain) }}
            </h2>
            <p class="text-sm text-rose-700">
              {{ chainBreakDetail(data.chain) }}<template v-if="!data.chain.decision">
                #{{ data.chain.firstBrokenId }} could not be read.
              </template>
            </p>
          </div>
          <button
            v-if="data.chain.decision"
            type="button"
            class="admin-button secondary"
            aria-haspopup="dialog"
            @click="openVerdict(data.chain.decision, $event)"
          >
            Open #{{ data.chain.firstBrokenId }}
          </button>
        </div>
        <dl
          v-if="data.chain.decision"
          class="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-rose-100 bg-paper px-4 py-3 text-sm sm:grid-cols-3 lg:grid-cols-5"
        >
          <div class="flex min-w-0 flex-col gap-0.5">
            <dt class="text-xs text-muted">
              Recorded
            </dt>
            <dd class="text-highlighted tabular-nums">
              <time :datetime="data.chain.decision.time">{{ dayText(data.chain.decision.time) }}, {{ clockText(data.chain.decision.time) }} UTC</time>
            </dd>
          </div>
          <div class="flex min-w-0 flex-col gap-0.5">
            <dt class="text-xs text-muted">
              Agent
            </dt>
            <dd class="text-highlighted">
              {{ agentText(data.chain.decision.agent) }}
            </dd>
          </div>
          <div class="flex min-w-0 flex-col gap-0.5">
            <dt class="text-xs text-muted">
              Move
            </dt>
            <dd class="truncate font-mono text-highlighted">
              {{ data.chain.decision.proposedMove }}
            </dd>
          </div>
          <div class="flex min-w-0 flex-col gap-0.5">
            <dt class="text-xs text-muted">
              Student
            </dt>
            <dd class="flex flex-col gap-0.5">
              <span
                v-if="studentNumberText(data.chain.decision)"
                class="font-medium"
                :class="data.chain.decision.studentNumber ? 'text-highlighted' : 'text-muted'"
              >{{ studentNumberText(data.chain.decision) }}</span>
              <span class="flex items-center gap-1 font-mono text-highlighted">
                <span><span class="sr-only">Student ID </span>{{ data.chain.decision.studentId.slice(0, 8) }}</span>
                <CopyIdButton
                  :value="data.chain.decision.studentId"
                  label="student ID"
                />
              </span>
            </dd>
          </div>
          <div class="flex min-w-0 flex-col gap-0.5">
            <dt class="text-xs text-muted">
              Turn
            </dt>
            <dd class="flex items-center gap-1 font-mono text-highlighted">
              {{ data.chain.decision.turnId.slice(0, 8) }}
              <CopyIdButton
                :value="data.chain.decision.turnId"
                label="turn ID"
              />
            </dd>
          </div>
        </dl>
      </section>

      <section
        aria-label="Decisions by verdict"
        class="flex flex-col gap-5 rounded-xl border border-default bg-default p-4 shadow-xs md:flex-row md:items-center md:gap-10 md:p-6"
      >
        <div class="flex shrink-0 flex-col gap-1">
          <p class="text-xs font-medium tracking-wide text-muted uppercase">
            Decisions shown
          </p>
          <p class="flex items-baseline gap-2">
            <span class="text-4xl font-semibold tracking-tight text-highlighted tabular-nums">{{ decisions.length }}</span>
            <span
              v-if="tally.stepCap"
              class="text-sm text-muted tabular-nums"
            >{{ tally.stepCap }} at the step cap</span>
            <span
              v-if="tally.searchFailed"
              class="text-sm text-muted tabular-nums"
            >{{ tally.searchFailed }} search failed</span>
          </p>
        </div>
        <div class="flex min-w-0 flex-1 flex-col gap-4">
          <div
            class="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-ink-100"
            aria-hidden="true"
          >
            <span
              v-for="tile in tiles"
              v-show="tile.count"
              :key="tile.key"
              class="block h-full"
              :class="tileBars[tile.key]"
              :style="{ width: `${tile.share}%` }"
            />
          </div>
          <dl class="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
            <div
              v-for="tile in tiles"
              :key="tile.key"
              class="flex flex-col gap-0.5"
            >
              <dt class="flex items-center gap-2 text-sm text-muted">
                <span
                  class="size-2 shrink-0 rounded-full"
                  :class="tileBars[tile.key]"
                  aria-hidden="true"
                />
                {{ tile.label }}
              </dt>
              <dd class="flex items-baseline gap-1.5 pl-4">
                <span class="text-lg font-semibold text-highlighted tabular-nums">{{ tile.count }}</span>
                <span class="text-sm text-muted tabular-nums">{{ tile.share }}%</span>
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <div class="overflow-hidden rounded-xl border border-default bg-default shadow-xs">
        <div class="flex flex-col gap-3 border-b border-default p-4">
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 class="flex items-center gap-2 text-sm font-semibold text-highlighted">
              Newest 100 decisions
              <BusySpinner
                v-if="loading"
                class="text-brand-600"
              />
            </h2>
            <button
              v-if="filtersOn"
              type="button"
              class="min-h-11 rounded-md px-2 text-xs font-medium text-brand-700 underline decoration-brand-200 underline-offset-4 hover:decoration-current md:min-h-0"
              @click="clearFilters"
            >
              Clear filters
            </button>
          </div>
          <div class="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-[repeat(4,minmax(0,10rem))_minmax(0,1fr)] lg:items-end">
            <label class="admin-filter">
              <span>Verdict</span>
              <select
                v-model="verdict"
                name="verdict"
              >
                <option value="">
                  All verdicts
                </option>
                <option value="allow">
                  Allow
                </option>
                <option value="block">
                  Block
                </option>
                <option value="downgrade">
                  Downgrade
                </option>
                <option value="trim">
                  Trim
                </option>
              </select>
            </label>
            <label class="admin-filter">
              <span>Agent</span>
              <select
                v-model="filters.agent"
                name="agent"
              >
                <option value="">
                  All agents
                </option>
                <option
                  v-for="item in agents"
                  :key="item"
                  :value="item"
                >
                  {{ agentText(item) }}
                </option>
              </select>
            </label>
            <label class="admin-filter">
              <span>Proposed move</span>
              <select
                v-model="filters.move"
                name="move"
              >
                <option value="">
                  All moves
                </option>
                <option
                  v-for="item in moves"
                  :key="item"
                  :value="item"
                >
                  {{ item }}
                </option>
              </select>
            </label>
            <label class="admin-filter">
              <span>VerifyShield</span>
              <select
                v-model="filters.shield"
                name="shield"
              >
                <option value="">
                  On or off
                </option>
                <option value="on">
                  On
                </option>
                <option value="off">
                  Off
                </option>
              </select>
            </label>
            <form
              class="col-span-2 flex items-end gap-2 md:col-span-4 lg:col-span-1"
              @submit.prevent="findStudent"
            >
              <label class="admin-filter flex-1">
                <span>Student number or ID</span>
                <input
                  v-model="studentId"
                  type="text"
                  name="studentId"
                  autocomplete="off"
                  autocapitalize="characters"
                  spellcheck="false"
                  placeholder="SWB0001 or a student ID"
                >
              </label>
              <button
                type="submit"
                class="admin-button secondary"
                :disabled="loading"
              >
                Find
              </button>
            </form>
          </div>
        </div>
        <TablePager
          v-model:page="page"
          :page-size="pageSize"
          :total="total"
          :page-count="pageCount"
          label="Decisions pages"
          :noun="['decision', 'decisions']"
          class="border-b border-default px-4 py-2"
        />
        <p
          v-if="decisions.length === 0"
          class="px-4 py-12 text-center text-sm text-muted md:hidden"
        >
          {{ data.decisionFilterMessage ?? 'No decisions match these filters.' }}
        </p>
        <ul
          v-else
          class="divide-y divide-default md:hidden"
          aria-label="Newest 100 decisions"
        >
          <li
            v-for="decision in pageDecisions"
            :key="`${decision.turnId}-${decision.agent}`"
          >
            <button
              type="button"
              class="flex w-full flex-col gap-3 px-4 pt-4 pb-3 text-left transition-colors active:bg-brand-50"
              aria-haspopup="dialog"
              @click="openVerdict(decision, $event)"
            >
              <span class="flex w-full items-center justify-between gap-3">
                <span class="flex flex-wrap items-center gap-1.5">
                  <span
                    class="admin-badge"
                    :class="verdictTones[verdictKey(decision)]"
                  >{{ verdictLabels[verdictKey(decision)] }}</span>
                  <span
                    class="admin-badge plain"
                    :class="agentTone(decision)"
                  >{{ agentText(decision.agent) }}</span>
                </span>
                <time
                  :datetime="decision.time"
                  class="shrink-0 text-right text-xs leading-4 text-muted tabular-nums"
                >
                  <span class="block">{{ dayText(decision.time) }}</span>
                  <span class="block">{{ clockText(decision.time) }}</span>
                </time>
              </span>
              <span class="flex flex-col gap-0.5">
                <span class="text-base leading-6 font-semibold text-highlighted [overflow-wrap:anywhere]">{{ decision.proposedMove }}</span>
                <span
                  v-if="decision.proposedScope"
                  class="text-sm text-muted [overflow-wrap:anywhere]"
                >{{ decision.proposedScope }}</span>
                <span
                  v-if="downgradeText(decision)"
                  class="text-sm text-amber-800 [overflow-wrap:anywhere]"
                >{{ downgradeText(decision) }}</span>
              </span>
              <span
                v-if="decision.ruleId || decision.reasonCode"
                class="flex flex-col items-start gap-1 rounded-lg bg-ink-50 px-3 py-2 text-sm"
              >
                <span
                  v-if="decision.ruleId"
                  class="text-default [overflow-wrap:anywhere]"
                ><span class="sr-only">Rule </span>{{ decision.ruleId }}</span>
                <span
                  v-if="decision.reasonCode"
                  class="rounded-md bg-ink-100 px-1.5 py-0.5 font-mono text-xs text-ink-700 [overflow-wrap:anywhere]"
                ><span class="sr-only">Reason </span>{{ decision.reasonCode }}</span>
              </span>
              <span class="grid w-full grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-sm">
                <span class="text-xs text-muted">Student</span>
                <span
                  class="font-medium"
                  :class="decision.studentNumber ? 'text-highlighted' : 'text-muted'"
                >{{ studentNumberText(decision) ?? '—' }}</span>
                <span
                  class="text-xs text-muted"
                  aria-hidden="true"
                >Mastery</span>
                <span
                  class="flex items-center gap-3"
                  aria-hidden="true"
                >
                  <span class="mastery-strip shrink-0">
                    <span
                      v-for="item in decision.masteries"
                      :key="item.moduleId"
                      :data-unlocked="decision.unlockedModuleIds.includes(item.moduleId) || undefined"
                      :data-mastered="item.mastery >= decision.masteryThreshold || undefined"
                    ><i :style="{ height: `${Math.max(item.mastery, 0.04) * 100}%` }" /></span>
                  </span>
                  <span class="text-xs text-muted">
                    <span class="font-medium text-highlighted tabular-nums">{{ decision.unlockedModuleIds.length }}/{{ decision.masteries.length }}</span> unlocked
                    · avg <span class="tabular-nums">{{ averageMasteryText(decision) }}</span>
                  </span>
                </span>
                <span class="sr-only">{{ masterySentence(decision) }}</span>
                <span class="text-xs text-muted">VerifyShield</span>
                <span :class="decision.verifyShieldOn ? 'text-highlighted' : 'text-muted'">{{ decision.verifyShieldOn ? 'On' : 'Off' }}</span>
                <span class="text-xs text-muted">IDs</span>
                <span class="flex min-w-0 gap-3 font-mono text-xs text-muted">
                  <span class="truncate"><span class="sr-only">Student ID </span>{{ decision.studentId.slice(0, 8) }}</span>
                  <span class="truncate"><span class="sr-only">Turn </span>{{ decision.turnId.slice(0, 8) }}</span>
                </span>
              </span>
              <span class="flex w-full items-center justify-end gap-1 text-sm font-medium text-brand-700">
                See rule checks
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  class="size-4"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                ><path d="m9 18 6-6-6-6" /></svg>
              </span>
            </button>
            <!-- Outside the card's button, so using them never opens the rule checks. -->
            <div class="flex gap-2 px-4 pb-4">
              <CopyIdButton
                :value="decision.studentId"
                :label="copyIdLabel(decision)"
                text="Copy ID"
              />
              <button
                type="button"
                class="admin-button secondary flex-1"
                @click="onlyStudent(decision.studentId)"
              >
                Show only this student
              </button>
            </div>
          </li>
        </ul>
        <div class="hidden overflow-x-auto md:block">
          <table class="admin-table min-w-[64rem]">
            <caption class="sr-only">
              Newest 100 decisions
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  When
                </th>
                <th scope="col">
                  Student · turn
                </th>
                <th scope="col">
                  Agent
                </th>
                <th scope="col">
                  Proposed move
                </th>
                <th scope="col">
                  Verdict
                </th>
                <th scope="col">
                  Rule · reason
                </th>
                <th scope="col">
                  Mastery
                </th>
                <th scope="col">
                  VerifyShield
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="decisions.length === 0">
                <td
                  colspan="8"
                  class="py-12 text-center text-muted"
                >
                  {{ data.decisionFilterMessage ?? 'No decisions match these filters.' }}
                </td>
              </tr>
              <tr
                v-for="decision in pageDecisions"
                :key="`${decision.turnId}-${decision.agent}`"
                class="cursor-pointer"
                @click="onRowClick(decision, $event)"
              >
                <td class="whitespace-nowrap">
                  <time
                    :datetime="decision.time"
                    class="flex flex-col"
                  >
                    <span class="text-highlighted">{{ dayText(decision.time) }}</span>
                    <span class="num text-muted">{{ clockText(decision.time) }}</span>
                  </time>
                </td>
                <td>
                  <span
                    class="block font-medium"
                    :class="decision.studentNumber ? 'text-highlighted' : 'text-muted'"
                  ><span class="sr-only">Student </span>{{ studentNumberText(decision) }}</span>
                  <span class="flex items-center gap-1">
                  <button
                    type="button"
                    class="num block max-w-[12ch] truncate rounded-md text-brand-700 underline decoration-brand-200 underline-offset-4 hover:decoration-current"
                    :title="`Show only ${decision.studentId}`"
                    :aria-label="`Show only the decisions of student ${decision.studentId}`"
                    @click="onlyStudent(decision.studentId)"
                  >{{ decision.studentId }}</button>
                    <CopyIdButton
                      :value="decision.studentId"
                      label="student ID"
                    />
                  </span>
                  <span class="flex items-center gap-1">
                    <span
                      class="num block max-w-[12ch] truncate text-muted"
                      :title="decision.turnId"
                    ><span class="sr-only">Turn </span>{{ decision.turnId }}</span>
                    <CopyIdButton
                      :value="decision.turnId"
                      label="turn ID"
                    />
                  </span>
                </td>
                <td>
                  <span
                    class="admin-badge"
                    :class="agentTone(decision)"
                  >{{ agentText(decision.agent) }}</span>
                </td>
                <td class="max-w-[14rem]">
                  <span class="block font-medium text-highlighted [overflow-wrap:anywhere]">{{ decision.proposedMove }}</span>
                  <span
                    v-if="decision.proposedScope"
                    class="block text-xs text-muted [overflow-wrap:anywhere]"
                  >{{ decision.proposedScope }}</span>
                </td>
                <td class="max-w-[15rem]">
                  <button
                    type="button"
                    class="group flex flex-col items-start gap-1 rounded-md text-left"
                    aria-haspopup="dialog"
                    data-verdict-button
                    @click="openVerdict(decision, $event)"
                  >
                    <span
                      class="admin-badge transition-[filter] group-hover:brightness-95"
                      :class="verdictTones[verdictKey(decision)]"
                    >
                      {{ verdictLabels[verdictKey(decision)] }}
                    </span>
                    <span
                      v-if="downgradeText(decision)"
                      class="text-xs text-muted [overflow-wrap:anywhere]"
                    >{{ downgradeText(decision) }}</span>
                    <span class="text-xs font-medium text-brand-700 underline decoration-brand-200 underline-offset-4 group-hover:decoration-current">
                      See rule checks
                    </span>
                  </button>
                </td>
                <td class="max-w-[14rem]">
                  <template v-if="decision.ruleId || decision.reasonCode">
                    <span class="block text-highlighted [overflow-wrap:anywhere]">{{ decision.ruleId ?? '—' }}</span>
                    <span
                      v-if="decision.reasonCode"
                      class="num mt-1 inline-block rounded-md bg-ink-100 px-1.5 py-0.5 text-xs text-ink-700 [overflow-wrap:anywhere]"
                    >{{ decision.reasonCode }}</span>
                  </template>
                  <span
                    v-else
                    class="text-muted"
                  >—</span>
                </td>
                <td>
                  <div class="flex flex-col gap-1.5">
                    <div
                      class="mastery-strip"
                      aria-hidden="true"
                    >
                      <span
                        v-for="item in decision.masteries"
                        :key="item.moduleId"
                        :title="`${item.moduleId}: ${item.mastery.toFixed(2)}`"
                        :data-unlocked="decision.unlockedModuleIds.includes(item.moduleId) || undefined"
                        :data-mastered="item.mastery >= decision.masteryThreshold || undefined"
                      ><i :style="{ height: `${Math.max(item.mastery, 0.04) * 100}%` }" /></span>
                    </div>
                    <span class="text-xs whitespace-nowrap text-muted">
                      <span class="font-medium text-highlighted tabular-nums">{{ decision.unlockedModuleIds.length }}/{{ decision.masteries.length }}</span> unlocked
                      · avg <span class="tabular-nums">{{ averageMasteryText(decision) }}</span>
                    </span>
                    <ul class="sr-only">
                      <li
                        v-for="item in decision.masteries"
                        :key="item.moduleId"
                      >
                        {{ item.moduleId }}: {{ item.mastery.toFixed(2) }}{{ decision.unlockedModuleIds.includes(item.moduleId) ? ', unlocked' : '' }}
                      </li>
                    </ul>
                  </div>
                </td>
                <td>
                  <span
                    class="admin-badge"
                    :class="decision.verifyShieldOn ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-600'"
                  >{{ decision.verifyShieldOn ? 'On' : 'Off' }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="border-t border-default px-4 py-3 text-xs text-muted">
          Only the newest 100 decisions are read. To see older ones, filter by verdict or student.
        </p>
      </div>
    </section>
    <VerdictDrawer
      :decision="openDecision"
      @close="closeVerdict"
    />
  </template>
  <PageLoading
    v-else
    label="Opening decisions"
  />
</template>
