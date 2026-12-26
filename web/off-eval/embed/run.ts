// Checks the deployed `embed` Edge Function. Run from web/ with `pnpm off-eval:embed`. It writes
// nothing to the database. It is not part of `pnpm off-eval` or the Check.
// See off-eval/README.md.
import { existsSync } from 'node:fs'
import { createEdgeEmbed } from '../../server/passage-search'
import { queryLatency, renderCheck, runEmbedChecks } from '../../server/sys-eval'

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  const url = process.env.NUXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.NUXT_SUPABASE_SECRET_KEY
  if (!url || !secretKey) throw new Error('Set NUXT_PUBLIC_SUPABASE_URL and NUXT_SUPABASE_SECRET_KEY for the project with the embed function.')

  const embed = createEdgeEmbed({ url, secretKey })
  const results = await runEmbedChecks(embed, { url, secretKey })
  for (const result of results) console.log(renderCheck(result))
  const failed = results.filter(result => !result.passed).length
  // Without an accepted key there is no query to time.
  if (results[0]!.passed) console.log(`Latency of one query: ${Math.round(await queryLatency(embed))} ms (median of 5).`)
  console.log(`${results.length - failed}/${results.length} checks passed.`)
  if (failed) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
