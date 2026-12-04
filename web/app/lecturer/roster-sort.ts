import type { LecturerStudent } from '#shared/lecturer'

// The order of the lecturer's student list. A desktop sorts from the table's column headers; a
// phone, with no headers, picks from one list of named orders. Both read and write the same sort.

export type RosterSortKey = 'displayName' | 'studentNumber' | 'progress' | 'enrolledAt'
export interface RosterSort { key: RosterSortKey, asc: boolean }

export const defaultRosterSort: RosterSort = { key: 'displayName', asc: true }

// Each order named for what comes first, so the choice says what the list will look like. The
// names are short, so the select fits beside the list's heading on a phone.
export const rosterSortOptions = [
  { value: 'displayName-asc', label: 'Name, A–Z' },
  { value: 'displayName-desc', label: 'Name, Z–A' },
  { value: 'studentNumber-asc', label: 'Number, low–high' },
  { value: 'studentNumber-desc', label: 'Number, high–low' },
  { value: 'progress-asc', label: 'Least progress' },
  { value: 'progress-desc', label: 'Most progress' },
  { value: 'enrolledAt-desc', label: 'Newest enrolled' },
  { value: 'enrolledAt-asc', label: 'Oldest enrolled' },
] as const

export type RosterSortValue = typeof rosterSortOptions[number]['value']

const keys: readonly RosterSortKey[] = ['displayName', 'studentNumber', 'progress', 'enrolledAt']

export function rosterSortValue({ key, asc }: RosterSort): RosterSortValue {
  return `${key}-${asc ? 'asc' : 'desc'}`
}

// An option's value as a sort; anything else is the default.
export function rosterSortOf(value: string): RosterSort {
  const [key, direction] = value.split('-')
  if (!keys.includes(key as RosterSortKey) || (direction !== 'asc' && direction !== 'desc')) return defaultRosterSort
  return { key: key as RosterSortKey, asc: direction === 'asc' }
}

// A column header: its column first, in ascending order; the same header again turns it round.
export function toggledSort(current: RosterSort, key: RosterSortKey): RosterSort {
  return { key, asc: current.key === key ? !current.asc : true }
}

// A sorted copy. Progress ties fall back to the name, so equal students keep a steady order.
export function sortRoster<Student extends LecturerStudent>(students: readonly Student[], { key, asc }: RosterSort): Student[] {
  const order = (left: Student, right: Student) => key === 'progress'
    ? left.progress.percent - right.progress.percent || left.displayName.localeCompare(right.displayName, 'en')
    : left[key].localeCompare(right[key], 'en', { numeric: true })
  return [...students].sort((left, right) => order(left, right) * (asc ? 1 : -1))
}
