import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { ingestDocuments, ragDirectory } from '../server/passage-search'

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  const directory = ragDirectory()
  const manifestPath = process.argv[2] ? resolve(process.argv[2]) : resolve(directory, 'manifest.json')
  const url = process.env.NUXT_PUBLIC_SUPABASE_URL
  const key = process.env.NUXT_SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error('Set NUXT_PUBLIC_SUPABASE_URL and NUXT_SUPABASE_SECRET_KEY for the target Supabase project.')
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const results = await ingestDocuments({
    manifestPath,
    // A second argument names the folder the manifest's files are in.
    ...(process.argv[3] ? { documentsDirectory: resolve(process.argv[3]) } : {}),
    dataDirectory: directory,
    async writeRecord(record) {
      const { error } = await supabase.from('supplementary_documents').upsert({
        course_id: record.courseId,
        document_id: record.id,
        title: record.title,
        authors: record.authors,
        status: record.status,
        passage_count: record.passageCount,
      }, { onConflict: 'course_id,document_id' })
      if (error) throw new Error(error.message)
    },
  })
  for (const { record, error } of results) {
    const label = record.courseId + '/' + record.id
    if (error) {
      console.error(label + ': ' + error)
      process.exitCode = 1
    }
    else console.log(label + ': ' + record.passageCount + ' passages')
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
