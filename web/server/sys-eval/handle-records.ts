import { isEvalSectionId, type EvalRecordDetail, type EvalRecordListItem } from '../../shared/sys-eval'
import { requireProductOwner } from '../admin/administrator'
import { RequestError } from '../request-error'
import type { EvalRecordStore } from '../storage/sys-eval-record-store'
import { InvalidRunError } from './run-rules'

export class EvalRecordNotFoundError extends RequestError {
  readonly statusCode = 404

  constructor() {
    super('Evaluation record not found')
    this.name = 'EvalRecordNotFoundError'
  }
}

export interface EvalRecordsRequest {
  email: string | null
  adminEmails: string
  store: EvalRecordStore
}

export async function handleEvalRecordsRequest(request: EvalRecordsRequest, section: unknown): Promise<{ records: EvalRecordListItem[] }> {
  requireProductOwner(request)
  if (!isEvalSectionId(section)) throw new InvalidRunError('Unknown section.')
  return { records: await request.store.list(section) }
}

export async function handleEvalRecordRequest(request: EvalRecordsRequest, id: number): Promise<EvalRecordDetail> {
  requireProductOwner(request)
  const stored = isRecordId(id) ? await request.store.read(id) : null
  if (!stored) throw new EvalRecordNotFoundError()
  return stored
}

export async function handleDeleteEvalRecordRequest(request: EvalRecordsRequest, id: number): Promise<{ deleted: true }> {
  requireProductOwner(request)
  if (!isRecordId(id) || !(await request.store.remove(id))) throw new EvalRecordNotFoundError()
  return { deleted: true }
}

function isRecordId(id: number): boolean {
  return Number.isInteger(id) && id > 0
}
