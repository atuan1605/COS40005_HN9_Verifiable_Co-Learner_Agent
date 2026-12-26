import { isEvalSectionId, type EvalSetView } from '../../shared/sys-eval'
import { requireProductOwner } from '../admin/administrator'
import type { EvalRecordStore } from '../storage/sys-eval-record-store'
import { InvalidRunError } from './run-rules'
import { evalSections } from './sections'

export interface EvalSetRequest {
  email: string | null
  adminEmails: string
  section: unknown
  records: EvalRecordStore
}

export async function handleEvalSetRequest(request: EvalSetRequest): Promise<EvalSetView> {
  requireProductOwner(request)
  const { section } = request
  if (!isEvalSectionId(section)) throw new InvalidRunError('Unknown section.')
  const { version, cases } = evalSections[section]
  // Newest first, so the first complete run of the whole set is the usual cost.
  const usual = (await request.records.list(section)).find(record => record.stopped === 'complete' && !record.isRerun)
  return {
    section,
    version,
    cases: cases.map(({ id, title, prompt }) => ({ id, title, prompt })),
    usualTokens: usual?.tokens ?? null,
  }
}
