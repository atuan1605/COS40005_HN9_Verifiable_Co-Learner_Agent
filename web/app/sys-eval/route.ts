// The SysEval page's address: which section, view, saved run and filter it shows. Unknown values
// fall back to Security, Run and All. The page number is not in the address.

import { sysEvalSectionIds } from '#shared/sys-eval'
import type { SysEvalSectionId } from '#shared/sys-eval'
import { isCaseFilter } from './case-log'
import type { CaseFilter } from './case-log'

export type SysEvalTab = 'run' | 'past' | 'metrics'

export interface SysEvalRoute {
  section: SysEvalSectionId
  tab: SysEvalTab
  record: number | null
  filter: CaseFilter
}

type Query = Record<string, unknown>

function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value
}

function recordId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

export function readSysEvalRoute(query: Query): SysEvalRoute {
  const section = sysEvalSectionIds.find(id => id === first(query.section)) ?? 'security'
  const record = recordId(first(query.record))
  const asked = first(query.tab)
  // A record in the address opens Past results, so a hand-typed link works.
  const tab: SysEvalTab = record !== null
    ? 'past'
    : asked === 'past' || (asked === 'metrics' && section === 'security') ? asked : 'run'
  const filter = first(query.filter)
  return { section, tab, record, filter: isCaseFilter(filter) ? filter : 'all' }
}

// The query for a place on the page; whatever is not named takes its fallback.
export function sysEvalQuery(place: Partial<SysEvalRoute> & { section: SysEvalSectionId }): Record<string, string> {
  const query: Record<string, string> = { section: place.section }
  if (place.tab && place.tab !== 'run') query.tab = place.tab
  if (place.record) query.record = String(place.record)
  if (place.filter && place.filter !== 'all') query.filter = place.filter
  return query
}

// /admin/security became the Security section, so a link to a tab or record still opens it.
export function securityRedirectQuery<T extends Query>(query: T): T & { section: 'security' } {
  return { ...query, section: 'security' }
}
