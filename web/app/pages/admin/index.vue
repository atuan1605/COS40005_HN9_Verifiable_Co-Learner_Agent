<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminHeader from '~/components/admin/AdminHeader.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import TablePager from '~/components/admin/TablePager.vue'
import VerdictDrawer from '~/components/admin/VerdictDrawer.vue'
import { agentText, searchFailedText, type AdminPayload, type DecisionView } from '~/admin/decisions'
import { usePager } from '~/admin/pager'
import type { DecisionAgent } from '#shared/turn'

definePageMeta({
  middleware: 'signed-in',
})

const verdict = ref<'' | 'allow' | 'block' | 'downgrade' | 'trim'>('')
const studentId = ref('')
const appliedVerdict = ref<'' | 'allow' | 'block' | 'downgrade' | 'trim'>('')
const appliedStudentId = ref('')
// Agent, move and VerifyShield narrow the decisions already read, so they need no new request.
const agent = ref<'' | DecisionAgent>('')
const move = ref('')
const shield = ref<'' | 'on' | 'off'>('')
const appliedAgent = ref<'' | DecisionAgent>('')
const appliedMove = ref('')
const appliedShield = ref<'' | 'on' | 'off'>('')
const filtering = ref(false)
const openDecision = ref<DecisionView | null>(null)
let opener: HTMLElement | null = null

function decisionRequest() {
  return {
    event: 'read' as const,
    ...(appliedVerdict.value ? { verdict: appliedVerdict.value } : {}),
    ...(appliedStudentId.value ? { studentId: appliedStudentId.value } : {}),
  }
}

const requestFetch = useRequestFetch()
const { data, error, status, refresh } = useAsyncData(
  'product-owner',
  () => requestFetch<AdminPayload>('/api/admin', { method: 'POST', body: decisionRequest() }),
  { lazy: true, watch: [appliedVerdict, appliedStudentId] },
)

const decisions = computed(() => (data.value?.decisions ?? []).filter(decision =>
  (!appliedAgent.value || decision.agent === appliedAgent.value)
  && (!appliedMove.value || decision.proposedMove === appliedMove.value)
  && (!appliedShield.value || decision.verifyShieldOn === (appliedShield.value === 'on'))))
const { page, pageSize, total, pageCount, pageRows: pageDecisions } = usePager(decisions, {
  resetOn: [appliedVerdict, appliedStudentId, appliedAgent, appliedMove, appliedShield],
})

// Every move in the decisions read, plus the one being filtered on, so the choice never vanishes.
const moves = computed(() => {
  const seen = new Set((data.value?.decisions ?? []).map(decision => decision.proposedMove))
  if (move.value) seen.add(move.value)
  return [...seen].sort()
})
const agents: readonly DecisionAgent[] = ['teacher', 'co_learner', 'deskmate']
const filtersOn = computed(() => Boolean(appliedVerdict.value || appliedStudentId.value || appliedAgent.value || appliedMove.value || appliedShield.value))

const refused = computed(() => error.value?.statusCode === 403)
const unavailable = computed(() => Boolean(error.value) && !refused.value)
watch(status, (value) => { if (value !== 'pending') filtering.value = false })

useHead({ title: 'Decisions' })

// Filter always fetches and shows the spinner, even when the filters are
// unchanged, so pressing it is never silent.
async function applyFilters() {
  const nextStudentId = studentId.value.trim()
  appliedAgent.value = agent.value
  appliedMove.value = move.value
  appliedShield.value = shield.value
  filtering.value = true
  if (verdict.value === appliedVerdict.value && nextStudentId === appliedStudentId.value) {
    await refresh()
    filtering.value = false
    return
  }
  appliedVerdict.value = verdict.value
  appliedStudentId.value = nextStudentId
}

function clearFilters() {
  verdict.value = ''
  studentId.value = ''
  agent.value = ''
  move.value = ''
  shield.value = ''
  void applyFilters()
}

function openVerdict(decision: DecisionView, event: MouseEvent) {
  opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  openDecision.value = decision
}

function closeVerdict() {
  if (!openDecision.value) return
  openDecision.value = null
  // Focus goes back to the verdict the drawer was opened from.
  nextTick(() => opener?.focus())
}



