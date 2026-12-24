import { createClient } from '@supabase/supabase-js'
import { createEdgeEmbed } from './embed'
import { identifyPassages } from './passages'
import type { Embed, ExtraMaterialIndex, ExtraMaterialRecord } from './types'

interface MatchRow {
  id: string
  url: string
  title: string
  course_id: string
  section: string
  page: number | null
  text: string
  score: number
}

// The index of the Extra Materials in the shared database. A document's id is the url of its file
// in the published course spec; search returns only files listed there, under the title the spec
// gives. Extra Materials are open to the whole course, so an access scope is not applied.
export function createSupabasePassageSearch(options: {
  url: string
  secretKey: string
  embed?: Embed
  fetch?: typeof fetch
}): ExtraMaterialIndex {
  const supabase = createClient(options.url, options.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(options.fetch ? { global: { fetch: options.fetch } } : {}),
  })
  const embed: Embed = options.embed ?? createEdgeEmbed(options)

  return {
    async files(courseId) {
      const listed = await supabase.from('extra_material_files').select('url, title, status, error').eq('course_id', courseId)
      if (listed.error) throw new Error(listed.error.message)
      return listed.data as ExtraMaterialRecord[]
    },
    async recordFailure(document, reason) {
      await this.indexDocument(document, [])
      const recorded = await supabase.from('extra_material_files').upsert({
        course_id: document.courseId, url: document.id, title: document.title, status: 'failed', passage_count: 0, error: reason,
      }, { onConflict: 'course_id,url' })
      if (recorded.error) throw new Error(recorded.error.message)
    },
    async indexDocument(document, passages) {
      if (!passages.length) {
        // Its passages go with it.
        const removed = await supabase.from('extra_material_files').delete()
          .eq('course_id', document.courseId).eq('url', document.id)
        if (removed.error) throw new Error(removed.error.message)
        return
      }
      const identified = identifyPassages(document, passages)
      const vectors = await embed(identified.map(passage => passage.text), 'passage')
      const replaced = await supabase.rpc('replace_extra_material_passages', {
        p_course_id: document.courseId,
        p_url: document.id,
        p_title: document.title,
        p_passages: identified.map((passage, position) => ({
          id: passage.id, section: passage.section, page: passage.page, text: passage.text, embedding: vectors[position],
        })),
      })
      if (replaced.error) throw new Error(replaced.error.message)
    },
    async search(courseId, query, limit) {
      if (!Number.isSafeInteger(limit) || limit <= 0 || !query.trim()) return []
      const [vector] = await embed([query], 'query')
      const matched = await supabase.rpc('match_extra_material_passages', {
        p_course_id: courseId, p_embedding: JSON.stringify(vector), p_limit: limit,
      })
      if (matched.error) throw new Error(matched.error.message)
      return (matched.data as MatchRow[]).map(row => ({
        id: row.id,
        documentId: row.url,
        documentTitle: row.title,
        courseId: row.course_id,
        section: row.section,
        page: row.page,
        text: row.text,
        score: row.score,
      }))
    },
  }
}
