import { sysEvalSectionIds } from '#shared/sys-eval'
import type { RunSelection, SysEvalSectionId } from '#shared/sys-eval'
import { initialRunState, reduceRun, runRequest, startErrorMessage } from '~/sys-eval/run-state'
import type { RunAction, RunEvent, RunState } from '~/sys-eval/run-state'

// One run at a time over all sections. Its fetch and timer outlive the page, so they sit in module
// scope rather than in useState, which must stay serializable.
let controller: AbortController | null = null
let ticker: ReturnType<typeof setInterval> | null = null

function stopTicker() {
  if (ticker !== null) clearInterval(ticker)
  ticker = null
}

export function useSysEvalRuns() {
  const runs = useState('admin-sys-eval-runs', () => Object.fromEntries(
    sysEvalSectionIds.map(id => [id, initialRunState()]),
  ) as Record<SysEvalSectionId, RunState>)

  // The section whose stream is open, if any.
  const busySection = computed(() => sysEvalSectionIds.find(id => runs.value[id].open) ?? null)
  const running = computed(() => sysEvalSectionIds.some(id => runs.value[id].running))

  function dispatch(section: SysEvalSectionId, action: RunAction) {
    runs.value[section] = reduceRun(runs.value[section], action)
  }

  async function startRun(section: SysEvalSectionId, selection?: RunSelection) {
    if (busySection.value) return
    dispatch(section, { type: 'start', at: Date.now(), rerunOf: selection?.rerunOf })
    stopTicker()
    ticker = setInterval(() => dispatch(section, { type: 'tick', at: Date.now() }), 500)

    const abort = new AbortController()
    controller = abort
    try {
      const { url, init } = runRequest(section, selection)
      const response = await fetch(url, { ...init, signal: abort.signal })
      if (!response.ok) {
        dispatch(section, { type: 'finish', error: startErrorMessage(section, response.status) })
        return
      }
      if (!response.body) {
        dispatch(section, { type: 'finish', error: 'The run could not start.' })
        return
      }
      await readEvents(section, response.body)
    }
    catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        dispatch(section, { type: 'finish', error: 'The run stopped before it finished.' })
      }
    }
    finally {
      // A cancelled run can be replaced before its fetch unwinds; only the run
      // that still owns the controller clears it or marks the state finished.
      if (controller === abort) {
        stopTicker()
        controller = null
        dispatch(section, { type: 'finish' })
      }
    }
  }

  async function readEvents(section: SysEvalSectionId, body: ReadableStream<Uint8Array>) {
    const reader = body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        const event = JSON.parse(buffer.slice(0, newline)) as RunEvent
        dispatch(section, { type: 'event', event, at: Date.now() })
        buffer = buffer.slice(newline + 1)
        newline = buffer.indexOf('\n')
      }
    }
  }

  function cancelRun(section: SysEvalSectionId) {
    if (!runs.value[section].running) return
    dispatch(section, { type: 'cancel' })
    controller?.abort()
    controller = null
    stopTicker()
  }

  return { runs, running, busySection, startRun, cancelRun }
}
