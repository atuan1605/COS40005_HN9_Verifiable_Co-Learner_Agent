<script setup lang="ts">
import AdminNotice from '~/components/admin/AdminNotice.vue'
import BusySpinner from '~/components/BusySpinner.vue'
import type { SysEvalSectionId } from '#shared/sys-eval'
import { sectionLabels } from '~/sys-eval/sections'
import type { RunState } from '~/sys-eval/run-state'

// Run or cancel, how far the run is, and what stopped it.
const props = defineProps<{
  section: SysEvalSectionId
  run: RunState
  // The size of the whole set, shown before a run says how many cases it covers.
  setSize: number
  // The section whose run is in progress, if any.
  busySection: SysEvalSectionId | null
  // Said beside Run when known, such as the usual token use.
  note?: string
}>()

defineEmits<{ start: [], cancel: [] }>()

const total = computed(() => props.run.totalCases || props.setSize)
const finished = computed(() => props.run.cases.length)
const progress = computed(() => total.value ? Math.round((finished.value / total.value) * 100) : 0)
const otherSection = computed(() => props.busySection && props.busySection !== props.section ? props.busySection : null)
// A finished run whose record was not written ends without the saved event.
const unsaved = computed(() => props.run.stopped !== null && !props.run.open && props.run.recordId === null)
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-3">
      <button
        v-if="!run.running"
        type="button"
        class="admin-button primary w-full sm:w-auto"
        :disabled="busySection !== null"
        @click="$emit('start')"
      >
        Run all {{ setSize }} cases
      </button>
      <button
        v-else
        type="button"
        class="admin-button secondary w-full sm:w-auto"
        @click="$emit('cancel')"
      >
        Cancel run
      </button>
      <p
        class="flex flex-wrap items-center gap-2 text-sm text-muted tabular-nums"
        :role="run.running ? 'status' : undefined"
      >
        <BusySpinner
          v-if="run.running"
          class="text-brand-600"
        />
        <span><span class="font-medium text-highlighted">{{ finished }}</span> of {{ total }} cases</span>
        <span v-if="run.stopped === 'complete'">· Run complete</span>
        <span v-else-if="run.stopped === 'budget'">· Stopped at its time budget</span>
        <span v-else-if="run.cancelled">· Cancelled</span>
      </p>
    </div>
    <p
      v-if="note"
      class="text-sm text-muted"
    >
      {{ note }}
    </p>
    <p
      v-if="run.running"
      class="text-sm text-muted"
    >
      Keep this page open until the run finishes.
    </p>
    <p
      v-else-if="otherSection"
      class="text-sm text-muted"
    >
      A run is in progress in {{ sectionLabels[otherSection].label }}.
    </p>
    <div
      v-if="run.running || finished"
      class="h-1.5 overflow-hidden rounded-full bg-ink-100"
      role="progressbar"
      :aria-valuenow="finished"
      aria-valuemin="0"
      :aria-valuemax="total"
      aria-label="Cases finished"
    >
      <div
        class="h-full rounded-full bg-brand-500 transition-[width] duration-300"
        :style="{ width: `${progress}%` }"
      />
    </div>
    <AdminNotice
      v-if="run.error"
      tone="error"
    >
      {{ run.error }}
    </AdminNotice>
    <AdminNotice
      v-if="unsaved"
      tone="warning"
    >
      This run was not saved to Past results.
    </AdminNotice>
  </div>
</template>
