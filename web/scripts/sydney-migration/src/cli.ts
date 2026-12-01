// Read-only parity check between the Ireland project and the Sydney copy.
// Run from web/scripts/sydney-migration, beside the other one-off scripts:
//
//   node --experimental-strip-types src/cli.ts check
//   node --experimental-strip-types src/cli.ts snapshot --out freeze.json
//   node --experimental-strip-types src/cli.ts compare --snapshot freeze.json
//
// Credentials come from ~/.colearner-migration.env (override with --env):
//   SOURCE_DB_URL, DEST_DB_URL, SOURCE_SECRET_KEY, DEST_SECRET_KEY,
//   SUPABASE_ACCESS_TOKEN
// A connection string with no database password uses the Management API and
// that access token. Optional SOURCE_URL and DEST_URL override the project URL derived from the
// connection string. The values are never printed.

import { stat } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { defaultEnvPath, envFileIsPrivate, loadMigrationEnv } from './env.ts'
import { openProject } from './postgres.ts'
import { checkParity, compareSnapshots, takeSnapshot } from './parity.ts'
import { formatDrift, formatReport } from './report.ts'
import { readSnapshot, writeSnapshot } from './snapshot-file.ts'

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: {
    env: { type: 'string', default: defaultEnvPath },
    json: { type: 'boolean', default: false },
    out: { type: 'string' },
    snapshot: { type: 'string' },
  },
  allowPositionals: true,
})

main().catch(error => {
  const message = error instanceof Error ? error.message : 'The parity check failed.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 2
})

async function main(): Promise<void> {
  const command = positionals[0]
  if (command !== 'check' && command !== 'snapshot' && command !== 'compare') {
    throw new Error('Use check, snapshot, or compare.')
  }
  const envPath = values.env
  const info = await stat(envPath).catch(error => {
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
    if (code === 'ENOENT') throw new Error(`The migration env file is missing: ${envPath}`)
    throw new Error('The migration env file cannot be read.')
  })
  if (!envFileIsPrivate(info.mode)) {
    process.stderr.write('The migration env file is readable by users other than its owner.\n')
  }
  const env = await loadMigrationEnv(envPath)
  if (command === 'check') {
    const source = await openProject({
      connectionString: env.sourceDbUrl,
      secretKey: env.sourceSecretKey,
      accessToken: env.accessToken,
      supabaseUrl: env.sourceUrl,
      secrets: env.secrets,
    })
    const destination = await openProject({
      connectionString: env.destDbUrl,
      secretKey: env.destSecretKey,
      accessToken: env.accessToken,
      supabaseUrl: env.destUrl,
      secrets: env.secrets,
    }).catch(async error => {
      await source.close()
      throw error
    })
    try {
      const before = await takeSnapshot(source)
      const report = await checkParity(source, destination)
      const after = await takeSnapshot(source)
      const drift = compareSnapshots(before, after)
      if (values.json) {
        process.stdout.write(`${JSON.stringify({ ...report, sourceUnchanged: drift.equal, sourceDrift: drift.differences }, null, 2)}\n`)
      } else {
        process.stdout.write(formatReport(report, drift))
      }
      process.exitCode = report.equal && drift.equal ? 0 : 1
    } finally {
      await source.close()
      await destination.close()
    }
    return
  }

  const source = await openProject({
    connectionString: env.sourceDbUrl,
    secretKey: env.sourceSecretKey,
    accessToken: env.accessToken,
    supabaseUrl: env.sourceUrl,
    secrets: env.secrets,
  })
  try {
    if (command === 'snapshot') {
      if (!values.out) throw new Error('Pass --out for the snapshot file.')
      await writeSnapshot(values.out, await takeSnapshot(source))
      process.stdout.write('Wrote the freeze snapshot.\n')
      return
    }
    if (!values.snapshot) throw new Error('Pass --snapshot for the earlier freeze snapshot.')
    const drift = compareSnapshots(await readSnapshot(values.snapshot), await takeSnapshot(source))
    process.stdout.write(values.json ? `${JSON.stringify(drift, null, 2)}\n` : formatDrift(drift))
    process.exitCode = drift.equal ? 0 : 1
  } finally {
    await source.close()
  }
}
