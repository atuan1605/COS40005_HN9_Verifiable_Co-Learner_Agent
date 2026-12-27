import type { CourseSpec, ModuleSpec } from '../../server/course'

// The Course editor's Change marks (Spec 15): how the draft on screen differs from the published
// course students see now. Verified issues (E) are found by the fixed checks, in course-checks.ts.

export type ChangeMark = 'A' | 'M'

export interface ChangeMarks {
  // "Course, syllabus and files".
  course: 'M' | null
  // Only the modules that have a mark, by id.
  modules: Record<string, ChangeMark>
}

// Equal in what they hold, whatever order the keys were written in; a key set to undefined is absent.
export function same(one: unknown, other: unknown): boolean {
  if (one === other) return true
  if (typeof one !== 'object' || typeof other !== 'object' || one === null || other === null) return false
  const left = one as Record<string, unknown>
  const right = other as Record<string, unknown>
  return Object.keys({ ...left, ...right }).every(key => same(left[key], right[key]))
}

// The ids that kept their order: the longest run common to both lists.
function inOrder(draft: readonly string[], published: readonly string[]): Set<string> {
  const lengths = draft.map(() => new Array<number>(published.length).fill(0))
  const at = (row: number, column: number): number => lengths[row]?.[column] ?? 0
  for (let row = draft.length - 1; row >= 0; row--) {
    for (let column = published.length - 1; column >= 0; column--) {
      lengths[row]![column] = draft[row] === published[column]
        ? at(row + 1, column + 1) + 1
        : Math.max(at(row + 1, column), at(row, column + 1))
    }
  }
  const kept = new Set<string>()
  for (let row = 0, column = 0; row < draft.length && column < published.length;) {
    if (draft[row] === published[column]) {
      kept.add(draft[row]!)
      row++
      column++
    }
    else if (at(row + 1, column) >= at(row, column + 1)) row++
    else column++
  }
  return kept
}

const courseDetails = ({ modules: _modules, extraMaterials, ...details }: CourseSpec) => ({ ...details, extraMaterials: extraMaterials ?? [] })

export function changeMarks(draft: CourseSpec, published: CourseSpec): ChangeMarks {
  const before = new Map<string, ModuleSpec>(published.modules.map(module => [module.id, module]))
  const after = new Set(draft.modules.map(module => module.id))
  const kept = inOrder(
    draft.modules.map(module => module.id).filter(id => before.has(id)),
    published.modules.map(module => module.id).filter(id => after.has(id)),
  )
  const modules: Record<string, ChangeMark> = {}
  for (const module of draft.modules) {
    const was = before.get(module.id)
    if (!was) modules[module.id] = 'A'
    else if (!kept.has(module.id) || !same(module, was)) modules[module.id] = 'M'
  }
  // A removed module has no row of its own left to mark.
  const removed = published.modules.some(module => !after.has(module.id))
  return { course: removed || !same(courseDetails(draft), courseDetails(published)) ? 'M' : null, modules }
}

// A row's marks as the outline shows them: each is a letter with words of its own, so no mark is
// told apart by colour alone.
export function rowMarks(change: ChangeMark | null, issue: boolean) {
  const marks: { letter: 'A' | 'M' | 'E', label: string, class: string }[] = []
  if (change === 'A') marks.push({ letter: 'A', label: 'Added since publishing', class: 'text-emerald-800' })
  if (change === 'M') marks.push({ letter: 'M', label: 'Modified since publishing', class: 'text-amber-800' })
  if (issue) marks.push({ letter: 'E', label: 'Has a verified issue', class: 'text-rose-700' })
  return marks
}

// The colour a row's name takes: the strongest of its marks, red before yellow.
export const nameClass = (change: ChangeMark | null, issue: boolean) => rowMarks(change, issue).at(-1)?.class ?? ''
