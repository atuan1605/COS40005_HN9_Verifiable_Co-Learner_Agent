import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite-pgvector'
import { inject } from 'vitest'

let empty: Blob | undefined

// A new, empty Postgres. It starts from the data directory global-setup.ts made once, which
// skips initdb: by far the slowest part of a migration test. pgvector is registered so a
// migration can create the vector extension, as on Supabase.
export function emptyDatabase(): PGlite {
  empty ??= new Blob([readFileSync(inject('emptyDatabase'))])
  return new PGlite({ loadDataDir: empty, extensions: { vector } })
}
