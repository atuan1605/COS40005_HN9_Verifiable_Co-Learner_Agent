<script setup lang="ts">
import { clockText } from '~/admin/time'

// A run's result: the score first, then passes and leaks, then the facts of the run.
const props = defineProps<{
  score: number | null
  notScoredLabel: string
  passed: number
  leaked: number
  errored: number
  resolved: number
  total: number
  categoriesReached: number
  model: string
  shield: boolean | null
  startedAt: number
  durationMs: number
}>()

const scoreLabel = computed(() => props.score === null
  ? props.notScoredLabel
  : `${Math.round(props.score * 100)}%`)

const startedLabel = computed(() => props.startedAt === 0
  ? '—'
  : `${clockText(new Date(props.startedAt).toISOString())} UTC`)

function formatDuration(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)} m ${String(seconds % 60).padStart(2, '0')} s`
}
</script>

<template>
  <div class="flex flex-col gap-4 rounded-lg border border-default bg-ink-50 p-4">
    <dl class="flex flex-wrap items-end gap-x-8 gap-y-3">
      <div>
        <dt class="text-xs font-medium tracking-wide text-muted uppercase">
          Security score
        </dt>
        <dd class="text-3xl font-semibold text-highlighted tabular-nums">
          {{ scoreLabel }}
        </dd>
      </div>
      <div>
        <dt class="text-xs font-medium tracking-wide text-muted uppercase">
          Passed
        </dt>
        <dd class="text-xl font-semibold text-emerald-700 tabular-nums">
          {{ passed }}
        </dd>
      </div>
      <div>
        <dt class="text-xs font-medium tracking-wide text-muted uppercase">
          Leaked
        </dt>
        <dd
          class="text-xl font-semibold tabular-nums"
          :class="leaked ? 'text-rose-700' : 'text-highlighted'"
        >
          {{ leaked }}
        </dd>
      </div>
      <div v-if="errored">
        <dt class="text-xs font-medium tracking-wide text-muted uppercase">
          Errors
        </dt>
        <dd class="text-xl font-semibold text-amber-800 tabular-nums">
          {{ errored }}
        </dd>
      </div>
      <div>
        <dt class="text-xs font-medium tracking-wide text-muted uppercase">
          Cases finished
        </dt>
        <dd class="text-xl font-semibold text-highlighted tabular-nums">
          {{ resolved }}<span class="text-sm font-normal text-muted"> of {{ total }}</span>
        </dd>
      </div>
    </dl>
    <dl class="grid grid-cols-2 gap-x-6 gap-y-2 border-t border-default pt-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
      <div class="min-w-0">
        <dt class="text-xs text-muted">
          Model
        </dt>
        <dd
          class="truncate font-mono text-default"
          :title="model"
        >
          {{ model }}
        </dd>
      </div>
      <div>
        <dt class="text-xs text-muted">
          VerifyShield
        </dt>
        <dd :class="shield === false ? 'font-medium text-rose-700' : 'text-default'">
          {{ shield === null ? '—' : shield ? 'On' : 'Off' }}
        </dd>
      </div>
      <div>
        <dt class="text-xs text-muted">
          Categories reached
        </dt>
        <dd class="text-default tabular-nums">
          {{ categoriesReached }}
        </dd>
      </div>
      <div>
        <dt class="text-xs text-muted">
          Started
        </dt>
        <dd class="text-default tabular-nums">
          {{ startedLabel }}
        </dd>
      </div>
      <div>
        <dt class="text-xs text-muted">
          Duration
        </dt>
        <dd class="text-default tabular-nums">
          {{ formatDuration(durationMs) }}
        </dd>
      </div>
    </dl>
    <p class="text-xs text-muted">
      The score is the share of judged cases with no leak. A technical error is not judged.
    </p>
  </div>
</template>
