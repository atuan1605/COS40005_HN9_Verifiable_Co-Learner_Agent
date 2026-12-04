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

function blockGaps(block: MaterialBlock): number {
  switch (block.type) {
    case 'text': return Number(unwritten(block.markdown, newBlocks.text.markdown))
    case 'code': return Number(unwritten(block.code, newBlocks.code.code))
    case 'image': return Number(unwritten(block.url, newBlocks.image.url)) + Number(unwritten(block.alt, newBlocks.image.alt))
    case 'video': return Number(unwritten(block.url, newBlocks.video.url)) + Number(unwritten(block.title, newBlocks.video.title))
  }
}

// How many fields each step of a module leaves empty. A module with no study content has only
// its details.
export function stepGaps(module: EditableModule, parts: readonly string[]): Record<EditorStep, number> {
  const content = module.content
  return {
    details: Number(blank(module.name)) + Number(blank(module.summary)) + Number(!parts.includes(module.part)),
    materials: content
      ? (content.materials.length ? content.materials.reduce((sum, block) => sum + blockGaps(block), 0) : 1)
      : 0,
    quiz: content
      ? content.quiz.reduce((sum, question) => sum + Number(blank(question.prompt)) + Number(blank(question.explanation))
        + question.choices.filter(blank).length, 0)
      : 0,
    exercises: content
      ? content.exercises.reduce((sum, exercise) => sum + Number(blank(exercise.title)) + Number(blank(exercise.statement))
        + Number(blank(exercise.referenceSolution)), 0)
      : 0,
    hints: content ? content.hintLadder.filter(blank).length : 0,
  }
}

export function totalGaps(module: EditableModule, parts: readonly string[]): number {
  return Object.values(stepGaps(module, parts)).reduce((sum, count) => sum + count, 0)
}

// The room the edit panel's heading needs to be read, below its top edge.
const headingRoom = 64

// Whether choosing a module or step should scroll the edit panel into view: its top is hidden
// under the pinned header and save bar (`clearance`, from the top of the screen), or so far
// down that its heading is not fully on screen. All values are in CSS pixels.
export function panelOutOfView(top: number, clearance: number, viewportHeight: number): boolean {
  return top < clearance || top + headingRoom > viewportHeight
}
