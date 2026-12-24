<script setup lang="ts">
import type { AdminLearningEventQueue, AdminLearningEventQueueRequest } from '#shared/admin'
import BusySpinner from '~/components/BusySpinner.vue'
import { messageFrom } from '~/admin/message'

// The Learning event queue as SQS reports it (ADR 0025): how many events wait, how long the
// oldest has waited, and how many failed three times and sit in the dead-letter queue, which the
// administrator can send back to be processed again.
const requestFetch = useRequestFetch()
const { data, error, refresh, status } = useAsyncData(
  'admin-learning-event-queue',
  () => requestFetch<AdminLearningEventQueue>('/api/admin/learning-event-queue', { method: 'POST', body: { event: 'read' } satisfies AdminLearningEventQueueRequest }),
  { lazy: true, server: false },
)
const redriving = ref(false)
const redriveError = ref('')

async function redrive() {
  redriving.value = true
  redriveError.value = ''
  try {
    data.value = await $fetch<AdminLearningEventQueue>('/api/admin/learning-event-queue', { method: 'POST', body: { event: 'redrive' } satisfies AdminLearningEventQueueRequest })
  }
  catch (caught) {
    redriveError.value = messageFrom(caught, 'The dead events could not be sent back.')
  }
  finally {
    redriving.value = false
  }
}

function age(seconds: number | null): string {
  if (seconds === null) return 'None'
  if (seconds < 60) return `${Math.round(seconds)} s`
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`
  return `${(seconds / 3600).toFixed(1)} h`
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-sm font-semibold text-highlighted">
        Learning event queue
      </h3>
      <button
        type="button"
        class="admin-button secondary"
        :disabled="status === 'pending'"
        @click="refresh()"
      >
        Refresh
      </button>
    </div>
    <p
      v-if="error"
      role="alert"
      class="text-sm text-rose-700"
    >
      {{ messageFrom(error, 'The queue could not be read.') }}
    </p>
    <p
      v-else-if="data && !data.learningEventQueue"
      class="text-sm text-muted"
    >
      {{ data.learningEventQueueMessage ?? 'The queue could not be read.' }}
    </p>
    <dl
      v-else-if="data?.learningEventQueue"
      class="grid grid-cols-3 gap-3 text-sm"
    >
      <div class="flex flex-col gap-0.5">
        <dt class="text-muted">
          Waiting
        </dt>
        <dd class="font-medium text-highlighted">
          {{ data.learningEventQueue.depth }}
        </dd>
      </div>
      <div class="flex flex-col gap-0.5">
        <dt class="text-muted">
          Oldest
        </dt>
        <dd class="font-medium text-highlighted">
          {{ age(data.learningEventQueue.oldestAgeSeconds) }}
        </dd>
      </div>
      <div class="flex flex-col gap-0.5">
        <dt class="text-muted">
          Dead
        </dt>
        <dd
          class="font-medium"
          :class="data.learningEventQueue.deadLetters > 0 ? 'text-rose-700' : 'text-highlighted'"
        >
          {{ data.learningEventQueue.deadLetters }}
        </dd>
      </div>
    </dl>
    <div
      v-if="data?.learningEventQueue && data.learningEventQueue.deadLetters > 0"
      class="flex flex-col gap-1"
    >
      <button
        type="button"
        class="admin-button secondary self-start"
        :disabled="redriving"
        @click="redrive"
      >
        <BusySpinner
          v-if="redriving"
          class="text-brand-600"
        />
        Send dead events back
      </button>
      <p
        v-if="redriveError"
        role="alert"
        class="text-xs text-rose-700"
      >
        {{ redriveError }}
      </p>
    </div>
  </div>
</template>
