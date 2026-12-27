<script setup lang="ts">
// The Assistant panel's Issues tab: scanning, and the verified Course issues under their modules
// in course order. Choosing one emits it; the editor opens its module and step. A verified issue
// cannot be dismissed: it goes once it is fixed.
import type { VerifiedIssue } from '#shared/assistant'

const props = defineProps<{
  modules: readonly { id: string, name: string }[]
  issues: readonly VerifiedIssue[]
  // The modules checked so far of those being checked, or null when nothing is running.
  progress: { done: number, total: number } | null
  unchecked: boolean
  hasChecked: boolean
  // False on the course details, where no module is open.
  moduleOpen: boolean
  busy: boolean
}>()
const emit = defineEmits<{ scan: [whole: boolean], cancel: [], choose: [issue: VerifiedIssue] }>()

const groups = computed(() => props.modules
  .map((module, index) => ({ module, number: index + 1, issues: props.issues.filter(issue => issue.moduleId === module.id) }))
  .filter(group => group.issues.length))

const scanButton = 'inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md border border-default bg-default px-2 text-center text-sm font-medium text-highlighted hover:bg-ink-50 disabled:pointer-events-none disabled:text-ink-400 md:min-h-9'
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
    <div class="grid grid-cols-2 gap-2">
      <button type="button" :class="scanButton" :disabled="busy || progress !== null || !moduleOpen" @click="emit('scan', false)">Scan this module</button>
      <button type="button" :class="scanButton" :disabled="busy || progress !== null" @click="emit('scan', true)">Scan course</button>
    </div>
    <div v-if="progress" class="flex items-center justify-between gap-3">
      <p role="status" class="min-w-0 text-sm text-muted">Checking… {{ progress.done }} of {{ progress.total }} {{ progress.total === 1 ? 'module' : 'modules' }} done</p>
      <button type="button" :class="scanButton" @click="emit('cancel')">Cancel</button>
    </div>
    <p v-if="unchecked" role="status" class="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      The exercises could not be checked: Python did not start.
    </p>
    <p v-if="!hasChecked && !progress" class="text-sm text-muted">Scan to check for faults such as a reference solution that fails its tests. Publish runs the same checks.</p>
    <p v-else-if="!groups.length && !progress" role="status" class="text-sm text-muted">No verified issues in what was checked.</p>
    <section v-for="group in groups" :key="group.module.id" class="flex min-w-0 flex-col gap-1">
      <h3 class="text-xs font-medium tracking-wide text-ink-500 uppercase [overflow-wrap:anywhere]">{{ group.number }} · {{ group.module.name || 'Untitled module' }}</h3>
      <ul class="flex flex-col gap-1">
        <li v-for="(issue, index) in group.issues" :key="index">
          <button type="button" class="flex min-h-11 w-full items-start gap-2 rounded-md border border-default bg-default px-3 py-2 text-left text-sm text-ink-800 hover:border-brand-300 hover:bg-brand-50" @click="emit('choose', issue)">
            <span class="shrink-0 font-semibold text-rose-700" aria-hidden="true">E</span>
            <span class="min-w-0 [overflow-wrap:anywhere]">{{ issue.text }}</span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
