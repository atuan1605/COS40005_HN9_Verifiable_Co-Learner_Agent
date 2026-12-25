import type { Embed } from './types'

// The server's only way to turn text into vectors: the `embed` Edge Function, which runs
// gte-small (supabase/functions/embed). Indexing and queries use the same model.

export const embeddingDimensions = 384
// The function's limit on texts per request.
const batch = 4
const timeoutMs = 30_000

export function createEdgeEmbed({ url, secretKey, fetch: send = fetch }: {
  url: string
  secretKey: string
  fetch?: typeof fetch
}): Embed {
  return async (texts) => {
    const vectors: number[][] = []
    for (let offset = 0; offset < texts.length; offset += batch) {
      const sent = texts.slice(offset, offset + batch)
      const response = await send(new URL('/functions/v1/embed', url), {
        method: 'POST',
        // A secret key is not a JWT: it goes in apikey, never in Authorization.
        headers: { 'apikey': secretKey, 'content-type': 'application/json' },
        body: JSON.stringify({ texts: sent }),
        signal: AbortSignal.timeout(timeoutMs),
      })
      // 401 means the key, not the texts: a legacy service_role key is refused.
      if (response.status === 401) throw new Error('The embed function answered 401: it refused the key. NUXT_SUPABASE_SECRET_KEY must be an sb_secret_ key.')
      if (!response.ok) throw new Error(`The embed function answered ${response.status}.`)
      const { embeddings } = await response.json() as { embeddings?: unknown }
      if (!Array.isArray(embeddings) || embeddings.length !== sent.length || !embeddings.every(isVector)) {
        throw new Error('The embed function returned invalid vectors.')
      }
      vectors.push(...embeddings)
    }
    return vectors
  }
}

function isVector(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === embeddingDimensions && value.every(Number.isFinite)
}
