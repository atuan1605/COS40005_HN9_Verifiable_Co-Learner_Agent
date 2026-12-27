import type { AssistantExercise, AssistantModule, SuggestedEdit } from '#shared/assistant'
import { same } from './change-marks'

// Applying and undoing a Suggested edit on the draft on screen (Spec 15). An item is compared by
// what it holds, so an edit is applied only while the item still reads as the Assistant read it.
// A block has no id: one that only moved is found by its content.

export type EditState = 'ready' | 'stale' | 'gone' | 'too_few'

const fewestExercises = 3

export interface ApplyOptions {
  newId: () => string
  // For an added block, the block it was to follow as the Assistant read it.
  follows?: unknown
}

// What Undo needs: the edit, what the item was, and what it became.
export interface AppliedEdit {
  edit: SuggestedEdit
  index: number
  before: unknown
  after: unknown
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

// Where an item equal to `value` is now, the one nearest `near` when several are.
function find(list: readonly unknown[], value: unknown, near: number): number {
  return list.reduce<number>((best, item, index) =>
    same(item, value) && (best < 0 || Math.abs(index - near) < Math.abs(best - near)) ? index : best, -1)
}

const detailsOf = ({ name, summary, keywords }: AssistantModule) => ({ name, summary, keywords })

// The position of the item an edit replaces or removes, or why there is none.
function target(module: AssistantModule, edit: SuggestedEdit): number | 'stale' | 'gone' {
  if (edit.kind === 'details') return edit.action === 'replace' && same(detailsOf(module), edit.before) ? 0 : 'stale'
  const content = module.content
  if (!content) return 'gone'
  if (edit.action === 'add') return 0
  if (edit.kind === 'hint') return same(content.hintLadder[edit.index], edit.before) ? edit.index : 'stale'
  if (edit.kind === 'block') {
    const at = find(content.materials, edit.before, edit.index)
    return at < 0 ? 'stale' : at
  }
  const list: readonly { id: string }[] = edit.kind === 'question' ? content.quiz : content.exercises
  const at = list.findIndex(item => item.id === edit.before.id)
  if (at < 0) return 'gone'
  return same(list[at], edit.before) ? at : 'stale'
}

export function editState(module: AssistantModule | null | undefined, edit: SuggestedEdit): EditState {
  if (!module) return 'gone'
  const at = target(module, edit)
  if (typeof at !== 'number') return at
  if (edit.action === 'remove') {
    const content = module.content!
    if (edit.kind === 'exercise' ? content.exercises.length <= fewestExercises : content.materials.length <= 1) return 'too_few'
  }
  return 'ready'
}

// Changes the module in place, as typing would. Null when the edit cannot be applied.
export function applyEdit(module: AssistantModule, edit: SuggestedEdit, options: ApplyOptions): AppliedEdit | null {
  if (editState(module, edit) !== 'ready') return null
  let index = target(module, edit) as number
  const content = module.content!
  if (edit.kind === 'details') {
    const before = copy(detailsOf(module))
    Object.assign(module, copy(edit.after))
    return { edit, index, before, after: edit.after }
  }
  const list = (edit.kind === 'block' ? content.materials : edit.kind === 'question' ? content.quiz : edit.kind === 'hint' ? content.hintLadder : content.exercises) as unknown[]
  if (edit.action === 'remove') {
    const [before] = list.splice(index, 1)
    return { edit, index, before: copy(before), after: null }
  }
  if (edit.action === 'add') {
    const after = edit.kind === 'exercise' ? { ...copy(edit.after), id: options.newId() } satisfies AssistantExercise : copy(edit.after)
    if (edit.kind === 'block') {
      const follows = options.follows === undefined ? -1 : find(list, options.follows, edit.index - 1)
      index = follows >= 0 ? follows + 1 : Math.min(edit.index, list.length)
    }
    else index = list.length
    list.splice(index, 0, after)
    return { edit, index, before: null, after: copy(after) }
  }
  const before = copy(list[index])
  // A block stays the object it was, so a suggestion about it still finds it.
  if (edit.kind === 'block') Object.assign(list[index] as object, copy(edit.after))
  else list.splice(index, 1, copy(edit.after))
  return { edit, index, before, after: edit.after }
}

// Whether Undo still holds: until the item changes again.
export function canUndo(module: AssistantModule | null | undefined, applied: AppliedEdit): boolean {
  return module ? undoTarget(module, applied) >= 0 : false
}

function undoTarget(module: AssistantModule, { edit, index, before, after }: AppliedEdit): number {
  if (edit.kind === 'details') return same(detailsOf(module), after) ? 0 : -1
  const content = module.content
  if (!content) return -1
  if (edit.kind === 'hint') return same(content.hintLadder[edit.index], after) ? edit.index : -1
  if (edit.kind === 'block') {
    return edit.action === 'remove' ? Math.min(index, content.materials.length) : find(content.materials, after, index)
  }
  if (edit.action === 'remove') {
    return content.exercises.some(item => item.id === (before as AssistantExercise).id) ? -1 : Math.min(index, content.exercises.length)
  }
  const list: readonly { id: string }[] = edit.kind === 'question' ? content.quiz : content.exercises
  return list.findIndex(item => same(item, after))
}

export function undoEdit(module: AssistantModule, applied: AppliedEdit): boolean {
  const at = undoTarget(module, applied)
  if (at < 0) return false
  const { edit, before } = applied
  if (edit.kind === 'details') {
    Object.assign(module, copy(before))
    return true
  }
  const content = module.content!
  const list = (edit.kind === 'block' ? content.materials : edit.kind === 'question' ? content.quiz : edit.kind === 'hint' ? content.hintLadder : content.exercises) as unknown[]
  if (edit.action === 'remove') list.splice(at, 0, copy(before))
  else if (edit.action === 'add') list.splice(at, 1)
  else if (edit.kind === 'block') Object.assign(list[at] as object, copy(before))
  else list.splice(at, 1, copy(before))
  return true
}

// ---- What a card shows

export interface EditField {
  label: string
  before: string | null
  after: string | null
  code: boolean
}

type Item = Record<string, unknown> | string

// The parts of an item as the lecturer reads them, in order.
function lines(kind: SuggestedEdit['kind'], item: Item | null): Map<string, { text: string, code: boolean }> {
  const fields = new Map<string, { text: string, code: boolean }>()
  if (item === null) return fields
  const add = (label: string, text: unknown, code = false) => fields.set(label, { text: String(text ?? ''), code })
  if (typeof item === 'string') {
    add('Hint', item)
    return fields
  }
  const value = item as Record<string, any>
  if (kind === 'details') {
    add('Name', value.name)
    add('Summary', value.summary)
    add('Keywords', value.keywords.join(', '))
  }
  else if (kind === 'block') {
    if (value.type === 'code') add('Code', value.code, true)
    else add('Text', value.markdown)
  }
  else if (kind === 'question') {
    add('Question', value.prompt)
    value.choices.forEach((choice: string, index: number) => add(`Choice ${'ABCD'[index]}`, choice))
    add('Correct choice', 'ABCD'[value.correctIndex])
    add('Explanation', value.explanation)
    for (const [index, feedback] of Object.entries(value.choiceFeedback ?? {})) add(`Feedback for ${'ABCD'[Number(index)]}`, feedback)
  }
  else {
    add('Title', value.title)
    add('Statement', value.statement)
    add('Starter code', value.starterCode, true)
    add('Reference solution', value.referenceSolution, true)
    value.tests.forEach((test: Record<string, string>, index: number) =>
      add(`Test ${index + 1}`, `${test.expression} is ${test.expected}${test.feedback ? `\n# ${test.feedback}` : ''}`, true))
  }
  return fields
}

// The fields that differ, before and after; all of them for an added or removed item.
export function editFields(edit: SuggestedEdit): EditField[] {
  const before = lines(edit.kind, edit.action === 'add' ? null : edit.before as Item)
  const after = lines(edit.kind, edit.action === 'remove' ? null : edit.after as Item)
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((label) => {
    const was = before.get(label)
    const is = after.get(label)
    if (was?.text === is?.text) return []
    return [{ label, before: was?.text ?? null, after: is?.text ?? null, code: (is ?? was)!.code }]
  })
}

export function editTitle(edit: SuggestedEdit): string {
  const verb = { replace: 'Change', remove: 'Remove', add: 'Add' }[edit.action]
  if (edit.kind === 'details') return 'Change the module\'s name, summary and keywords'
  if (edit.kind === 'block') return edit.action === 'add' ? 'Add a block' : `${verb} block ${edit.index + 1}`
  if (edit.kind === 'hint') return `${verb} hint ${edit.index + 1}`
  if (edit.kind === 'question') return `${verb} a quiz question`
  return edit.action === 'add' ? 'Add an exercise' : `${verb} the exercise "${edit.before.title}"`
}
