// What the administrator frame's banner says about the VerifyShield: that it is off for every
// student, that its state is unknown because the setting could not be read, or nothing. A reader
// the server refused gets nothing here, since the page itself already says so.
export type ShieldBanner = 'off' | 'unknown' | null

export function shieldBanner(state: { on: boolean | undefined, failed: boolean, refused: boolean }): ShieldBanner {
  if (state.refused) return null
  if (state.failed) return 'unknown'
  return state.on === false ? 'off' : null
}
