<script setup lang="ts">
import AdminDialog from '~/components/admin/AdminDialog.vue'
import BusySpinner from '~/components/BusySpinner.vue'
import { messageFrom } from '~/admin/message'
import type { AdminSettingsRequest } from '#shared/admin'

// The one switch for the VerifyShield, on Settings and on Security alike. It holds for every
// student and takes effect on their next turn, so turning it off asks first; turning it back
// on does not, since that only restores the guard.
const props = defineProps<{
  on: boolean
  // The setting could not be read, so the switch offers no guess at it.
  unavailable?: boolean
}>()
const emit = defineEmits<{ saved: [] }>()

const shown = ref(props.on)
watch(() => props.on, (value) => { shown.value = value })
const toast = useToast()
const switching = ref(false)
const switchError = ref('')
const confirm = ref<InstanceType<typeof AdminDialog> | null>(null)

function toggle() {
  if (switching.value || props.unavailable) return
  if (shown.value) confirm.value?.open()
  else void save(true)
}

async function save(enabled: boolean) {
  shown.value = enabled
  switchError.value = ''
  switching.value = true
  try {
    await $fetch('/api/admin/settings', { method: 'POST', body: { event: 'verifyShield', enabled } satisfies AdminSettingsRequest })
    toast.add({ title: `VerifyShield turned ${enabled ? 'on' : 'off'}`, color: 'success' })
  }
  catch (caught) {
    // The parent reads the setting again, but an unchanged prop fires no watch, so the
    // switch goes back to what it showed before by itself.
    shown.value = props.on
    switchError.value = messageFrom(caught, 'The setting could not be saved.')
    toast.add({ title: switchError.value, color: 'error' })
  }
  finally {
    switching.value = false
    emit('saved')
  }
}

// A failed save keeps the dialog open with the reason, so it is not lost behind it.
async function confirmOff() {
  await save(false)
  if (!switchError.value) await confirm.value?.close()
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <!-- The label wraps the switch, so a tap on "VerifyShield" or its state toggles it too. -->
    <label
      class="flex min-h-11 items-center gap-3 self-start"
      :class="switching || unavailable ? 'cursor-not-allowed' : 'cursor-pointer'"
    >
      <button
        type="button"
        role="switch"
        :aria-checked="shown"
        :aria-busy="switching"
        :disabled="switching || unavailable"
        aria-label="VerifyShield"
        class="group inline-flex h-11 w-11 shrink-0 items-center outline-none disabled:cursor-not-allowed disabled:opacity-60"
        @click="toggle"
      >
        <!-- The track is drawn 24px tall inside a 44px target, and carries the focus ring. -->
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
        <span class="font-medium text-highlighted">VerifyShield</span>
        <span
          class="admin-badge"
          :class="unavailable ? 'bg-ink-100 text-ink-600' : shown ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'"
        >{{ unavailable ? 'Unknown' : shown ? 'On' : 'Off' }}</span>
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

    <AdminDialog
      ref="confirm"
      title="Turn the VerifyShield off?"
      :busy="switching"
      @closed="switchError = ''"
    >
      <p class="text-sm text-default">
        From every student's next turn, every move an agent proposes is allowed, including closed modules
        and anything out of course. The decision log still records each one.
      </p>
      <p
        v-if="switchError"
        role="alert"
        class="text-sm text-rose-700"
      >
        {{ switchError }}
      </p>
      <template #actions>
        <button
          type="button"
          autofocus
          class="admin-button secondary"
          :disabled="switching"
          @click="confirm?.close()"
        >
          Keep it on
        </button>
        <button
          type="button"
          class="admin-button danger"
          :disabled="switching"
          @click="confirmOff"
        >
          <BusySpinner
            v-if="switching"
            class="text-on-accent"
          />
          Turn it off
        </button>
      </template>
    </AdminDialog>
  </div>
</template>
