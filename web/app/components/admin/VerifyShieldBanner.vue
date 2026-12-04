<script setup lang="ts">
import VerifyShieldNotice from '~/components/admin/VerifyShieldNotice.vue'
import { shieldBanner } from '~/admin/verify-shield'
import { refusedRead } from '~/admin/message'

// Below the header on every administrator page, while the VerifyShield is off for every student or
// its state could not be read.
const { data, error } = useAdminSettings()

const shown = computed(() => shieldBanner({
  on: data.value?.verifyShieldOn,
  failed: Boolean(error.value),
  refused: refusedRead(error.value),
}))

// One notice for both states, so an error from turning it on stays if the state then turns unknown.
const notice = computed(() => shown.value === 'off'
  ? {
      title: 'The VerifyShield is off for every student',
      detail: 'Every move an agent proposes is allowed unchecked until it is turned back on.',
      action: 'Turn on',
    }
  : {
      title: 'The VerifyShield\'s state is unknown',
      detail: 'The setting could not be read, so it may be off for every student. Reload to try again.',
    })
</script>

<template>
  <VerifyShieldNotice
    v-if="shown"
    v-bind="notice"
  />
</template>
