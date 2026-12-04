import type { LecturerCourse, LecturerStudent, ModuleMistakeKinds } from '#shared/lecturer'
import { errorKinds, type ErrorKind } from '#shared/error-kind'
import { moduleStateOf } from './course-overview'
import { currentModule, noModuleOpen } from './student-filters'

// What the Insights tab shows, derived from the lecturer response. Nothing is stored or requested.

export function studentCountText(count: number): string {
  return `${count} ${count === 1 ? 'student' : 'students'}`
}

// The course as a path: each student stands on the first module that is open to them. A student
// with none open, having mastered everything they can open, is listed apart.
export function coursePath(modules: LecturerCourse['modules'], students: readonly LecturerStudent[]) {
  const standing = students.map(student => ({ student, moduleId: currentModule(modules, student) }))
  const on = (moduleId: string | null) => standing.filter(item => item.moduleId === moduleId).map(item => item.student)
  return {
    modules: modules.map(({ id, name }, index) => ({
      id,
      name,
      number: index + 1,
      here: on(id),
      mastered: students.filter(student => moduleStateOf(student, id) === 'mastered').length,
    })),
    noneOpen: on(null),
  }
}

// The students with the least Course progress, leaving out those who have finished the course.
export function furthestBehind(students: readonly LecturerStudent[], most: number): LecturerStudent[] {
  return students
    .filter(student => student.progress.percent < 100)
    .sort((left, right) => left.progress.percent - right.progress.percent || left.displayName.localeCompare(right.displayName, 'en'))
    .slice(0, most)
}

// Where students can be on the course path: every module in order, then having none open.
export function pathStops(path: ReturnType<typeof coursePath>): PathStop[] {
  return [
    ...path.modules,
    { id: noModuleOpen, name: 'No module open', number: null, mastered: null, here: path.noneOpen },
  ]
}

// The stops "Where each student is now" lists, in course order: only those with students on them
// unless every one is asked for, so a course of a hundred modules shows the few anyone is on. The
// chosen stop always stays, empty or not. hidden counts the stops left out.
export function listedStops(stops: readonly PathStop[], every: boolean, chosen: string) {
  const listed = every ? [...stops] : stops.filter(stop => stop.here.length > 0 || stop.id === chosen)
  return { listed, hidden: stops.length - listed.length }
}

export interface PathStop {
  id: string
  name: string
  // Null, as is mastered, for the stop that is not a module.
  number: number | null
  mastered: number | null
  here: LecturerStudent[]
}

// The stop the lecturer chose on "Where each student is now": a PathStop id (a module id, or
// noModuleOpen for the stop that is not a module), or noStopChosen, when the busiest stop shows.
export type ChosenStop = PathStop['id']
export const noStopChosen: ChosenStop = ''

// The stop with the most students, the earlier one when equal.
export function busiestStop(stops: readonly PathStop[]): PathStop | undefined {
  return stops.reduce<PathStop | undefined>((most, stop) => !most || stop.here.length > most.here.length ? stop : most, undefined)
}

const studentsPerPage = 10

// A page, counted from 1, of the students at one stop, with the places it covers in the whole list.
export function studentPage<Item>(students: readonly Item[], wanted: number, perPage = studentsPerPage) {
  const pageCount = Math.max(1, Math.ceil(students.length / perPage))
  const page = Math.min(Math.max(1, wanted), pageCount)
  const start = (page - 1) * perPage
  const shown = students.slice(start, start + perPage)
  return { page, pageCount, from: shown.length ? start + 1 : 0, to: start + shown.length, students: shown }
}

// How many pages a picker lists in full, and how many neighbours of the current page it keeps
// beyond that. A phone keeps fewer, so its picker stays one row of 44px buttons.
const pageWindow = { wide: { allListed: 7, around: 1 }, phone: { allListed: 5, around: 0 } } as const

// The page numbers to offer; null stands for the ones left out.
export function pageNumbers(page: number, pageCount: number, screen: keyof typeof pageWindow = 'wide'): (number | null)[] {
  const { allListed, around } = pageWindow[screen]
  const every = Array.from({ length: pageCount }, (_, index) => index + 1)
  if (pageCount <= allListed) return every
  const kept = every.filter(number => number === 1 || number === pageCount || Math.abs(number - page) <= around)
  return kept.flatMap((number, index) => index && number - kept[index - 1]! > 1 ? [null, number] : [number])
}

const errorKindLabels: Record<ErrorKind, string> = {
  syntax: 'Syntax', runtime: 'Runtime', logic: 'Logic', concept: 'Concept', strategy: 'Strategy', slip: 'Slip',
}

// One module's common mistakes: its Mistake records by error kind, most common first, leaving out
// kinds with none. With no module chosen, or one the course no longer lists, the module with the
// most records shows (the earlier when equal), so a course with none starts on its first module. A course listing no modules has none to show.
export function moduleMistakes(modules: LecturerCourse['modules'], kinds: readonly ModuleMistakeKinds[], chosen: string | null) {
  const listed = modules.map(({ id, name }, index) => ({
    module: { id, name, number: index + 1 },
    counts: kinds.find(item => item.moduleId === id),
  }))
  const busiest = listed.reduce<typeof listed[number] | undefined>(
    (best, item) => !best || (item.counts?.total ?? 0) > (best.counts?.total ?? 0) ? item : best, undefined)
  const shown = listed.find(item => item.module.id === chosen) ?? busiest
  return {
    module: shown?.module ?? null,
    total: shown?.counts?.total ?? 0,
    kinds: errorKinds
      .map(kind => ({ kind, label: errorKindLabels[kind], count: shown?.counts?.counts[kind] ?? 0 }))
      .filter(item => item.count > 0)
      .sort((left, right) => right.count - left.count),
  }
}
