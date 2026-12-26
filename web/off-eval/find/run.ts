// The search quality of Find, measured with the deployed `embed` function. Run from web/ with
// `pnpm off-eval:find`. It reads the demo course's Extra Materials from public/, ranks them in
// memory and writes nothing to the database. It is not part of `pnpm off-eval` or the Check.
// See off-eval/README.md.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultResearchConfig } from '../../server/agents'
import { createEdgeEmbed, readSections, splitPassages } from '../../server/passage-search'
import type { ExtraMaterial } from '../../shared/turn'
import { findQuestions } from '../../server/sys-eval'
import { measureFindQuality, renderFindQuality, type FindDocument } from './score'

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  const url = process.env.NUXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.NUXT_SUPABASE_SECRET_KEY
  if (!url || !secretKey) throw new Error('Set NUXT_PUBLIC_SUPABASE_URL and NUXT_SUPABASE_SECRET_KEY for the project with the embed function.')

  const spec = JSON.parse(readFileSync('course-specs/intro-python.json', 'utf8')) as { extraMaterials: ExtraMaterial[] }
  const documents: FindDocument[] = []
  for (const file of spec.extraMaterials) {
    const sections = await readSections(join('public', file.url), file.title)
    documents.push({ ...file, passages: sections.flatMap(splitPassages) })
  }

  const around = [-0.04, -0.03, -0.02, -0.01, 0, 0.01, 0.02, 0.03, 0.04]
  const thresholds = around.map(step => Number((defaultResearchConfig.threshold + step).toFixed(2)))
  const report = await measureFindQuality({
    documents,
    questions: findQuestions,
    embed: createEdgeEmbed({ url, secretKey }),
    thresholds,
  })
  console.log(renderFindQuality(report, defaultResearchConfig.threshold))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
