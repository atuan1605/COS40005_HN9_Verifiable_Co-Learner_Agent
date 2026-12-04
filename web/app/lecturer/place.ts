import { noFilters, noModuleOpen, queryText, readStudentFilters, studentFiltersQuery, type PlaceQuery, type StudentFilterValues } from './student-filters'
import { noStopChosen, type ChosenStop } from './course-insights'
import { lecturerTabOf, lecturerTabs, type LecturerTab } from './tabs'

// The lecturer's place on the lecturer page, kept in the URL so a reload, a bookmark or a shared
// link opens the same view. Reading tolerates any query; writing leaves defaults out, so an
// unfiltered Students tab is a bare /lecturer.

export interface LecturerPlace {
  tab: LecturerTab
  // Shared by the Students and Insights tabs; other tabs carry none.
  filters: StudentFilterValues
  // On Insights, the stop chosen in "Where each student is now". On Students, the page of the
  // student list, counted from 1; Insights scrolls its students in one list, so it has none.
  stop: ChosenStop
  page: number
}

export const lecturerHome: LecturerPlace = { tab: lecturerTabs[0].key, filters: noFilters, stop: noStopChosen, page: 1 }

function carriesFilters(tab: LecturerTab): boolean {
  return tab === 'students' || tab === 'insights'
}

// moduleIds are the modules the lecturer's courses list; a module id outside them is turned off.
export function readLecturerPlace(query: PlaceQuery, moduleIds: readonly string[]): LecturerPlace {
  const tab = lecturerTabOf(query.tab)
  if (!carriesFilters(tab)) return { ...lecturerHome, tab }
  const filters = readStudentFilters(query, moduleIds)
  const pageText = queryText(query.page)
  const page = /^[1-9]\d{0,5}$/.test(pageText) ? Number(pageText) : 1
  if (tab !== 'insights') return { ...lecturerHome, tab, filters, page }
  const stop = queryText(query.stop)
  return { ...lecturerHome, tab, filters, stop: stop === noModuleOpen || moduleIds.includes(stop) ? stop : noStopChosen }
}

export function lecturerPlaceQuery({ tab, filters, stop, page }: LecturerPlace): Record<string, string> {
  const query: Record<string, string> = tab === lecturerHome.tab ? {} : { tab }
  if (!carriesFilters(tab)) return query
  Object.assign(query, studentFiltersQuery(filters))
  if (tab === 'insights' && stop !== noStopChosen) query.stop = stop
  if (tab === 'students' && page > 1) query.page = String(page)
  return query
}

// A link from the lecturer page to a Staff review carries the lecturer's place as one `from` value,
// so the review's Back link can return there. It is the place's query as search text.
export function reviewFrom(place: LecturerPlace): string {
  return new URLSearchParams(lecturerPlaceQuery(place)).toString()
}

// The Staff review knows no course, so a module id in `from` is only checked for its shape; the
// lecturer page checks it against the lecturer's courses when it opens.
const moduleIdShape = /^[\w-]{1,64}$/

// The place a `from` value names. Only a Students or Insights place leads to a Staff review, so
// anything else, a missing value or a malformed one, is the lecturer page's home. The Staff review
// pages' navbar opens its tabs from this place.
export function reviewOrigin(from: unknown): LecturerPlace {
  if (typeof from !== 'string') return lecturerHome
  const query: Record<string, string | string[]> = {}
  for (const [key, value] of new URLSearchParams(from)) {
    const before = query[key]
    query[key] = before === undefined ? value : [before].flat().concat(value)
  }
  const moduleIds = [query.module, query.stop].filter((id): id is string => typeof id === 'string' && moduleIdShape.test(id))
  const place = readLecturerPlace(query, moduleIds)
  return carriesFilters(place.tab) ? place : lecturerHome
}

export interface LecturerBack {
  to: { path: '/lecturer', query: Record<string, string> }
  label: 'Back to students' | 'Back to insights'
}

// The Staff review's Back link: always inside /lecturer, named after the tab it opens.
export function lecturerBack(from: unknown): LecturerBack {
  const place = reviewOrigin(from)
  return {
    to: { path: '/lecturer', query: lecturerPlaceQuery(place) },
    label: place.tab === 'insights' ? 'Back to insights' : 'Back to students',
  }
}

// The query that keeps `from` on a link between Staff review pages (the review, its Knowledge
// Tracing and its conversations), cleaned to the parts it knows; none for the lecturer's home.
export function carriedFrom(from: unknown): { from?: string } {
  const clean = reviewFrom(reviewOrigin(from))
  return clean === '' ? {} : { from: clean }
}
