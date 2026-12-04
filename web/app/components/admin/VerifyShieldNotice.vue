<script setup lang="ts">
import AdminNotice from '~/components/admin/AdminNotice.vue'
import BusySpinner from '~/components/BusySpinner.vue'

// A warning that the VerifyShield is off, or may be, with a button that turns it back on: the
// frame's banner and the offer after a Cyber test run. Turning it on needs no confirmation, since
// that only restores the guard; the shared read is refreshed after, so every notice and switch agree.
// Without `action` the notice only warns.
defineProps<{ title: string, detail: string, action?: string }>()

const { turningOn, turnOnError, turnOn } = useTurnVerifyShieldOn()
</script>

<template>
  <AdminNotice
    tone="warning"
    class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
  >
    <p class="flex flex-col gap-0.5">
      <span class="font-semibold">{{ title }}</span>
      <span>{{ detail }}</span>
    </p>
    <p
      v-if="turnOnError"
      class="text-rose-700"
    >
      {{ turnOnError }}
    </p>
    <button
      v-if="action"
      type="button"
      class="admin-button primary shrink-0"
      :disabled="turningOn"
      :aria-busy="turningOn"
      @click="turnOn"
    >
      <BusySpinner
        v-if="turningOn"
        class="text-on-accent"
      />
      {{ action }}
    </button>
  </AdminNotice>
</template>
