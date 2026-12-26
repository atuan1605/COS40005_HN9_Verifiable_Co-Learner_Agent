import { describe, expect, it } from 'vitest'
import { readSysEvalRoute, securityRedirectQuery, sysEvalQuery } from '../../app/sys-eval/route'

describe('reading the SysEval address', () => {
  it('falls back to the Security section, Run and All', () => {
    expect(readSysEvalRoute({})).toEqual({ section: 'security', tab: 'run', record: null, filter: 'all' })
    expect(readSysEvalRoute({ section: 'nope', tab: 'nope', record: '-1', filter: 'nope' }))
      .toEqual({ section: 'security', tab: 'run', record: null, filter: 'all' })
  })

  it('reads a section, view and filter, taking the first of a repeated value', () => {
    expect(readSysEvalRoute({ section: ['search', 'research'], tab: 'past', filter: 'failed' }))
      .toEqual({ section: 'search', tab: 'past', record: null, filter: 'failed' })
  })

  it('opens Past results for a record', () => {
    expect(readSysEvalRoute({ section: 'research', record: '12' })).toMatchObject({ tab: 'past', record: 12 })
    expect(readSysEvalRoute({ record: '1.5' })).toMatchObject({ tab: 'run', record: null })
  })

  it('has Metrics in Security only', () => {
    expect(readSysEvalRoute({ tab: 'metrics' }).tab).toBe('metrics')
    expect(readSysEvalRoute({ section: 'proactive', tab: 'metrics' }).tab).toBe('run')
  })

  it('writes only what differs from the fallbacks', () => {
    expect(sysEvalQuery({ section: 'security' })).toEqual({ section: 'security' })
    expect(sysEvalQuery({ section: 'research', tab: 'run', filter: 'all', record: null })).toEqual({ section: 'research' })
    expect(sysEvalQuery({ section: 'research', tab: 'past', record: 4, filter: 'passed' }))
      .toEqual({ section: 'research', tab: 'past', record: '4', filter: 'passed' })
  })

  it('sends an old Security link to the Security section, keeping its query', () => {
    expect(securityRedirectQuery({ tab: 'past', record: '7' })).toEqual({ tab: 'past', record: '7', section: 'security' })
    expect(securityRedirectQuery({ section: 'search' })).toEqual({ section: 'security' })
  })
})
