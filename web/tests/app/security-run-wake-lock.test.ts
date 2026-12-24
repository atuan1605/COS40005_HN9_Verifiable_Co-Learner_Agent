import { describe, expect, it } from 'vitest'
import { createRunWakeLock } from '../../app/security/wake-lock'
import type { ScreenWakeLock } from '../../app/security/wake-lock'

// A stand-in for navigator.wakeLock: it counts the locks the page holds, and
// drops them all when the page is hidden, as browsers do.
function fakeScreen() {
  const held = new Set<{ released: boolean, release(): Promise<void> }>()
  let refuse = false
  const api: ScreenWakeLock = {
    async request() {
      if (refuse) throw new DOMException('Not allowed', 'NotAllowedError')
      const sentinel = {
        released: false,
        async release() {
          sentinel.released = true
          held.delete(sentinel)
        },
      }
      held.add(sentinel)
      return sentinel
    },
  }
  return {
    api,
    get locks() { return held.size },
    hide() {
      for (const sentinel of held) sentinel.released = true
      held.clear()
    },
    refuse() { refuse = true },
  }
}

describe('the screen wake lock during a Cyber test run', () => {
  it('keeps the screen awake while a run streams on a visible page', async () => {
    const screen = fakeScreen()
    const lock = createRunWakeLock(screen.api)

    await lock.sync({ streaming: true, visible: true })

    expect(screen.locks).toBe(1)
  })

  it('takes one lock however often the page reports a streaming run', async () => {
    const screen = fakeScreen()
    const lock = createRunWakeLock(screen.api)

    await Promise.all([
      lock.sync({ streaming: true, visible: true }),
      lock.sync({ streaming: true, visible: true }),
    ])
    await lock.sync({ streaming: true, visible: true })

    expect(screen.locks).toBe(1)
  })

  it('lets the screen sleep once the run ends, however it ends', async () => {
    const screen = fakeScreen()
    const lock = createRunWakeLock(screen.api)
    await lock.sync({ streaming: true, visible: true })

    await lock.sync({ streaming: false, visible: true })

    expect(screen.locks).toBe(0)
  })

  it('lets the screen sleep when the Administrator leaves the page', async () => {
    const screen = fakeScreen()
    const lock = createRunWakeLock(screen.api)
    await lock.sync({ streaming: true, visible: true })

    await lock.release()

    expect(screen.locks).toBe(0)
  })

  it('takes the lock again when the page comes back mid-run', async () => {
    const screen = fakeScreen()
    const lock = createRunWakeLock(screen.api)
    await lock.sync({ streaming: true, visible: true })

    screen.hide()
    await lock.sync({ streaming: true, visible: false })
    expect(screen.locks).toBe(0)
    await lock.sync({ streaming: true, visible: true })

    expect(screen.locks).toBe(1)
  })

  it('does not take the lock when the page comes back after the run ended', async () => {
    const screen = fakeScreen()
    const lock = createRunWakeLock(screen.api)
    await lock.sync({ streaming: true, visible: true })
    screen.hide()

    await lock.sync({ streaming: false, visible: true })

    expect(screen.locks).toBe(0)
  })

  it('lets go of a lock that arrives after the run already ended', async () => {
    const screen = fakeScreen()
    const lock = createRunWakeLock(screen.api)

    const taking = lock.sync({ streaming: true, visible: true })
    await lock.sync({ streaming: false, visible: true })
    await taking

    expect(screen.locks).toBe(0)
  })

  it('does nothing in a browser without wake lock', async () => {
    const lock = createRunWakeLock(undefined)

    await expect(lock.sync({ streaming: true, visible: true })).resolves.toBeUndefined()
    await expect(lock.release()).resolves.toBeUndefined()
  })

  it('carries on quietly when the browser refuses the lock', async () => {
    const screen = fakeScreen()
    screen.refuse()
    const lock = createRunWakeLock(screen.api)

    await expect(lock.sync({ streaming: true, visible: true })).resolves.toBeUndefined()
    expect(screen.locks).toBe(0)
  })
})
