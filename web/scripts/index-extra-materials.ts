// Indexes the Extra Materials of every published course, for files that were not published
// through the Course editor. Files already indexed are skipped.
// Run: pnpm extra-materials:index
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { createExtraMaterialReader, createSupabasePassageSearch, indexExtraMaterials } from '../server/passage-search'
import type { ExtraMaterial } from '../shared/turn'

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  const url = process.env.NUXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.NUXT_SUPABASE_SECRET_KEY
  if (!url || !secretKey) throw new Error('Set NUXT_PUBLIC_SUPABASE_URL and NUXT_SUPABASE_SECRET_KEY for the target Supabase project.')
  const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const courses = await supabase.from('courses').select('id, spec')
  if (courses.error) throw new Error(courses.error.message)
  const index = createSupabasePassageSearch({ url, secretKey })
  const reader = createExtraMaterialReader({
    supabaseUrl: url,
    readBundled: name => readFile(resolve('public/extra-materials', name)),
  })
  for (const course of courses.data as { id: string, spec: { extraMaterials?: ExtraMaterial[] } | null }[]) {
    if (!course.spec) continue
    const results = await indexExtraMaterials({ courseId: course.id, files: course.spec.extraMaterials ?? [], index, readFile: reader })
    for (const { file, error } of results) {
      if (error) {
        console.error(`${course.id}: ${file.title}: ${error}`)
        process.exitCode = 1
      }
      else console.log(`${course.id}: ${file.title}: indexed`)
    }
    if (!results.length) console.log(`${course.id}: nothing to index`)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
