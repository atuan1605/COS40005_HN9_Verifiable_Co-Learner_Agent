// Keeps a phone's screen awake while a Cyber test run streams, so a resting
// phone doesn't drop the connection and cancel the run. The page reports
// whether a run streams and whether it is visible; this takes the lock, takes
// it again after the browser dropped it on a hidden page, and lets it go.

// The parts of navigator.wakeLock this uses.
export interface ScreenWakeLock {
  request(type: 'screen'): Promise<ScreenWakeLockSentinel>
}

export interface ScreenWakeLockSentinel {
  readonly released: boolean
  release(): Promise<void>
}

export interface RunWakeLock {
  sync(page: { streaming: boolean, visible: boolean }): Promise<void>
  release(): Promise<void>
}

// Without wake lock support, or when the browser refuses it, the run goes on as before.
export function createRunWakeLock(wakeLock: ScreenWakeLock | undefined): RunWakeLock {
  let sentinel: ScreenWakeLockSentinel | null = null
  let taking: Promise<void> | null = null
  let wanted = false

  async function take(api: ScreenWakeLock) {
    try {
      const taken = await api.request('screen')
      // The run may have ended while the browser was granting the lock.
      if (wanted) sentinel = taken
      else await letGo(taken)
    }
    catch {
      // Refused, for example on a page without focus: the run carries on unlocked.
    }
    finally {
      taking = null
    }
  }

  async function release() {
    wanted = false
    const held = sentinel
    sentinel = null
    if (held) await letGo(held)
  }

  async function sync({ streaming, visible }: { streaming: boolean, visible: boolean }) {
    if (!streaming) return release()
    wanted = true
    if (!wakeLock || !visible) return
    if (sentinel && !sentinel.released) return
    taking ??= take(wakeLock)
    return taking
  }

  return { sync, release }
}

async function letGo(sentinel: ScreenWakeLockSentinel) {
  if (sentinel.released) return
  try {
    await sentinel.release()
  }
  catch {
    // Already gone.
  }
}
