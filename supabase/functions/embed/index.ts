// Turns texts into gte-small vectors (384 dimensions, English) for indexing the Extra Materials
// and for searching them. Only the server calls it, with the secret key on the apikey header.
// The caller is web/server/passage-search/embed.ts.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { withSupabase } from 'npm:@supabase/server@1'

const model = new Supabase.ai.Session('gte-small')
// Small, to stay inside one request's compute limits.
const maximumTexts = 4

export default {
  fetch: withSupabase({ auth: 'secret' }, async (request) => {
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
  }),
}
