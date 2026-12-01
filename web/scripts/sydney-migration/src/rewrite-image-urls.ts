// After an exact parity check, rewrite course image URLs on Sydney only.
// The published spec and the unpublished draft are the two places a public
// image URL is stored. Ireland is not opened.
//
//   npm run rewrite-image-urls

import { parseArgs } from 'node:util'
import { parseDirectDatabase } from './database-url.ts'
import { defaultEnvPath, loadMigrationEnv, redact } from './env.ts'
import { irelandHost, sydneyHost, sydneyProjectRef } from './projects.ts'
import { openSession } from './session.ts'

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: { env: { type: 'string', default: defaultEnvPath } },
})

main().catch(error => {
  const message = error instanceof Error ? error.message : 'The image URL rewrite failed.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
})

async function main(): Promise<void> {
  const env = await loadMigrationEnv(values.env)
  const destination = parseDirectDatabase(env.destDbUrl, sydneyProjectRef, 'DEST_DB_URL')
  const client = await openSession(destination, { readOnly: false, applicationName: 'sydney-image-urls', secrets: env.secrets })
  try {
    await client.query('begin')
    const updated = await client.query(`
      update public.courses
      set spec = replace(spec::text, $1, $2)::jsonb,
          draft = case
            when draft is null then null
            else replace(draft::text, $1, $2)::jsonb
          end
      where strpos(spec::text, $1) > 0
         or strpos(coalesce(draft::text, ''), $1) > 0
    `, [irelandHost, sydneyHost])
    const left = await client.query(`
      select count(*)::int as n
      from public.courses
      where strpos(spec::text, $1) > 0
         or strpos(coalesce(draft::text, ''), $1) > 0
    `, [irelandHost])
    const remaining = Number(left.rows[0]?.n)
    if (remaining !== 0) {
      await client.query('rollback')
      throw new Error('The Ireland host is still in a course row. The rewrite was rolled back.')
    }
    await client.query('commit')
    process.stdout.write(`Rewrote image URLs on ${updated.rowCount ?? 0} course rows.\n`)
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw new Error(redact(error instanceof Error ? error.message : 'The image URL rewrite failed.', env.secrets))
  } finally {
    await client.end().catch(() => undefined)
  }
}
