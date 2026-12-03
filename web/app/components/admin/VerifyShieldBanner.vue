<script setup lang="ts">
import AdminNotice from '~/components/admin/AdminNotice.vue'
import BusySpinner from '~/components/BusySpinner.vue'
import { messageFrom } from '~/admin/message'
import { shieldBanner } from '~/admin/verify-shield'

// Below the header on every administrator page, while the VerifyShield is off for every student or
// its state could not be read. Turning it back on needs no confirmation, since that only restores
// the guard; the shared read is refreshed after, so the banner and every switch agree.
const { data, error, refresh } = useAdminSettings()

const shown = computed(() => shieldBanner({
  on: data.value?.verifyShieldOn,
  failed: Boolean(error.value),
  refused: error.value?.statusCode === 401 || error.value?.statusCode === 403,
}))

const turningOn = ref(false)
const turnOnError = ref('')

async function turnOn() {
  if (turningOn.value) return
  turnOnError.value = ''
  turningOn.value = true
  try {
    await $fetch('/api/admin', { method: 'POST', body: { event: 'verifyShield', enabled: true } })
  }
  catch (caught) {
    turnOnError.value = messageFrom(caught, 'The VerifyShield could not be turned on.')
  }
  finally {
    await refresh()
    turningOn.value = false
  }
}
</script>

<template>
  <AdminNotice
    v-if="shown"
    tone="warning"
    class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
  >
    <p
      v-if="shown === 'off'"
      class="flex flex-col gap-0.5"
    >
      <span class="font-semibold">The VerifyShield is off for every student</span>
      <span>Every move an agent proposes is allowed unchecked until it is turned back on.</span>
    </p>
    <p
      v-else
      class="flex flex-col gap-0.5"
    >
      <span class="font-semibold">The VerifyShield's state is unknown</span>
      <span>The setting could not be read, so it may be off for every student. Reload to try again.</span>
    </p>
    <p
      v-if="turnOnError"
      class="text-rose-700"
    >
      {{ turnOnError }}
    </p>
    <button
      v-if="shown === 'off'"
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
      Turn on
    </button>
  </AdminNotice>
</template>
