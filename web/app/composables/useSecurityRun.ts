import type { InjectionRunEvent } from '#shared/injection-suite'
import type { SecurityRunAction } from '~/security/run-state'
import { initialSecurityRunState, offersShieldBackOn, reduceSecurityRun } from '~/security/run-state'

// The fetch and its timer outlive the page, so they sit in module scope rather
// than in useState, which must stay serializable.
let controller: AbortController | null = null
let ticker: ReturnType<typeof setInterval> | null = null

export function useSecurityRun() {
  const state = useState('admin-security-run', initialSecurityRunState)

  const running = computed(() => state.value.running)
  const provider = computed(() => state.value.provider)
  const cases = computed(() => state.value.cases)
  const stopped = computed(() => state.value.stopped)
  const runError = computed(() => state.value.error)
  const totalCases = computed(() => state.value.totalCases)
  const model = computed(() => state.value.model)
  const startedAt = computed(() => state.value.startedAt)
  const durationMs = computed(() => state.value.durationMs)
  const runShield = computed(() => state.value.runShield)
  const elapsedMs = computed(() => {
    if (state.value.durationMs !== null) return state.value.durationMs
    if (state.value.requestedAt === 0) return 0
    return Math.max(0, state.value.now - state.value.requestedAt)
  })

  // Whether to offer turning the VerifyShield back on, given the setting as it stands now.
  function offersShieldOn(shieldOn: boolean | undefined): boolean {
    return offersShieldBackOn(state.value, shieldOn)
  }

  function dispatch(action: SecurityRunAction) {
    state.value = reduceSecurityRun(state.value, action)
  }

  async function startRun() {
    if (state.value.running) return
    dispatch({ type: 'start', at: Date.now() })
    ticker = setInterval(() => dispatch({ type: 'tick', at: Date.now() }), 500)

    const abort = new AbortController()
    controller = abort
    try {
      const response = await fetch('/api/admin/security-run', { method: 'POST', signal: abort.signal })
      if (!response.ok) {
        dispatch({ type: 'finish', error: startErrorMessage(response.status) })
        return
      }
      if (!response.body) {
        dispatch({ type: 'finish', error: 'The run could not start.' })
        return
      }
      await readEvents(response.body)
    }
    catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        dispatch({ type: 'finish', error: 'The run stopped before it finished.' })
      }
    }
    finally {
      // A cancelled run can be replaced before its fetch unwinds; only the run
      // that still owns the controller clears it or marks the state finished.
      if (controller !== abort) return
      if (ticker !== null) {
        clearInterval(ticker)
        ticker = null
      }
      controller = null
      dispatch({ type: 'finish' })
    }
  }

  async function readEvents(body: ReadableStream<Uint8Array>) {
    const reader = body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        const event = JSON.parse(buffer.slice(0, newline)) as InjectionRunEvent
        dispatch({ type: 'event', event, at: Date.now() })
        buffer = buffer.slice(newline + 1)
        newline = buffer.indexOf('\n')
      }
    }
  }

  function cancelRun() {
    if (!state.value.running) return
    dispatch({ type: 'cancel' })
    controller?.abort()
    if (ticker !== null) {
      clearInterval(ticker)
      ticker = null
    }
  }

  return {
    running,
    provider,
    cases,
    stopped,
    runError,
    totalCases,
    model,
    startedAt,
    durationMs,
    runShield,
    elapsedMs,
    offersShieldOn,
    startRun,
    cancelRun,
  }
}

function startErrorMessage(status: number): string {
  if (status === 409) return 'A security run is already in progress.'
  if (status === 403) return 'This page is for the administrator.'
  if (status === 500) return 'The injection suite is invalid, so the run could not start.'
  return 'The run could not start.'
}
