import type { H3Event } from 'h3'

// Sends a run's events as NDJSON. A client that goes away aborts the run, which stops scheduling;
// the generator's finally then saves what finished and releases the run guard.
export function ndjsonStream(event: H3Event, events: AsyncGenerator<unknown>, controller: AbortController) {
  setResponseHeader(event, 'content-type', 'application/x-ndjson; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-cache, no-transform')
  setResponseHeader(event, 'x-accel-buffering', 'no')
  const encoder = new TextEncoder()
  return sendStream(event, new ReadableStream<Uint8Array>({
    async pull(streamController) {
      try {
        const next = await events.next()
        if (next.done) {
          streamController.close()
          return
        }
        streamController.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`))
      }
      catch (error) {
        streamController.error(error)
      }
    },
    cancel() {
      controller.abort()
      void events.return(undefined)
    },
  }))
}
