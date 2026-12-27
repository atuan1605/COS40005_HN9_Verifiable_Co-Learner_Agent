import type { ModuleItem } from '#shared/assistant'
import type { MaterialBlock } from '#shared/turn'

// The pure parts of the Course editor: its steps, moving items, renaming a part, and counting the
// fields a module still leaves empty. The server's validation stays the authority on publishing;
// these counts only point the lecturer at what is left.

export const editorSteps = [
  { key: 'details', label: 'Details', icon: 'i-lucide-file-text' },
  { key: 'materials', label: 'Materials', icon: 'i-lucide-book-open' },
  { key: 'quiz', label: 'Quiz', icon: 'i-lucide-circle-help' },
  { key: 'exercises', label: 'Exercises', icon: 'i-lucide-code' },
  { key: 'hints', label: 'Hints', icon: 'i-lucide-lightbulb' },
] as const

export type EditorStep = typeof editorSteps[number]['key']

// What a new block starts with. Saving a draft refuses an empty block field, so a new block
// carries these until the lecturer writes over them; the counts below still treat them as empty.
export const newBlocks = {
  text: { type: 'text', markdown: 'New text' },
  code: { type: 'code', code: 'print(1)' },
  image: { type: 'image', url: 'https://example.com/image.png', alt: 'Description of the image' },
  video: { type: 'video', url: 'https://www.youtube.com/watch?v=kqtD5dpn9C8', title: 'Video' },
} as const satisfies { [Type in MaterialBlock['type']]: Extract<MaterialBlock, { type: Type }> }

export const placeholderImageUrl = newBlocks.image.url

export function newBlock(type: MaterialBlock['type']): MaterialBlock {
  return { ...newBlocks[type] }
}

// The shape of a module as the editor holds it: mutable, with the fields the counts read.
export interface EditableModule {
  name: string
  part: string
  summary: string
  content?: {
    materials: MaterialBlock[]
    quiz: { prompt: string, choices: string[], explanation: string }[]
    exercises: { title: string, statement: string, referenceSolution: string }[]
    hintLadder: string[]
  }
}

// A copy of the list with one item moved by delta places, or the list itself when it cannot move.
export function moveItem<T>(items: readonly T[], index: number, delta: number): T[] {
  const next = index + delta
  if (next < 0 || next >= items.length || index < 0 || index >= items.length) return [...items]
  const copy = [...items]
  const [item] = copy.splice(index, 1)
  copy.splice(next, 0, item!)
  return copy
}

// Modules name their part by text, so a renamed part takes its modules with it.
export function renamePart(parts: string[], modules: { part: string }[], index: number, name: string) {
  const previous = parts[index]
  if (previous === undefined || previous === name) return
  parts[index] = name
  for (const module of modules) {
    if (module.part === previous) module.part = name
  }
}

const blank = (value: string | undefined) => !value || value.trim() === ''

// An empty field, or one still holding the new block's starter text.
const unwritten = (value: string | undefined, starter: string) => blank(value) || value === starter

// The fields of a block that are still to write, named as the lecturer sees them.
function blockFields(block: MaterialBlock): string[] {
  const named = (fields: [string, boolean][]) => fields.filter(([, empty]) => empty).map(([name]) => name)
  switch (block.type) {
    case 'text': return named([['text', unwritten(block.markdown, newBlocks.text.markdown)]])
    case 'code': return named([['code', unwritten(block.code, newBlocks.code.code)]])
    case 'image': return named([['image address', unwritten(block.url, newBlocks.image.url)], ['description', unwritten(block.alt, newBlocks.image.alt)]])
    // The starter address is a real video the course uses, so only an untouched block counts it.
    case 'video': return named([
      ['video address', blank(block.url) || (block.url === newBlocks.video.url && block.title === newBlocks.video.title)],
      ['title', unwritten(block.title, newBlocks.video.title)],
    ])
  }
}

// One item of a module that leaves fields empty, in the order the steps show them. `at` is the
// item's position in its own list.
export interface EmptyItem {
  step: EditorStep
  at: number
  fields: string[]
}

export function emptyItems(module: EditableModule, parts: readonly string[]): EmptyItem[] {
  const items: EmptyItem[] = []
  const add = (step: EditorStep, at: number, fields: string[]) => {
    if (fields.length) items.push({ step, at, fields })
  }
  const missing = (fields: [string, string | undefined][]) => fields.filter(([, value]) => blank(value)).map(([name]) => name)
  add('details', 0, [...missing([['name', module.name], ['summary', module.summary]]), ...(parts.includes(module.part) ? [] : ['part'])])
  const content = module.content
  if (!content) return items
  if (!content.materials.length) add('materials', 0, ['materials'])
  content.materials.forEach((block, at) => add('materials', at, blockFields(block)))
  content.quiz.forEach((question, at) => add('quiz', at, missing([
    ['question', question.prompt],
    ...question.choices.map((choice, index): [string, string] => [`choice ${'ABCD'[index]}`, choice]),
    ['explanation', question.explanation],
  ])))
  content.exercises.forEach((exercise, at) => add('exercises', at, missing([
    ['title', exercise.title], ['statement', exercise.statement], ['reference solution', exercise.referenceSolution],
  ])))
  content.hintLadder.forEach((hint, at) => add('hints', at, missing([['text', hint]])))
  return items
}

// How many fields each step of a module leaves empty. A module with no study content has only
// its details.
export function stepGaps(module: EditableModule, parts: readonly string[]): Record<EditorStep, number> {
  const gaps: Record<EditorStep, number> = { details: 0, materials: 0, quiz: 0, exercises: 0, hints: 0 }
  for (const item of emptyItems(module, parts)) gaps[item.step] += item.fields.length
  return gaps
}

export function totalGaps(module: EditableModule, parts: readonly string[]): number {
  return Object.values(stepGaps(module, parts)).reduce((sum, count) => sum + count, 0)
}

// The step that shows an item of a module.
export function stepOfItem(kind: ModuleItem['kind']): EditorStep {
  return ({ details: 'details', block: 'materials', question: 'quiz', exercise: 'exercises', hint: 'hints' } as const)[kind]
}

// An item of a module as the lecturer knows it.
export function itemLabel(module: { content?: { exercises: readonly { id: string }[], quiz: readonly { id: string }[] } }, item: ModuleItem): string {
  switch (item.kind) {
    case 'details': return 'Details'
    case 'block': return `Block ${item.index + 1}`
    case 'hint': return `Hint ${item.index + 1}`
    case 'question': return `Question ${(module.content?.quiz.findIndex(question => question.id === item.id) ?? -1) + 1}`
    case 'exercise': return `Exercise ${(module.content?.exercises.findIndex(exercise => exercise.id === item.id) ?? -1) + 1}`
  }
}

// The room the edit panel's heading needs to be read, below its top edge.
const headingRoom = 64

// Whether choosing a module or step should scroll the edit panel into view: its top is hidden
// under the pinned header and save bar (`clearance`, from the top of the screen), or so far
// down that its heading is not fully on screen. All values are in CSS pixels.
export function panelOutOfView(top: number, clearance: number, viewportHeight: number): boolean {
  return top < clearance || top + headingRoom > viewportHeight
}
