<script setup lang="ts">
import BusySpinner from '~/components/BusySpinner.vue'
import { messageFrom } from '~/admin/message'
import type { AdminSettingsRequest } from '#shared/admin'

// The Asynchronous Co-learner switch (ADR 0025). On, a failed Submission or a chat message is
// sent to the Learning event queue for the worker; off, the Co-learner analyses in the turn, as
// before. Either way is safe, so neither direction asks first.
const props = defineProps<{ on: boolean }>()
const emit = defineEmits<{ saved: [] }>()

const shown = ref(props.on)
watch(() => props.on, (value) => { shown.value = value })
const toast = useToast()
const switching = ref(false)
const switchError = ref('')

async function toggle() {
  if (switching.value) return
  const enabled = !shown.value
  shown.value = enabled
  switchError.value = ''
  switching.value = true
  try {
    await $fetch('/api/admin/settings', { method: 'POST', body: { event: 'asyncCoLearner', enabled } satisfies AdminSettingsRequest })
    toast.add({ title: `Co-learner agent analysis turned ${enabled ? 'on' : 'off'}`, color: 'success' })
  }
  catch (caught) {
    shown.value = props.on
    switchError.value = messageFrom(caught, 'The setting could not be saved.')
    toast.add({ title: switchError.value, color: 'error' })
  }
  finally {
    switching.value = false
    emit('saved')
  }
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <label
      class="flex min-h-11 items-center gap-3 self-start"
      :class="switching ? 'cursor-not-allowed' : 'cursor-pointer'"
    >
      <button
        type="button"
        role="switch"
        :aria-checked="shown"
        :aria-busy="switching"
        :disabled="switching"
        aria-label="Asynchronous Co-learner agent"
        class="group inline-flex h-11 w-11 shrink-0 items-center outline-none disabled:cursor-not-allowed disabled:opacity-60"
        @click="toggle"
      >
        <span
          class="inline-flex h-6 w-11 items-center rounded-full transition-colors group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-brand-500"
          :class="shown ? 'bg-emerald-600' : 'bg-ink-300'"
        >
          <span
            class="inline-block size-5 rounded-full bg-paper shadow-sm transition-transform"
            :class="shown ? 'translate-x-5.5' : 'translate-x-0.5'"
          />
        </span>
      </button>
      <span class="flex items-center gap-2 text-sm">
        <span class="font-medium text-highlighted">Asynchronous Co-learner agent</span>
        <span
          class="admin-badge"
          :class="shown ? 'bg-emerald-50 text-emerald-700' : 'bg-ink-100 text-ink-600'"
        >{{ shown ? 'On' : 'Off' }}</span>
        <BusySpinner
          v-if="switching"
          class="text-brand-600"
        />
      </span>
    </label>
    <p
      v-if="switchError"
      role="alert"
      class="text-xs text-rose-700"
    >
      {{ switchError }}
    </p>
  </div>
</template>
