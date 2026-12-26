// The one runner of every section: a few cases at a time, a time budget for the whole run, one for
// each case, and cancel. A case that throws or takes too long is answered by `onError`, and the run
// goes on.

// How long a run may keep scheduling cases before it closes with what it has. The Vercel
// function's 300-second limit sits above this and the case limit together.
export const evalRunBudgetMs = 4 * 60_000
export const evalCaseTimeoutMs = 45_000
const defaultConcurrency = 3

export interface RunLimits {
  concurrency?: number
  budgetMs?: number
  caseTimeoutMs?: number
  signal?: AbortSignal
}

export class CaseTimeoutError extends Error {
  constructor(milliseconds: number) {
    super(`The case took longer than ${Math.round(milliseconds / 1000)} seconds.`)
    this.name = 'CaseTimeoutError'
  }
}

// Yields each result as it lands, then answers how the run stopped.
export async function* runCases<Case, Result>(
  cases: readonly Case[],
  run: (entry: Case) => Promise<Result>,
  { onError, ...limits }: RunLimits & { onError: (entry: Case, error: unknown) => Result },
): AsyncGenerator<Result, 'complete' | 'budget' | 'cancelled'> {
  const concurrency = Math.max(1, limits.concurrency ?? defaultConcurrency)
  const budgetMs = limits.budgetMs ?? evalRunBudgetMs
  const caseTimeoutMs = limits.caseTimeoutMs ?? evalCaseTimeoutMs
  const signal = limits.signal
  const startedAt = Date.now()

  let next = 0
  let active = 0
  let budgetHit = false
  const finished: Result[] = []
  let wake: (() => void) | null = null
  function notify() {
    const waiting = wake
    wake = null
    waiting?.()
  }
  signal?.addEventListener('abort', notify)

  async function begin(entry: Case) {
    active += 1
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new CaseTimeoutError(caseTimeoutMs)), caseTimeoutMs)
    })
    try {
      finished.push(await Promise.race([run(entry), timeout]))
    }
    catch (error) {
      finished.push(onError(entry, error))
    }
    finally {
      clearTimeout(timer)
      active -= 1
      notify()
    }
  }

  try {
    while (next < cases.length || active > 0 || finished.length > 0) {
      // A cancelled run stops scheduling.
      if (signal?.aborted) return 'cancelled'
      if (finished.length > 0) {
        yield finished.shift()!
        continue
      }
      if (next < cases.length && Date.now() - startedAt >= budgetMs) budgetHit = true
      while (!budgetHit && active < concurrency && next < cases.length) {
        void begin(cases[next++]!)
        if (signal?.aborted) return 'cancelled'
      }
      if (active === 0 && finished.length === 0) break
      if (finished.length === 0) await new Promise<void>((resolve) => { wake = resolve })
    }
    return signal?.aborted ? 'cancelled' : budgetHit ? 'budget' : 'complete'
  }
  finally {
    signal?.removeEventListener('abort', notify)
  }
}
