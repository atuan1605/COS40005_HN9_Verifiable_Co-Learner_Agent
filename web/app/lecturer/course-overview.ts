import type { LecturerCourse, LecturerStudent } from '#shared/lecturer'
import type { ModuleState } from '#shared/turn'

// The figures and shapes the lecturer's Overview draws, derived from the lecturer response.

export function classSummary(students: readonly LecturerStudent[]) {
  const total = students.reduce((sum, student) => sum + student.progress.percent, 0)
  return {
    students: students.length,
    averagePercent: students.length ? Math.floor(total / students.length) : 0,
    finished: students.filter(student => student.progress.percent === 100).length,
  }
}

export const progressGroupRanges = [
  { key: 'not-started', name: 'Not started', range: '0%', from: 0, to: 0 },
  { key: 'starting', name: 'Starting', range: '1–29%', from: 1, to: 29 },
  { key: 'part-way', name: 'Part way', range: '30–69%', from: 30, to: 69 },
  { key: 'nearly-there', name: 'Nearly there', range: '70–100%', from: 70, to: 100 },
] as const

export type ProgressGroupKey = typeof progressGroupRanges[number]['key']

// Each group's colour, shared by the Course progress pie and the progress filter so the two read
// as one scale: grey for not started, then deepening blue.
export const progressGroupColours: Record<ProgressGroupKey, { fill: string, swatch: string }> = {
  'not-started': { fill: 'fill-ink-300', swatch: 'bg-ink-300' },
  'starting': { fill: 'fill-brand-300', swatch: 'bg-brand-300' },
  'part-way': { fill: 'fill-brand-500', swatch: 'bg-brand-500' },
  'nearly-there': { fill: 'fill-brand-800', swatch: 'bg-brand-800' },
}

export function progressGroupOf(percent: number): ProgressGroupKey {
  return progressGroupRanges.find(({ from, to }) => percent >= from && percent <= to)!.key
}

export function progressGroups(students: readonly LecturerStudent[]) {
  return progressGroupRanges.map(({ key, name, range }) => ({
    key,
    name,
    range,
    label: `${name} (${range})`,
    count: students.filter(({ progress }) => progressGroupOf(progress.percent) === key).length,
  }))
}

const stateOrder: readonly ModuleState[] = ['mastered', 'open', 'closed']

export function moduleStateOf(student: LecturerStudent, moduleId: string): ModuleState {
  return student.moduleStates[moduleId] ?? 'closed'
}

// Every listed module of every student, counted by state.
export function moduleStateTotals(modules: LecturerCourse['modules'], students: readonly LecturerStudent[]) {
  return stateOrder.map(state => ({
    state,
    count: students.reduce((sum, student) =>
      sum + modules.filter(module => moduleStateOf(student, module.id) === state).length, 0),
  }))
}

// An SVG path in a 100 by 100 box, between two turns of the circle: 0 is twelve o'clock and 1 is
// all the way round. An inner radius of 0 gives a pie slice, otherwise a ring segment.
export function ringSegment(from: number, to: number, outer: number, inner: number): string {
  // A pie that is all one slice is a circle: two half arcs, with no edge to the centre to stroke.
  if (inner === 0 && to - from > 0.9999) {
    return `M 50 ${50 - outer} A ${outer} ${outer} 0 1 1 50 ${50 + outer} A ${outer} ${outer} 0 1 1 50 ${50 - outer} Z`
  }
  // An arc that ends where it starts draws nothing, so a whole turn stops just short.
  const end = Math.min(to, from + 0.9999)
  const point = (turn: number, radius: number) => {
    const angle = turn * 2 * Math.PI - Math.PI / 2
    return `${round(50 + radius * Math.cos(angle))} ${round(50 + radius * Math.sin(angle))}`
  }
  const large = end - from > 0.5 ? 1 : 0
  const edge = `${point(from, outer)} A ${outer} ${outer} 0 ${large} 1 ${point(end, outer)}`
  if (inner === 0) return `M 50 50 L ${edge} Z`
  return `M ${edge} L ${point(end, inner)} A ${inner} ${inner} 0 ${large} 0 ${point(from, inner)} Z`
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}
