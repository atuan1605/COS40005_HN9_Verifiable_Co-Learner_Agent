import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import type { TestProject } from 'vitest/node'

// Runs initdb once for the whole test run; see database.ts.
export default async function setup(project: TestProject) {
  const directory = await mkdtemp(join(tmpdir(), 'pglite-'))
  const file = join(directory, 'empty.tar')
  const database = new PGlite()
  await database.waitReady
  await writeFile(file, new Uint8Array(await (await database.dumpDataDir('none')).arrayBuffer()))
  await database.close()
  project.provide('emptyDatabase', file)
  return () => rm(directory, { recursive: true, force: true })
}

declare module 'vitest' {
  export interface ProvidedContext {
    emptyDatabase: string
  }
}
