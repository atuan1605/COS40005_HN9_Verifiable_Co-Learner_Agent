import { isAbsolute, relative, resolve } from 'node:path'

// Dumps hold emails and password hashes. They stay outside the repository.
export function assertDumpOutsideRepository(dumpDir: string, repoRoot: string): string {
  const dump = resolve(dumpDir)
  const repo = resolve(repoRoot)
  const fromRepo = relative(repo, dump)
  if (fromRepo === '' || (!fromRepo.startsWith('..') && !isAbsolute(fromRepo))) {
    throw new Error('The dump directory must stay outside the repository. Dumps hold emails and password hashes.')
  }
  return dump
}