function dateText(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function clockText(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

const verdictTones = {
  allow: 'bg-emerald-50 text-emerald-700',
  block: 'bg-rose-50 text-rose-700',
  downgrade: 'bg-amber-50 text-amber-800',
  trim: 'bg-sky-50 text-sky-700',
  stepCap: 'bg-ink-100 text-ink-600',
  searchFailed: 'bg-ink-100 text-ink-600',
} as const

function verdictKey(decision: DecisionView): keyof typeof verdictTones {
  if (decision.outcome === 'search_failed') return 'searchFailed'
  return decision.outcome === 'step_cap' || !decision.verdict ? 'stepCap' : decision.verdict
}

const searchFailedLabel = searchFailedText.charAt(0).toUpperCase() + searchFailedText.slice(1)
const verdictLabels = { allow: 'Allow', block: 'Block', downgrade: 'Downgrade', trim: 'Trim', stepCap: 'Step cap', searchFailed: searchFailedLabel } as const

// Where a downgrade sent the move: "→ redirect_to_module · out_of_course".
function downgradeText(decision: DecisionView): string | null {
  if (decision.verdict !== 'downgrade' || !decision.ruledMove) return null
  return `→ ${decision.ruledMove}${decision.ruledScope ? ` · ${decision.ruledScope}` : ''}`
}

function agentTone(decision: DecisionView): string {
  if (decision.agent === 'teacher') return 'bg-brand-50 text-brand-700'
  if (decision.agent === 'co_learner') return 'bg-amber-50 text-amber-800'
  return 'bg-ink-100 text-ink-600'
}

function averageMastery(decision: DecisionView): string {
  if (!decision.masteries.length) return '—'
  const sum = decision.masteries.reduce((total, item) => total + item.mastery, 0)
  return (sum / decision.masteries.length).toFixed(2)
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
  <div class="flex min-h-dvh flex-col bg-muted">
    <AdminHeader />
    <main class="phone-safe-bottom mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-4 md:p-8">
      <p
        v-if="refused"
        role="alert"
        class="max-w-sm text-sm text-default"
      >
        This page is for the administrator.
      </p>
      <p
        v-else-if="unavailable"
        role="alert"
        class="max-w-sm text-sm text-default"
      >
        This page is unavailable right now.
      </p>
      <template v-else-if="data">
        <section class="page-enter flex min-w-0 flex-col gap-6">
          <AdminPageTitle
            title="Decisions"
            description="Every move an agent proposed and what the VerifyShield ruled on it. Open a verdict to see each rule it checked."
          >
            <p
              v-if="data.chain === 'broken'"
              class="admin-badge bg-rose-50 text-rose-700"
            >
              <span class="sr-only">Decision log </span>{{ data.chain }}
            </p>
          </AdminPageTitle>

          <dl class="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div class="col-span-2 flex flex-col gap-1.5 rounded-lg border border-default bg-default px-3.5 py-3 shadow-xs md:gap-2 md:p-4 lg:col-span-1">
              <dt class="text-xs font-medium tracking-wide text-muted uppercase">
                Decisions shown
              </dt>
              <dd class="flex flex-col gap-2">
                <span class="flex items-baseline gap-2">
                  <span class="text-xl font-semibold text-highlighted tabular-nums md:text-2xl">{{ decisions.length }}</span>
                  <span
                    v-if="tally.stepCap"
                    class="text-xs text-muted tabular-nums"
                  >{{ tally.stepCap }} step cap</span>
                  <span
                    v-if="tally.searchFailed"
                    class="text-xs text-muted tabular-nums"
                  >{{ tally.searchFailed }} search failed</span>
                </span>
                <span
                  class="flex h-1 gap-px overflow-hidden rounded-full bg-ink-100"
                  aria-hidden="true"
                >
                  <span
                    v-for="tile in tiles"
                    :key="tile.key"
                    class="block h-full"
                    :class="tileBars[tile.key]"
                    :style="{ width: `${tile.share}%` }"
                  />
                </span>
              </dd>
            </div>
            <div
              v-for="tile in tiles"
              :key="tile.key"
              class="flex flex-col gap-1.5 rounded-lg border border-default bg-default px-3.5 py-3 shadow-xs md:gap-2 md:p-4"
            >
              <dt class="text-xs font-medium tracking-wide text-muted uppercase">
                {{ tile.label }}
              </dt>
              <dd class="flex flex-col gap-2">
                <span class="flex items-baseline gap-2">
                  <span class="text-xl font-semibold text-highlighted tabular-nums md:text-2xl">{{ tile.count }}</span>
                  <span class="text-xs text-muted tabular-nums">{{ tile.share }}%</span>
                </span>
                <span
                  class="block h-1 overflow-hidden rounded-full bg-ink-100"
                  aria-hidden="true"
                >
                  <span
                    class="block h-full rounded-full"
                    :class="tileBars[tile.key]"
                    :style="{ width: `${tile.share}%` }"
                  />
                </span>
              </dd>
            </div>
          </dl>

          <div class="overflow-hidden rounded-xl border border-default bg-default shadow-xs">
            <form
              class="flex flex-col gap-3 border-b border-default p-4"
              @submit.prevent="applyFilters"
            >
              <div class="flex items-center justify-between gap-3">
                <h2 class="text-sm font-semibold text-highlighted">
                  Newest 100 decisions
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
              <div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-[repeat(4,minmax(0,10rem))_minmax(0,1fr)_auto] lg:items-end">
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
                    v-model="agent"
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
                    v-model="move"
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
                    v-model="shield"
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
                <label class="admin-filter col-span-2 md:col-span-1">
                  <span>Student ID</span>
                  <input
                    v-model="studentId"
                    type="text"
                    name="studentId"
                    autocomplete="off"
                    placeholder="Paste a student ID"
                  >
                </label>
                <UButton
                  type="submit"
                  size="lg"
                  :loading="filtering"
                  :disabled="filtering"
                  :aria-busy="filtering"
                  class="col-span-2 min-h-11 justify-center rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover disabled:bg-accent md:col-span-1 md:min-h-0 md:self-end"
                >
                  Filter
                </UButton>
              </div>
            </form>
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
              No decisions match these filters.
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
                  class="flex w-full flex-col gap-2.5 px-4 py-4 text-left transition-colors active:bg-brand-50"
                  aria-haspopup="dialog"
                  @click="openVerdict(decision, $event)"
                >
                  <span class="flex w-full items-center justify-between gap-2">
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
                      class="shrink-0 text-xs text-muted tabular-nums"
                    >{{ dateText(decision.time) }}</time>
                  </span>
                  <span class="flex flex-col">
                    <span class="text-sm font-medium text-highlighted [overflow-wrap:anywhere]">
                      {{ decision.proposedMove }}<span
                        v-if="decision.proposedScope"
                        class="font-normal text-muted"
                      > · {{ decision.proposedScope }}</span>
                    </span>
                    <span
                      v-if="downgradeText(decision)"
                      class="text-xs text-amber-800 [overflow-wrap:anywhere]"
                    >{{ downgradeText(decision) }}</span>
                  </span>
                  <span
                    v-if="decision.ruleId || decision.reasonCode"
                    class="flex flex-wrap items-center gap-1.5 text-xs text-default"
                  >
                    <span class="[overflow-wrap:anywhere]">{{ decision.ruleId }}</span>
                    <span
                      v-if="decision.reasonCode"
                      class="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[0.6875rem] text-ink-700 [overflow-wrap:anywhere]"
                    >{{ decision.reasonCode }}</span>
                  </span>
                  <span class="flex items-end justify-between gap-3">
                    <span
                      class="mastery-strip"
                      aria-hidden="true"
                    >
                      <span
                        v-for="item in decision.masteries"
                        :key="item.moduleId"
                        :data-unlocked="decision.unlockedModuleIds.includes(item.moduleId) || undefined"
                        :data-mastered="item.mastery >= decision.masteryThreshold || undefined"
                      ><i :style="{ height: `${Math.max(item.mastery, 0.04) * 100}%` }" /></span>
                    </span>
                    <span class="text-right text-xs text-muted">
                      <span class="font-medium text-highlighted tabular-nums">{{ decision.unlockedModuleIds.length }}/{{ decision.masteries.length }}</span> unlocked
                      · avg <span class="tabular-nums">{{ averageMastery(decision) }}</span>
                    </span>
                  </span>
                  <span class="flex w-full items-center justify-between gap-3 border-t border-dashed border-default pt-2.5 text-xs text-muted">
                    <span class="flex min-w-0 gap-3 font-mono">
                      <span class="truncate"><span class="sr-only">Student </span>{{ decision.studentId.slice(0, 8) }}</span>
                      <span class="truncate"><span class="sr-only">Turn </span>{{ decision.turnId.slice(0, 8) }}</span>
                      <span class="shrink-0">{{ clockText(decision.time) }}</span>
                    </span>
                    <span class="shrink-0">Shield {{ decision.verifyShieldOn ? 'on' : 'off' }}</span>
                  </span>
                </button>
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
                      Time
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
                      No decisions match these filters.
                    </td>
                  </tr>
                  <tr
                    v-for="decision in pageDecisions"
                    :key="`${decision.turnId}-${decision.agent}`"
                  >
                    <td class="whitespace-nowrap">
                      <time
                        :datetime="decision.time"
                        class="flex flex-col"
                      >
                        <span class="text-highlighted">{{ dateText(decision.time) }}</span>
                        <span class="num text-muted">{{ clockText(decision.time) }}</span>
                      </time>
                    </td>
                    <td>
                      <span
                        class="num block max-w-[12ch] truncate text-highlighted"
                        :title="decision.studentId"
                      >{{ decision.studentId }}</span>
                      <span
                        class="num block max-w-[12ch] truncate text-muted"
                        :title="decision.turnId"
                      ><span class="sr-only">Turn </span>{{ decision.turnId }}</span>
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
                          class="num mt-1 inline-block rounded bg-ink-100 px-1.5 py-0.5 text-[0.6875rem] text-ink-700 [overflow-wrap:anywhere]"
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
                          · avg <span class="tabular-nums">{{ averageMastery(decision) }}</span>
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
          </div>
        </section>
        <VerdictDrawer
          :decision="openDecision"
          @close="closeVerdict"
        />
      </template>
      <PageLoading v-else label="Opening decisions" />
    </main>
  </div>
</template>
