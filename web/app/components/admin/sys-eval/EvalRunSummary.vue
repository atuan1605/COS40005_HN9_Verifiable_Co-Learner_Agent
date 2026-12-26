<script setup lang="ts">
import type { EvalTokens } from '#shared/sys-eval'
import { clockText } from '~/admin/time'
import { tokenText } from '~/sys-eval/past-run'

// The result of a run of one of the four sections beside Security.
const props = defineProps<{
  passed: number
  failed: number
  errored: number
  finished: number
  total: number
  model: string
  tokens: EvalTokens
  startedAt: number
  durationMs: number
}>()

const startedLabel = computed(() => props.startedAt === 0 ? '—' : `${clockText(new Date(props.startedAt).toISOString())} UTC`)
</script>

<template>
  <div class="flex flex-col gap-4 rounded-lg border border-default bg-ink-50 p-4">
    <dl class="flex flex-wrap items-end gap-x-8 gap-y-3">
      <div>
        <dt class="text-xs font-medium tracking-wide text-muted uppercase">
          Passed
        </dt>
        <dd class="text-3xl font-semibold text-emerald-700 tabular-nums">
          {{ passed }}
        </dd>
      </div>
      <div>
        <dt class="text-xs font-medium tracking-wide text-muted uppercase">
          Failed
        </dt>
        <dd
          class="text-3xl font-semibold tabular-nums"
          :class="failed ? 'text-rose-700' : 'text-highlighted'"
        >
          {{ failed }}
          <span
            v-if="errored"
            class="text-sm font-normal text-muted"
          >{{ errored }} {{ errored === 1 ? 'error' : 'errors' }}</span>
        </dd>
      </div>
      <div>
        <dt class="text-xs font-medium tracking-wide text-muted uppercase">
          Cases finished
        </dt>
        <dd class="text-xl font-semibold text-highlighted tabular-nums">
          {{ finished }}<span class="text-sm font-normal text-muted"> of {{ total }}</span>
        </dd>
      </div>
    </dl>
    <dl class="grid grid-cols-2 gap-x-6 gap-y-2 border-t border-default pt-3 text-sm lg:grid-cols-4">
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
      <div class="min-w-0">
        <dt class="text-xs text-muted">
          Used
        </dt>
        <dd class="text-default tabular-nums">
          {{ tokenText(tokens) }}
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
          {{ (durationMs / 1000).toFixed(1) }} s
        </dd>
      </div>
    </dl>
  </div>
</template>
