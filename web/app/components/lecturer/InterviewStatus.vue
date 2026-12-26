<script setup lang="ts">
import type { LecturerStudent } from '#shared/lecturer'
import { interviewStartMinutes } from '#shared/interview'
import { interviewAction, interviewStateText, wholeNumberIn, type LecturerInterviews } from '~/lecturer/interviews'

// One student's Interview state and the button that unlocks or locks it.
const props = defineProps<{
  student: LecturerStudent
  interviews: LecturerInterviews
  // What an unlock gives, from the field above the list.
  minutes: number | string
  // The server's clock now, moved on by the page's timer.
  now: number
}>()

const entry = computed(() => props.interviews.view.value?.students
  .find(each => each.studentNumber === props.student.studentNumber))
const action = computed(() => entry.value && interviewAction(entry.value, props.now))
const validMinutes = computed(() => wholeNumberIn(props.minutes, interviewStartMinutes))

function press() {
  const studentNumbers = [props.student.studentNumber]
  if (action.value === 'lock') props.interviews.lock(studentNumbers)
  else if (validMinutes.value !== null)
    props.interviews.change({ action: 'unlock', studentNumbers, minutes: validMinutes.value })
}
</script>

<template>
  <template v-if="entry">
    <span class="min-w-0 text-xs text-ink-700 [overflow-wrap:anywhere]" data-testid="interview-state">
      <span class="sr-only">Interview: </span>{{ interviewStateText(entry, now) }}
    </span>
    <button
      type="button"
      class="min-h-11 w-32 shrink-0 whitespace-nowrap rounded-md border border-default px-1 text-sm font-medium text-highlighted hover:border-brand-300 hover:bg-brand-50 disabled:opacity-50 md:min-h-8"
      :disabled="interviews.busy.value || (action === 'unlock' && validMinutes === null)"
      :aria-label="`${action === 'lock' ? 'Lock' : 'Unlock'} interview for ${student.displayName}`"
      @click="press"
    >
      {{ action === 'lock' ? 'Lock interview' : 'Unlock interview' }}
    </button>
  </template>
</template>
