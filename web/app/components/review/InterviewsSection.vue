<script setup lang="ts">
import type { StaffInterviews } from '#shared/interview'
import InterviewRecord from '~/components/review/InterviewRecord.vue'
import { createStaffInterviews } from '~/review/interviews'
import { timeText } from '~/staff/time-text'

// The Staff review's Interviews. Folded until the reader opens it: reading them is an opening the
// staff access log keeps.
const props = defineProps<{ studentNumber: string }>()

const section = createStaffInterviews({
  read: () => $fetch<StaffInterviews>('/api/staff/interviews', { query: { studentNumber: props.studentNumber } }),
  retry: interviewId => $fetch<StaffInterviews>('/api/staff/interviews', {
    method: 'POST',
    body: { studentNumber: props.studentNumber, interviewId },
  }),
})
const { data, pending, failed, retrying, retryFailed } = section

function toggled(event: Event) {
  if ((event.target as HTMLDetailsElement).open) section.open()
}
</script>

<template>
  <details class="group flex flex-col gap-3" data-testid="review-interviews" @toggle="toggled">
    <summary class="flex min-h-11 cursor-pointer list-none items-center gap-2 md:min-h-0 [&::-webkit-details-marker]:hidden">
      <span aria-hidden="true" class="text-xs text-muted transition-transform group-open:rotate-90">▶</span>
      <h2 id="interviews-heading" class="text-base font-semibold text-highlighted">
        Interviews
        <span v-if="data" class="text-sm font-normal text-muted">({{ data.interviews.length }})</span>
      </h2>
    </summary>
    <div v-if="failed" class="mt-3 flex flex-wrap items-center gap-3">
      <p role="alert" class="text-sm text-default">Interviews are unavailable right now.</p>
      <button type="button" class="min-h-11 text-sm font-medium text-brand-700 underline underline-offset-4" :disabled="pending" @click="section.reload()">
        Try again
      </button>
    </div>
    <p v-else-if="!data" role="status" class="mt-3 text-sm text-muted">Opening the Interviews…</p>
    <p v-else-if="!data.interviews.length" class="mt-3 text-sm text-muted">No Interviews yet.</p>
    <template v-else>
      <InterviewRecord
        v-for="interview in data.interviews"
        :key="interview.id"
        :interview="interview"
        :title="timeText(interview.startedAt)"
        :retrying="retrying === interview.id"
        :retry-failed="retryFailed === interview.id"
        :checking="pending"
        @retry="section.retry(interview.id)"
        @check="section.reload()"
      />
    </template>
  </details>
</template>
