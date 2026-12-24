import type { SecurityMetrics } from '../../shared/injection-suite'
import { requireProductOwner } from '../admin/administrator'
import type { CyberTestRecordStore } from '../storage/cyber-test-record-store'
import { buildSecurityMetrics } from './security-metrics'

export const securityMetricsWindowDays = 30
export const securityMetricsLimit = 20

export interface SecurityMetricsRequest {
  email: string | null
  adminEmails: string
  store: CyberTestRecordStore
  now: number
}

// The administrator check, then the history figures the page shows, built from
// the complete runs stored in the last thirty days.
export async function handleMetricsRequest(request: SecurityMetricsRequest): Promise<SecurityMetrics> {
  requireProductOwner(request)
  const since = request.now - securityMetricsWindowDays * 86_400_000
  const records = await request.store.recentComplete(since, securityMetricsLimit)
  return buildSecurityMetrics(records, since, securityMetricsLimit)
}
