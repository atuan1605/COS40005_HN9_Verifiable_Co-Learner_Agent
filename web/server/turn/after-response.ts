import type { ServerResponse } from 'node:http'

// The Teacher reply has already been stored when this work is registered.
export function afterResponse(response: ServerResponse, work: () => Promise<void>): Promise<void> {
  return new Promise<void>((resolve) => {
    function complete() {
      response.off('finish', complete)
      response.off('close', complete)
      resolve()
    }
    if (response.writableFinished || response.destroyed) complete()
    else {
      response.once('finish', complete)
      response.once('close', complete)
    }
  }).then(work)
}
