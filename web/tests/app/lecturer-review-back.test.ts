import { describe, expect, it } from 'vitest'
import { carriedFrom, lecturerBack, reviewFrom, type LecturerPlace } from '../../app/lecturer/place'
import { noFilters } from '../../app/lecturer/student-filters'

describe('the Staff review Back link', () => {
  it('returns to the Students tab with the filters the lecturer had', () => {
    const place: LecturerPlace = {
      tab: 'students',
      filters: { search: 'Binh Tran', campus: 'Can Tho', group: 'part-way', moduleId: 'loops' },
      stop: '',
      page: 1,
    }
    expect(lecturerBack(reviewFrom(place))).toEqual({
      to: { path: '/lecturer', query: { search: 'Binh Tran', campus: 'Can Tho', group: 'part-way', module: 'loops' } },
      label: 'Back to students',
    })
  })
  it('returns to Insights with its chosen module and page, named for Insights', () => {
    const place: LecturerPlace = { tab: 'insights', filters: { ...noFilters, campus: 'Hanoi' }, stop: 'none', page: 3 }
    expect(lecturerBack(reviewFrom(place))).toEqual({
      to: { path: '/lecturer', query: { tab: 'insights', campus: 'Hanoi', stop: 'none', page: '3' } },
      label: 'Back to insights',
    })
  })

  it.each([
    ['no from', undefined],
    ['an empty from', ''],
    ['a repeated from', ['tab=insights', 'tab=insights']],
    ['a tab that leads to no review', 'tab=settings'],
    ['a tab it does not know', 'tab=overview&campus=Hanoi&stop=m1'],
  ])('falls back to the Students tab for %s', (_, from) => {
    expect(lecturerBack(from).label).toBe('Back to students')
    expect(lecturerBack(from).to.path).toBe('/lecturer')
  })

  it('falls back to a bare /lecturer when from names nothing', () => {
    expect(lecturerBack(undefined).to).toEqual({ path: '/lecturer', query: {} })
    expect(lecturerBack('tab=settings').to).toEqual({ path: '/lecturer', query: {} })
  })

  it('keeps only the keys and values it knows', () => {
    expect(lecturerBack('tab=insights&campus=Paris&group=finished&page=0&next=/admin&search=An').to)
      .toEqual({ path: '/lecturer', query: { tab: 'insights', search: 'An' } })
  })

  it('drops a module id that is not shaped like one', () => {
    expect(lecturerBack('module=../../admin&stop=%2F%2Fevil.example').to).toEqual({ path: '/lecturer', query: {} })
  })

  it.each([
    'https://evil.example/lecturer?tab=insights',
    '//evil.example',
    '/admin/students?tab=insights',
    'javascript:alert(1)',
  ])('never leaves /lecturer, even for %s', (from) => {
    expect(lecturerBack(from).to.path).toBe('/lecturer')
    expect(lecturerBack(from).to.query).toEqual({})
  })
})

describe('from carried between the Staff review pages', () => {
  it('passes the place on unchanged, so Back twice still lands on it', () => {
    const from = reviewFrom({ tab: 'insights', filters: { ...noFilters, search: 'An' }, stop: 'loops', page: 2 })
    expect(carriedFrom(from)).toEqual({ from })
    expect(lecturerBack(carriedFrom(from).from).label).toBe('Back to insights')
  })

  it('carries nothing for a missing or invalid from, or the bare lecturer page', () => {
    expect(carriedFrom(undefined)).toEqual({})
    expect(carriedFrom(['tab=insights'])).toEqual({})
    expect(carriedFrom('https://evil.example')).toEqual({})
    expect(carriedFrom(reviewFrom({ tab: 'students', filters: noFilters, stop: '', page: 1 }))).toEqual({})
  })

  it('drops the parts it does not know', () => {
    expect(carriedFrom('tab=insights&next=/admin')).toEqual({ from: 'tab=insights' })
  })
})
