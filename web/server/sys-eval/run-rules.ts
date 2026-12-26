// What every run request shares, Security's included: one run at a time and a checked selection.
import type { RunSelection } from '../../shared/sys-eval'
import { RequestError } from '../request-error'

export class RunInProgressError extends RequestError {
  readonly statusCode = 409

  constructor() {
    super('Another evaluation run is already in progress.')
    this.name = 'RunInProgressError'
  }
}

export class InvalidRunError extends RequestError {
  readonly statusCode = 400

  constructor(message: string) {
    super(message)
    this.name = 'InvalidRunError'
  }
}

export interface RunGuard {
  begin: () => boolean
  end: () => void
}

export function createRunGuard(): RunGuard {
  let active = false
  return {
    begin() {
      if (active) return false
      active = true
      return true
    },
    end() {
      active = false
    },
  }
}

// One run streams at a time on this server instance, over all sections. The page also disables
// Run while its stream is open; this refuses a second tab or client.
export const evalRunGuard = createRunGuard()

// The chosen cases and the record they come from, refused when either is unknown.
export async function parseSelection(
  body: unknown,
  knownIds: readonly string[],
  rerunExists: (id: number) => Promise<boolean>,
): Promise<RunSelection> {
  const { caseIds, rerunOf } = (body ?? {}) as { caseIds?: unknown, rerunOf?: unknown }
  if (caseIds === undefined) {
    if (rerunOf !== undefined) throw new InvalidRunError('A rerun names the cases it runs.')
    return {}
  }
  if (!Array.isArray(caseIds) || caseIds.length === 0 || !caseIds.every(id => typeof id === 'string' && knownIds.includes(id))) {
    throw new InvalidRunError('Unknown case.')
  }
  if (rerunOf === undefined) return { caseIds }
  if (typeof rerunOf !== 'number' || !Number.isInteger(rerunOf) || rerunOf <= 0 || !(await rerunExists(rerunOf))) {
    throw new InvalidRunError('Unknown record to rerun.')
  }
  return { caseIds, rerunOf }
}
