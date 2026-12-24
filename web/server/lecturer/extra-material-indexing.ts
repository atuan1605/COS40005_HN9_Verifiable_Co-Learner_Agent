import { waitUntil } from '@vercel/functions'
import type { H3Event } from 'h3'
import { createExtraMaterialReader, createSupabasePassageSearch } from '../passage-search'
import { afterResponse } from '../turn/after-response'
import type { ExtraMaterialIndexing } from './handle-lecturer'

// The server's indexing of the Extra Materials, for the routes that publish and retry.
export function extraMaterialIndexing(event: H3Event, connection: { url: string, secretKey: string }): ExtraMaterialIndexing {
  return {
    index: createSupabasePassageSearch(connection),
    readFile: createExtraMaterialReader({
      supabaseUrl: connection.url,
      readBundled: name => useStorage('assets:extra-materials').getItemRaw<Uint8Array>(name),
    }),
    defer(work) {
      waitUntil(afterResponse(event.node.res, work).catch(() => {
        console.error('Could not finish indexing the Extra Materials.')
      }))
    },
  }
}
