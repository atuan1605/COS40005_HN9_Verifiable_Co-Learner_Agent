// Runs a promise against a deadline, aborting it on timeout. Shared by the Co-learner's model call and
// the turn's diagnostic activity write and the Teacher's adaptive research phase.
export type BoundedResult<T> = { status: 'ok', value: T } | { status: 'timeout' } | { status: 'failed' }

export async function callWithin<T>(milliseconds: number, run: (signal: AbortSignal) => Promise<T>): Promise<BoundedResult<T>> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      new Promise<BoundedResult<T>>((resolve) => {
        timer = setTimeout(() => {
          resolve({ status: 'timeout' })
          controller.abort()
        }, milliseconds)
      }),
      Promise.resolve().then(() => run(controller.signal)).then(value => ({ status: 'ok', value }) as const),
    ])
  }
  catch {
    return { status: 'failed' }
  }
  finally {
    clearTimeout(timer)
  }
}
