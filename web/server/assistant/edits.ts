import { z } from 'zod'
import { maxSuggestedEdits, type AssistantModule, type SuggestedEdit } from '../../shared/assistant'
import { exerciseSchema, materialBlockSchema, quizQuestionSchema } from '../course'

// The model names each change by item. Here the server fills in what it replaces from the module
// it was sent, keeps the ids, and leaves out any change that breaks the course spec's shape or
// reaches past what a Suggested edit may touch.

const fewestExercises = 3

const details = z.strictObject({ name: z.string(), summary: z.string(), keywords: z.array(z.string()) })
const block = materialBlockSchema.refine(item =>
  (item.type === 'text' && item.markdown.trim() !== '') || (item.type === 'code' && item.code.trim() !== ''))
const position = z.int().min(0)
const id = z.string()
const record = z.record(z.string(), z.unknown())

const proposal = z.union([
  z.object({ action: z.literal('replace'), kind: z.literal('details'), after: details }),
  z.object({ action: z.literal('replace'), kind: z.literal('block'), index: position, after: block }),
  z.object({ action: z.literal('replace'), kind: z.literal('question'), id, after: record }),
  z.object({ action: z.literal('replace'), kind: z.literal('exercise'), id, after: record }),
  z.object({ action: z.literal('replace'), kind: z.literal('hint'), index: z.union([z.literal(0), z.literal(1), z.literal(2)]), after: z.string() }),
  z.object({ action: z.literal('remove'), kind: z.literal('block'), index: position }),
  z.object({ action: z.literal('remove'), kind: z.literal('exercise'), id }),
  z.object({ action: z.literal('add'), kind: z.literal('block'), index: position, after: block }),
  z.object({ action: z.literal('add'), kind: z.literal('exercise'), after: record }),
])

export function suggestedEdits(proposed: readonly unknown[], module: AssistantModule | null): { edits: SuggestedEdit[], leftOut: number } {
  const edits: SuggestedEdit[] = []
  for (const item of proposed) {
    if (!module || edits.length === maxSuggestedEdits) break
    const parsed = proposal.safeParse(item)
    const edit = parsed.success ? suggestedEdit(parsed.data, module, edits) : null
    if (edit) edits.push(edit)
  }
  return { edits, leftOut: proposed.length - edits.length }
}

// `accepted` is what the reply already holds: each edit can be applied on its own, so what two
// removals would leave together still has to be a module the spec accepts.
function suggestedEdit(change: z.infer<typeof proposal>, module: AssistantModule, accepted: readonly SuggestedEdit[]): SuggestedEdit | null {
  if (change.kind === 'details') {
    const { name, summary, keywords } = module
    return { action: 'replace', kind: 'details', before: { name, summary, keywords }, after: change.after }
  }
  const content = module.content
  if (!content) return null
  const removed = (kind: 'block' | 'exercise') => accepted.filter(edit => edit.action === 'remove' && edit.kind === kind).length

  if (change.kind === 'block') {
    if (change.action === 'add') {
      const after = change.after
      if (change.index > content.materials.length || (after.type !== 'text' && after.type !== 'code')) return null
      return { action: 'add', kind: 'block', index: change.index, after }
    }
    const before = content.materials[change.index]
    if (before?.type !== 'text' && before?.type !== 'code') return null
    if (change.action === 'remove') {
      return content.materials.length - removed('block') > 1 ? { action: 'remove', kind: 'block', index: change.index, before } : null
    }
    const after = change.after
    if ((after.type !== 'text' && after.type !== 'code') || after.type !== before.type) return null
    return { action: 'replace', kind: 'block', index: change.index, before, after }
  }

  if (change.kind === 'hint') {
    const before = content.hintLadder[change.index]
    return before === undefined ? null : { action: 'replace', kind: 'hint', index: change.index, before, after: change.after }
  }

  if (change.kind === 'question') {
    const before = content.quiz.find(question => question.id === change.id)
    if (!before) return null
    const after = quizQuestionSchema.safeParse({ id: before.id, ...change.after })
    if (!after.success || after.data.id !== before.id) return null
    return { action: 'replace', kind: 'question', before, after: after.data }
  }

  if (change.action === 'add') {
    // The editor, not the model, gives a new exercise its id.
    const after = exerciseSchema.safeParse({ ...change.after, id: 'new' })
    if (!after.success) return null
    const { id: _, ...exercise } = after.data
    return { action: 'add', kind: 'exercise', after: exercise }
  }
  const before = content.exercises.find(exercise => exercise.id === change.id)
  if (!before) return null
  if (change.action === 'remove') {
    return content.exercises.length - removed('exercise') > fewestExercises ? { action: 'remove', kind: 'exercise', before } : null
  }
  const after = exerciseSchema.safeParse({ id: before.id, ...change.after })
  if (!after.success || after.data.id !== before.id) return null
  return { action: 'replace', kind: 'exercise', before, after: after.data }
}
