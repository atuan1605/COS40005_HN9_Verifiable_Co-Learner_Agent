import { describe, expect, it } from 'vitest'
import { lecturerPlaceQuery, readLecturerPlace, type LecturerPlace } from '../app/lecturer/place'
import { noFilters } from '../app/lecturer/student-filters'

const moduleIds = ['m1', 'm2']

describe('the lecturer place in the URL', () => {
  it('a link with every part set opens exactly that place', () => {
    const place: LecturerPlace = {
      tab: 'insights',
      filters: { search: 'Binh', campus: 'Can Tho', group: 'part-way', moduleId: 'm2' },
      stop: 'm1',
      page: 1,
    }
    expect(readLecturerPlace(lecturerPlaceQuery(place), moduleIds)).toEqual(place)
  })

  it('keeps no page on Insights, whose students scroll in one list', () => {
    expect(lecturerPlaceQuery({ tab: 'insights', filters: noFilters, stop: 'm1', page: 3 })).toEqual({ tab: 'insights', stop: 'm1' })
    expect(readLecturerPlace({ tab: 'insights', page: '3' }, moduleIds).page).toBe(1)
  })
  it('a bare /lecturer is Students with no filters, and that place writes no query', () => {
    expect(readLecturerPlace({}, moduleIds)).toEqual({ tab: 'students', filters: noFilters, stop: '', page: 1 })
    expect(lecturerPlaceQuery({ tab: 'students', filters: noFilters, stop: '', page: 1 })).toEqual({})
  })

  it('leaves out the parts at their default and keeps the ones set', () => {
    expect(lecturerPlaceQuery({ tab: 'insights', filters: { ...noFilters, campus: 'Hanoi' }, stop: '', page: 1 }))
      .toEqual({ tab: 'insights', campus: 'Hanoi' })
    expect(lecturerPlaceQuery({ tab: 'students', filters: { ...noFilters, moduleId: 'none' }, stop: '', page: 1 }))
      .toEqual({ module: 'none' })
  })

  it('keeps the chosen module only on Insights', () => {
    expect(lecturerPlaceQuery({ tab: 'students', filters: noFilters, stop: 'm1', page: 1 })).toEqual({})
    expect(readLecturerPlace({ stop: 'm1' }, moduleIds)).toEqual({ tab: 'students', filters: noFilters, stop: '', page: 1 })
  })

  it('a link to a later page of the student list opens that page', () => {
    const place: LecturerPlace = { tab: 'students', filters: { ...noFilters, campus: 'Hanoi' }, stop: '', page: 4 }
    expect(lecturerPlaceQuery(place)).toEqual({ campus: 'Hanoi', page: '4' })
    expect(readLecturerPlace(lecturerPlaceQuery(place), moduleIds)).toEqual(place)
  })

  it('leaves the page off the tabs that have no list', () => {
    expect(lecturerPlaceQuery({ tab: 'settings', filters: noFilters, stop: '', page: 3 })).toEqual({ tab: 'settings' })
    expect(readLecturerPlace({ tab: 'editor', page: '3' }, moduleIds).page).toBe(1)
  })

  it('leaves the filters off the tabs that have none', () => {
    expect(lecturerPlaceQuery({ tab: 'settings', filters: { ...noFilters, search: 'An' }, stop: '', page: 1 })).toEqual({ tab: 'settings' })
    expect(readLecturerPlace({ tab: 'editor', search: 'An' }, moduleIds).filters).toEqual(noFilters)
  })

  it('a link with no module open as the filter and the chosen stop keeps both', () => {
    const place = readLecturerPlace({ tab: 'insights', module: 'none', stop: 'none' }, moduleIds)
    expect(place.filters.moduleId).toBe('none')
    expect(place.stop).toBe('none')
  })
})

describe('a bad link to the lecturer page', () => {
  const good = { tab: 'insights', search: 'Binh', campus: 'Hanoi', group: 'starting', module: 'm1', stop: 'm2' }
  const expected: LecturerPlace = {
    tab: 'insights',
    filters: { search: 'Binh', campus: 'Hanoi', group: 'starting', moduleId: 'm1' },
    stop: 'm2',
    page: 1,
  }

  it('opens Students for a tab it does not know, as before', () => {
    expect(readLecturerPlace({ tab: 'overview', campus: 'Hanoi' }, moduleIds))
      .toEqual({ tab: 'students', filters: { ...noFilters, campus: 'Hanoi' }, stop: '', page: 1 })
  })

  it.each([
    ['an unknown Campus', { campus: 'Paris' }, { filters: { ...expected.filters, campus: '' } }],
    ['an unknown progress group', { group: 'finished' }, { filters: { ...expected.filters, group: '' } }],
    ['an unknown current module', { module: 'm9' }, { filters: { ...expected.filters, moduleId: '' } }],
    ['an unknown chosen module', { stop: 'm9' }, { stop: '' }],
    ['a repeated search', { search: ['Binh', 'An'] }, { filters: { ...expected.filters, search: '' } }],
    ['a repeated Campus', { campus: ['Hanoi', 'Hanoi'] }, { filters: { ...expected.filters, campus: '' } }],
    ['an empty search', { search: null }, { filters: { ...expected.filters, search: '' } }],
  ])('turns off only %s', (_, bad, changed) => {
    expect(readLecturerPlace({ ...good, ...bad }, moduleIds)).toEqual({ ...expected, ...changed })
  })

  it.each([
    ['not a number', 'two'],
    ['zero', '0'],
    ['negative', '-3'],
    ['fractional', '1.5'],
    ['repeated', ['2']],
  ])('opens the first page of students for a page that is %s, keeping the filters', (_, page) => {
    expect(readLecturerPlace({ campus: 'Hanoi', page }, moduleIds))
      .toEqual({ tab: 'students', filters: { ...noFilters, campus: 'Hanoi' }, stop: '', page: 1 })
  })
})
