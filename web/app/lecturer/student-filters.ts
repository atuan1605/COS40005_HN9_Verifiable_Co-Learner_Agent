import { isCampus, type Campus } from '#shared/campus'
import type { LecturerCourse, LecturerStudent } from '#shared/lecturer'
import { moduleStateOf, progressGroupOf, progressGroupRanges, type ProgressGroupKey } from './course-overview'

// The filters the lecturer's Overview and Insights tabs share. They run on the page.

// The module a student stands on: the first one open to them, or null with none open.
export function currentModule(modules: LecturerCourse['modules'], student: LecturerStudent): string | null {
  return modules.find(module => moduleStateOf(student, module.id) === 'open')?.id ?? null
}

// The module filter's value for students with no module open.
export const noModuleOpen = 'none'

// A tab's filters; an empty value leaves that one off.
export interface StudentFilterValues {
  search: string
  campus: Campus | ''
  group: ProgressGroupKey | ''
  // A module id, or noModuleOpen.
  moduleId: string
}

export const noFilters: StudentFilterValues = { search: '', campus: '', group: '', moduleId: '' }

export function filterStudents(
  modules: LecturerCourse['modules'],
  students: readonly LecturerStudent[],
  { search, campus, group, moduleId }: StudentFilterValues,
): LecturerStudent[] {
  const term = search.trim().toLowerCase()
  return students.filter(student =>
    (campus === '' || student.campus === campus)
    && (term === '' || student.displayName.toLowerCase().includes(term) || student.studentNumber.toLowerCase().includes(term))
    && (group === '' || progressGroupOf(student.progress.percent) === group)
    && (moduleId === '' || (currentModule(modules, student) ?? noModuleOpen) === moduleId))
}

// The students whose name, email or Student number contains the text; all of them for no text.
export function studentsMatching(students: readonly LecturerStudent[], text: string): LecturerStudent[] {
  const term = text.trim().toLowerCase()
  return students.filter(student => [student.displayName, student.email, student.studentNumber]
    .some(value => value.toLowerCase().includes(term)))
}

export function isFiltering(filters: StudentFilterValues): boolean {
  return Object.values(filters).some(value => value !== '')
}

// The progress pie highlights the chosen Course progress group instead of narrowing to it, so it
// counts the students the other filters leave.
export function progressPieStudents(
  modules: LecturerCourse['modules'],
  students: readonly LecturerStudent[],
  filters: StudentFilterValues,
): LecturerStudent[] {
  return filterStudents(modules, students, { ...filters, group: '' })
}

// A URL query: Vue Router gives a string, null or an array for each key.
export type PlaceQuery = Record<string, unknown>

// One query value as text, or '' for a missing, empty or repeated one.
export function queryText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

// The filters a URL query names. A value the page does not know, or a repeated one, leaves that one
// filter off; moduleIds are the modules the lecturer's courses list.
export function readStudentFilters(query: PlaceQuery, moduleIds: readonly string[]): StudentFilterValues {
  const campus = queryText(query.campus)
  const group = queryText(query.group)
  const moduleId = queryText(query.module)
  return {
    search: queryText(query.search),
    campus: isCampus(campus) ? campus : '',
    group: progressGroupRanges.find(range => range.key === group)?.key ?? '',
    moduleId: moduleId === noModuleOpen || moduleIds.includes(moduleId) ? moduleId : '',
  }
}

// The query for a set of filters, leaving out those that are off.
export function studentFiltersQuery({ search, campus, group, moduleId }: StudentFilterValues): Record<string, string> {
  const query: Record<string, string> = {}
  if (search !== '') query.search = search
  if (campus !== '') query.campus = campus
  if (group !== '') query.group = group
  if (moduleId !== '') query.module = moduleId
  return query
}
