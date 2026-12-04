import { describe, expect, it } from 'vitest'
import { rosterSortOf, rosterSortOptions, sortRoster, toggledSort } from '../app/lecturer/roster-sort'
import type { LecturerStudent } from '../shared/lecturer'

const student = (displayName: string, studentNumber: string, percent: number, enrolledAt: string): LecturerStudent => ({
  displayName,
  studentNumber,
  campus: null,
  email: `${displayName}@example.com`,
  enrolledAt,
  progress: { mastered: 0, total: 10, percent },
  moduleStates: {},
})

const an = student('An', 'SWB0010', 30, '2026-11-14T08:00:00Z')
const binh = student('Binh', 'SWB0002', 0, '2026-11-20T08:00:00Z')
const chi = student('Chi', 'SWB0100', 30, '2026-11-01T08:00:00Z')
const names = (list: LecturerStudent[]) => list.map(one => one.displayName)

describe('sorting the student list', () => {
  it('sorts by name, A to Z or Z to A', () => {
    expect(names(sortRoster([chi, an, binh], { key: 'displayName', asc: true }))).toEqual(['An', 'Binh', 'Chi'])
    expect(names(sortRoster([chi, an, binh], { key: 'displayName', asc: false }))).toEqual(['Chi', 'Binh', 'An'])
  })

  it('sorts student numbers as numbers, not as text', () => {
    expect(names(sortRoster([chi, an, binh], { key: 'studentNumber', asc: true }))).toEqual(['Binh', 'An', 'Chi'])
  })

  it('sorts by progress, breaking ties by name', () => {
    expect(names(sortRoster([chi, an, binh], { key: 'progress', asc: true }))).toEqual(['Binh', 'An', 'Chi'])
    expect(names(sortRoster([chi, an, binh], { key: 'progress', asc: false }))).toEqual(['Chi', 'An', 'Binh'])
  })

  it('sorts by enrolment date', () => {
    expect(names(sortRoster([an, binh, chi], { key: 'enrolledAt', asc: false }))).toEqual(['Binh', 'An', 'Chi'])
  })

  it('leaves the list it is given unchanged', () => {
    const list = [chi, an, binh]
    sortRoster(list, { key: 'displayName', asc: true })
    expect(names(list)).toEqual(['Chi', 'An', 'Binh'])
  })
})

describe('the sort control', () => {
  it('offers every column in both directions, each named for what comes first', () => {
    expect(rosterSortOptions).toHaveLength(8)
    expect(rosterSortOptions.find(option => option.value === 'progress-asc')?.label).toBe('Least progress first')
  })

  it('reads an option back as a sort, and a sort as its option', () => {
    expect(rosterSortOf('enrolledAt-desc')).toEqual({ key: 'enrolledAt', asc: false })
    expect(rosterSortOf('nonsense')).toEqual({ key: 'displayName', asc: true })
  })

  it('a column header sorts by its column, then turns the order round', () => {
    expect(toggledSort({ key: 'displayName', asc: true }, 'progress')).toEqual({ key: 'progress', asc: true })
    expect(toggledSort({ key: 'progress', asc: true }, 'progress')).toEqual({ key: 'progress', asc: false })
  })
})
