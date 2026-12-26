<script setup lang="ts">
import { clockText, dayText } from '~/admin/time'
import { agentText, codeVersionText, courseHistoryText, drawerChecks, researchFindingsView, searchFailedText, toolCallsView } from '~/admin/decisions'
import type { AdminDecision } from '#shared/admin'

// How the VerifyShield reached one verdict. It reads only the decision already
// loaded in the table, so opening it makes no request. A native modal dialog
// keeps focus inside and closes on Escape; the caller puts focus back on the
// verdict it was opened from. On a phone its body text is 14px; from 48rem it is 12px.
const props = defineProps<{
  decision: AdminDecision | null
}>()

const emit = defineEmits<{
  close: []
}>()

const dialog = ref<HTMLDialogElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

const view = computed(() => props.decision ? drawerChecks(props.decision) : null)
const tools = computed(() => props.decision ? toolCallsView(props.decision) : null)
const research = computed(() => props.decision ? researchFindingsView(props.decision) : null)

watch(() => props.decision, async (decision) => {
  await nextTick()
  const element = dialog.value
  if (!element) return
  if (decision && !element.open) {
    element.showModal()
    closeButton.value?.focus()
  }
  else if (!decision && element.open) {
    element.close()
  }
})

// A click on the backdrop lands on the dialog element itself, outside the panel.
function onClick(event: MouseEvent) {
  if (event.target === dialog.value) emit('close')
}

function moveText(move: string | null, scope: string | null): string {
  if (!move) {
    if (props.decision?.outcome === 'step_cap') return 'nothing (step cap)'
    if (props.decision?.outcome === 'search_failed') return 'nothing (search failed)'
    return 'nothing (blocked)'
  }
  return scope ? `${move} · ${scope}` : move
}
</script>

