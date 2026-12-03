import type { AdminPayload } from '~/admin/decisions'

// The admin read that carries the saved settings: the model and the VerifyShield. The administrator
// frame, Settings and the Cyber Security page all hold it under one key, so they share one copy
// and one refresh: whichever switch, or the frame's banner, saves the VerifyShield refreshes it,
// and every page agrees at once.
export function useAdminSettings() {
  const requestFetch = useRequestFetch()
  return useAsyncData(
    'administrator-settings',
    () => requestFetch<AdminPayload>('/api/admin', { method: 'POST', body: { event: 'read' } }),
    { lazy: true },
  )
}
