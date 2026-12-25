// Turns texts into gte-small vectors (384 dimensions, English) for indexing the Extra Materials
// and for searching them. Only the server calls it, with the secret key on the apikey header.
// The caller is web/server/passage-search/embed.ts.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { withSupabase } from 'npm:@supabase/server@1'

const model = new Supabase.ai.Session('gte-small')
// Small, to stay inside one request's compute limits.
const maximumTexts = 4

async function embed(request: Request): Promise<Response> {
  if (request.method !== 'POST') return Response.json({ error: 'Use POST.' }, { status: 405 })
  const texts = (await request.json().catch(() => null))?.texts
  if (!Array.isArray(texts) || !texts.length || texts.length > maximumTexts
    || !texts.every(text => typeof text === 'string' && text.trim())) {
    return Response.json({ error: `Send 1 to ${maximumTexts} texts.` }, { status: 400 })
  }
  const embeddings = []
  // One at a time: the session runs one input per call.
  for (const text of texts) embeddings.push(await model.run(text, { mean_pool: true, normalize: true }))
  return Response.json({ embeddings })
}

const withSecretKey = withSupabase({ auth: 'secret' }, embed)
// Temporary: the deployed server still sends the project's legacy service_role key. Remove this
// once NUXT_SUPABASE_SECRET_KEY in Vercel is an sb_secret_ key.
const legacyKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

export default {
  fetch: (request: Request) => legacyKey && request.headers.get('apikey') === legacyKey
    ? embed(request)
    : withSecretKey(request),
}
