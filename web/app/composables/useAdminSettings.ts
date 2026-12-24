import type { AdminSettings, AdminSettingsRequest } from '#shared/admin'
import { messageFrom } from '~/admin/message'

// The admin read that carries the saved settings: the model and the VerifyShield. The administrator
// frame, Settings and the Cyber Security page all hold it under one key, so they share one copy
// and one refresh: whichever switch, or the frame's banner, saves the VerifyShield refreshes it,
// and every page agrees at once.
export function useAdminSettings() {
  const requestFetch = useRequestFetch()
  return useAsyncData(
    'admin-settings',
    () => requestFetch<AdminSettings>('/api/admin/settings', { method: 'POST', body: { event: 'read' } satisfies AdminSettingsRequest }),
    { lazy: true },
  )
}

// Turning the VerifyShield back on, from the frame's banner or from the offer after a Cyber test
// run. It needs no confirmation, since it only restores the guard, and it refreshes the shared read
// after, so the banner, the offer and every switch update together.
export function useTurnVerifyShieldOn() {
  const { refresh } = useAdminSettings()
  const turningOn = ref(false)
  const turnOnError = ref('')

  async function turnOn() {
    if (turningOn.value) return
    turnOnError.value = ''
    turningOn.value = true
    try {
      await $fetch('/api/admin/settings', { method: 'POST', body: { event: 'verifyShield', enabled: true } satisfies AdminSettingsRequest })
    }
    catch (caught) {
      turnOnError.value = messageFrom(caught, 'The VerifyShield could not be turned on.')
    }
    finally {
      await refresh()
      turningOn.value = false
    }
  }

  return { turningOn, turnOnError, turnOn }
}
