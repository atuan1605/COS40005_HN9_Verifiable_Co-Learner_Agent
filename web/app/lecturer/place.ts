import { noFilters, noModuleOpen, queryText, readStudentFilters, studentFiltersQuery, type PlaceQuery, type StudentFilterValues } from './student-filters'
import { lecturerTabOf, lecturerTabs, type LecturerTab } from './tabs'

// The lecturer's place on the lecturer page, kept in the URL so a reload, a bookmark or a shared
// link opens the same view. Reading tolerates any query; writing leaves defaults out, so an
// unfiltered Students tab is a bare /lecturer.

export interface LecturerPlace {
  tab: LecturerTab
  // Shared by the Students and Insights tabs; other tabs carry none.
  filters: StudentFilterValues
  // On Insights, the stop chosen in "Where each student is now" (a module id or noModuleOpen), or ''
  // for the default, and its page of students, counted from 1.
  stop: string
  page: number
}

export const lecturerHome: LecturerPlace = { tab: lecturerTabs[0].key, filters: noFilters, stop: '', page: 1 }

function carriesFilters(tab: LecturerTab): boolean {
  return tab === 'students' || tab === 'insights'
}

// moduleIds are the modules the lecturer's courses list; a module id outside them is turned off.
export function readLecturerPlace(query: PlaceQuery, moduleIds: readonly string[]): LecturerPlace {
  const tab = lecturerTabOf(query.tab)
  if (!carriesFilters(tab)) return { ...lecturerHome, tab }
  const filters = readStudentFilters(query, moduleIds)
  if (tab !== 'insights') return { ...lecturerHome, tab, filters }
  const stop = queryText(query.stop)
  const page = queryText(query.page)
  return {
    tab,
    filters,
    stop: stop === noModuleOpen || moduleIds.includes(stop) ? stop : '',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  }
}

export function lecturerPlaceQuery({ tab, filters, stop, page }: LecturerPlace): Record<string, string> {
  const query: Record<string, string> = tab === lecturerHome.tab ? {} : { tab }
  if (!carriesFilters(tab)) return query
  Object.assign(query, studentFiltersQuery(filters))
  if (tab === 'insights') {
    if (stop !== '') query.stop = stop
    if (page > 1) query.page = String(page)
  }
  return query
}