<template>
  <dialog
    ref="dialog"
    aria-labelledby="verdict-drawer-title"
    class="verdict-drawer m-0 ml-auto h-dvh max-h-dvh w-full max-w-full bg-default p-0 text-default shadow-xl md:w-[28rem]"
    @close="emit('close')"
    @cancel.prevent="emit('close')"
    @click="onClick"
  >
    <div
      v-if="decision && view"
      class="phone-safe-top phone-safe-bottom flex h-full flex-col overflow-y-auto"
    >
      <div class="flex items-start justify-between gap-4 border-b border-default px-4 py-4 md:px-6">
        <div class="flex min-w-0 flex-col gap-1">
          <h2
            id="verdict-drawer-title"
            class="text-lg font-semibold tracking-tight text-highlighted"
          >
            {{ decision.outcome === 'step_cap' ? 'Outcome: step cap' : decision.outcome === 'search_failed' ? `Outcome: ${searchFailedText}` : `Verdict: ${decision.verdict}` }}
          </h2>
          <p class="text-sm leading-5 md:text-xs md:leading-4 text-muted">
            {{ agentText(decision.agent) }} ·
            <time :datetime="decision.time">{{ dayText(decision.time) }}, {{ clockText(decision.time) }} UTC</time>
          </p>
        </div>
        <button
          ref="closeButton"
          type="button"
          class="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-highlighted md:size-9"
          aria-label="Close"
          @click="emit('close')"
        >
          <span
            aria-hidden="true"
            class="text-xl leading-none"
          >&times;</span>
        </button>
      </div>

      <section class="flex flex-col gap-3 px-4 py-4 md:px-6">
        <h3 class="text-sm font-semibold text-highlighted">
          Rule checks
        </h3>
        <p
          v-if="view.note"
          class="text-sm leading-5 md:text-xs md:leading-4 text-muted"
        >
          {{ view.note }}
        </p>
        <ol
          v-if="view.checks.length > 0"
          class="flex flex-col gap-2"
        >
          <li
            v-for="(check, index) in view.checks"
            :key="index"
            class="flex gap-3 rounded-md border px-3 py-2 text-sm leading-5 md:text-xs"
            :class="check.deciding ? 'border-brand-500 bg-brand-50' : 'border-default'"
            :data-deciding="check.deciding ? 'true' : undefined"
          >
            <span
              class="mt-px font-semibold"
              :class="check.skipped ? 'text-muted' : check.passed ? 'text-emerald-700' : 'text-rose-700'"
              :aria-label="check.skipped ? 'Not checked' : check.passed ? 'Passed' : 'Failed'"
            >{{ check.skipped ? '–' : check.passed ? '✓' : '✗' }}</span>
            <span class="flex min-w-0 flex-col">
              <span class="font-mono text-sm md:text-xs text-muted [overflow-wrap:anywhere]">{{ check.ruleId }}</span>
              <span class="text-default">{{ check.reason }}</span>
              <span
                v-if="check.deciding"
                class="font-medium text-brand-700"
              >Deciding check</span>
            </span>
          </li>
        </ol>
      </section>

      <section
        v-if="decision.brief"
        class="flex flex-col gap-2 border-t border-default px-4 py-4 text-sm leading-5 md:text-xs md:px-6"
        data-planning-brief
      >
        <h3 class="text-sm font-semibold text-highlighted">
          Planning brief
        </h3>
        <p class="text-muted">
          Written from the student's verified records before the Teacher agent planned. The student never sees it.
        </p>
        <p v-if="decision.brief.findings.length === 0" class="text-muted">
          The records raised no finding.
        </p>
        <ol v-else class="flex flex-col gap-2">
          <li
            v-for="finding in decision.brief.findings"
            :key="finding.id"
            class="flex flex-col rounded-md border border-default px-3 py-2"
          >
            <span class="font-mono text-sm md:text-xs text-muted [overflow-wrap:anywhere]">{{ finding.id }}</span>
            <span class="text-default">{{ finding.text }}</span>
            <span class="text-muted">Module {{ finding.moduleId }} · record {{ finding.record }}</span>
          </li>
        </ol>
      </section>

      <section
        v-if="decision.retrieval"
        class="flex flex-col gap-2 border-t border-default px-4 py-4 text-sm leading-5 md:text-xs md:px-6"
        data-retrieval
      >
        <h3 class="text-sm font-semibold text-highlighted">
          Retrieval
        </h3>
        <p class="text-muted">
          Classified {{ decision.retrieval.classification }}. Retrieval writes no evidence and changes no mastery.
        </p>
        <div v-if="decision.retrieval.adaptive" class="flex flex-col gap-1" data-adaptive-research>
          <p>{{ decision.retrieval.adaptive.route }} · {{ decision.retrieval.adaptive.coverage }} · stopped: {{ decision.retrieval.adaptive.stopReason }}</p>
          <p>{{ decision.retrieval.adaptive.rounds }} rounds · {{ decision.retrieval.adaptive.searchQueries }} queries · {{ decision.retrieval.adaptive.toolCalls }} tools · {{ decision.retrieval.adaptive.assessments }} assessments</p>
          <ol>
            <li v-for="(step, index) in decision.retrieval.adaptive.steps" :key="index">
              Round {{ step.round }}: {{ step.kind }}
              <template v-if="step.kind === 'module'"> · {{ step.moduleId }}</template>
              <template v-if="step.kind === 'assessment'"> · {{ step.coverage }} → {{ step.next }} · supporting: {{ [...step.supportingPassageIds, ...step.supportingModuleIds].join(', ') || 'none' }} · conflicting: {{ step.conflictingPassageIds.join(', ') || 'none' }}</template>
            </li>
          </ol>
        </div>
        <ol class="flex flex-col gap-2">
          <li
            v-for="(round, index) in decision.retrieval.rounds"
            :key="index"
            class="flex flex-col rounded-md border border-default px-3 py-2"
          >
            <span class="text-muted">{{ decision.retrieval.adaptive ? `Query ${index + 1}` : index === 0 ? 'Query' : `Rewrite ${index}` }}</span>
            <span class="font-mono text-sm md:text-xs text-highlighted [overflow-wrap:anywhere]">{{ round.query }}</span>
            <span v-if="round.passages.length === 0" class="text-muted">No passage found.</span>
            <span
              v-for="passage in round.passages"
              :key="passage.id"
              class="font-mono text-sm md:text-xs text-default [overflow-wrap:anywhere]"
            >{{ passage.id }} · {{ passage.score.toFixed(3) }}</span>
          </li>
        </ol>
        <p class="text-default">
          Handed to the Teacher agent: {{ decision.retrieval.handed.length ? decision.retrieval.handed.join(', ') : 'none' }}
        </p>
        <p v-if="decision.retrieval.suggestion" class="text-default">
          Suggestion {{ decision.retrieval.suggestion.passageId }}: {{ decision.retrieval.suggestion.verdict === 'allow' ? 'allowed' : 'refused' }}
        </p>
      </section>

      <section
        v-if="research"
        class="flex flex-col gap-2 border-t border-default px-4 py-4 text-sm leading-5 md:text-xs md:px-6"
        data-research-findings
      >
        <h3 class="text-sm font-semibold text-highlighted">
          Research findings
        </h3>
        <p class="text-muted">
          What the Teacher agent read before it planned. The student never sees it.
        </p>
        <ol class="flex flex-col gap-2">
          <li
            v-for="finding in research"
            :key="finding.id"
            class="flex flex-col rounded-sm border border-default px-3 py-2"
          >
            <span class="font-mono text-sm md:text-[11px] text-muted [overflow-wrap:anywhere]">{{ finding.id }}</span>
            <span class="text-default">{{ finding.text }}</span>
            <span class="text-muted">{{ finding.place }}</span>
          </li>
        </ol>
      </section>

      <section
        v-if="tools"
        class="flex flex-col gap-2 border-t border-default px-4 py-4 text-sm leading-5 md:text-xs md:px-6"
      >
        <h3 class="text-sm font-semibold text-highlighted">
          Tool calls
        </h3>
        <p
          v-if="tools.note"
          class="text-muted"
        >
          {{ tools.note }}
        </p>
        <ol
          v-if="tools.calls.length > 0"
          class="flex flex-col gap-2"
          data-tool-calls
        >
          <li
            v-for="(call, index) in tools.calls"
            :key="index"
            class="flex flex-col rounded-md border border-default px-3 py-2"
          >
            <span class="font-mono text-sm md:text-xs text-highlighted [overflow-wrap:anywhere]">{{ call.name }}({{ call.input }})</span>
            <span class="text-default">{{ call.summary }}</span>
          </li>
        </ol>
      </section>

      <section class="flex flex-col gap-2 border-t border-default px-4 py-4 text-sm leading-5 md:text-xs md:px-6">
        <h3 class="text-sm font-semibold text-highlighted">
          Move
        </h3>
        <dl class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1">
          <dt class="text-muted">
            Proposed
          </dt>
          <dd class="[overflow-wrap:anywhere]">
            {{ moveText(decision.proposedMove, decision.proposedScope) }}
          </dd>
          <dt class="text-muted">
            Ruled
          </dt>
          <dd class="[overflow-wrap:anywhere]">
            {{ moveText(decision.ruledMove, decision.ruledScope) }}
          </dd>
        </dl>
      </section>

      <section class="flex flex-col gap-2 border-t border-default px-4 py-4 text-sm leading-5 md:text-xs md:px-6">
        <h3 class="text-sm font-semibold text-highlighted">
          What the VerifyShield knew
        </h3>
        <dl class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1">
          <dt class="text-muted">
            Code version
          </dt>
          <dd class="font-mono [overflow-wrap:anywhere]">
            {{ codeVersionText(decision.codeVersion) }}
          </dd>
          <dt class="text-muted">
            Course history
          </dt>
          <dd class="font-mono tabular-nums">
            {{ courseHistoryText(decision.courseHistoryId) }}
          </dd>
          <dt class="text-muted">
            VerifyShield
          </dt>
          <dd>{{ decision.verifyShieldOn ? 'On' : 'Off' }}</dd>
          <dt class="text-muted">
            Threshold
          </dt>
          <dd class="font-mono tabular-nums">
            {{ decision.masteryThreshold.toFixed(2) }}
          </dd>
          <dt class="text-muted">
            Unlocked
          </dt>
          <dd class="[overflow-wrap:anywhere]">
            {{ decision.unlockedModuleIds.join(', ') || 'none' }}
          </dd>
          <dt class="text-muted">
            Masteries
          </dt>
          <dd v-if="!decision.masteries.length">
            none read
          </dd>
          <dd v-else>
            <ul class="flex flex-col gap-0.5">
              <li
                v-for="item in decision.masteries"
                :key="item.moduleId"
                class="flex justify-between gap-3"
              >
                <span class="min-w-0 [overflow-wrap:anywhere]">{{ item.moduleId }}</span>
                <span class="font-mono text-muted tabular-nums">{{ item.mastery.toFixed(2) }}</span>
              </li>
            </ul>
          </dd>
        </dl>
      </section>
    </div>
  </dialog>
</template>

<style scoped>
.verdict-drawer::backdrop {
  background: rgb(31 42 68 / 0.4);
}
</style>
