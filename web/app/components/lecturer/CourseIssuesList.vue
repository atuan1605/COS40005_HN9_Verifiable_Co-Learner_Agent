<script setup lang="ts">
// The Assistant panel's Issues tab: scanning, and the Course issues under their modules in course
// order, verified ones first. Choosing one emits it; the editor opens its module and step. A
// verified issue cannot be dismissed: it goes once it is fixed. A suggestion is the Assistant's
// opinion, and may be dismissed.
import type { VerifiedIssue } from '#shared/assistant'
import type { ShownSuggestion } from '~/lecturer/course-issues'
import { itemLabel } from '~/lecturer/course-editor'

const props = defineProps<{
  modules: readonly { id: string, name: string, content?: { exercises: readonly { id: string }[], quiz: readonly { id: string }[] } }[]
  issues: readonly VerifiedIssue[]
  suggestions: readonly ShownSuggestion[]
  // How many modules the last scan got no suggestions for, and why.
  missing: number
  missingReason: string
  // The modules checked so far of those being checked, or null when nothing is running.
  progress: { done: number, total: number } | null
  unchecked: boolean
  hasChecked: boolean
  // False on the course details, where no module is open.
  moduleOpen: boolean
  busy: boolean
}>()
const emit = defineEmits<{
  scan: [whole: boolean]
  cancel: []
  choose: [issue: VerifiedIssue | ShownSuggestion]
  fix: [issue: VerifiedIssue | ShownSuggestion]
  dismiss: [key: number]
}>()

const groups = computed(() => props.modules
  .map((module, index) => ({
    module,
    number: index + 1,
    issues: props.issues.filter(issue => issue.moduleId === module.id),
    suggestions: props.suggestions.filter(suggestion => suggestion.moduleId === module.id),
  }))
  .filter(group => group.issues.length || group.suggestions.length))

const scanButton = 'inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md border border-default bg-default px-2 text-center text-sm font-medium text-highlighted hover:bg-ink-50 disabled:pointer-events-none disabled:text-ink-400 md:min-h-9'
const action = 'inline-flex min-h-11 items-center rounded-md px-2 text-xs font-medium text-brand-700 hover:bg-brand-50 md:min-h-8'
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
    <p v-if="missing" role="status" class="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 [overflow-wrap:anywhere]">
      Suggestions are missing for {{ missing }} {{ missing === 1 ? 'module' : 'modules' }}. {{ missingReason }}
    </p>
    <p v-if="!hasChecked && !progress" class="text-sm text-muted">Scan to check for faults such as a reference solution that fails its tests, and for the Assistant's suggestions. Publish runs the fixed checks only.</p>
    <p v-else-if="!groups.length && !progress" role="status" class="text-sm text-muted">{{ missing ? 'No verified issues in what was checked.' : 'Nothing found in what was checked.' }}</p>
    <section v-for="group in groups" :key="group.module.id" class="flex min-w-0 flex-col gap-1">
      <h3 class="text-xs font-medium tracking-wide text-ink-500 uppercase [overflow-wrap:anywhere]">{{ group.number }} · {{ group.module.name || 'Untitled module' }}</h3>
      <ul class="flex flex-col gap-1">
        <li v-for="(issue, index) in group.issues" :key="`e${index}`" class="flex min-w-0 flex-col items-start rounded-md border border-default">
          <button type="button" class="flex min-h-11 w-full items-start gap-2 rounded-md px-3 py-2 text-left text-sm text-ink-800 hover:bg-brand-50" @click="emit('choose', issue)">
            <span class="shrink-0 font-semibold text-rose-700"><span aria-hidden="true">E</span><span class="sr-only">Verified issue: </span></span>
            <span class="min-w-0 [overflow-wrap:anywhere]">{{ issue.text }}</span>
          </button>
          <button type="button" :class="action" class="mx-1 mb-1" :disabled="busy" @click="emit('fix', issue)">Suggest a fix</button>
        </li>
        <li v-for="suggestion in group.suggestions" :key="suggestion.key" class="flex min-w-0 flex-col rounded-md border border-default">
          <button type="button" class="flex min-h-11 w-full items-start gap-2 rounded-md px-3 py-2 text-left text-sm text-ink-800 hover:bg-brand-50" @click="emit('choose', suggestion)">
            <span class="mt-1.5 size-2 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
            <span class="min-w-0 [overflow-wrap:anywhere]">
              <span class="sr-only">Suggestion: </span><span class="font-medium">{{ itemLabel(group.module, suggestion.item) }}.</span> {{ suggestion.text }}
              <span v-if="suggestion.changed" class="mt-1 block text-xs font-medium text-muted">Changed since scan</span>
            </span>
          </button>
          <div class="flex flex-wrap gap-1 px-1 pb-1">
            <button type="button" :class="action" :disabled="busy" @click="emit('fix', suggestion)">Suggest a fix</button>
            <button type="button" :class="action" @click="emit('dismiss', suggestion.key)">Dismiss</button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
