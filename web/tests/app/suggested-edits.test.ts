import { describe, expect, it } from 'vitest'
import { applyEdit, editState, undoEdit, type AppliedEdit } from '../../app/lecturer/suggested-edits'
import type { AssistantModule, SuggestedEdit } from '../../shared/assistant'

const tests = ['test_1', 'test_2', 'test_3'].map(name => ({ name, expression: 'x', expected: '1' })) as any
const exercise = (id: string) => ({ id, title: id, statement: 'S', starterCode: '', tests, referenceSolution: 'x = 1' })
const text = (markdown: string) => ({ type: 'text' as const, markdown })
const module = (): AssistantModule => ({
  id: 'm', part: 'P', name: 'Name', summary: 'S', keywords: ['a'],
  content: {
    materials: [text('One'), text('Two')],
    quiz: [{ id: 'q', prompt: 'P?', choices: ['a', 'b', 'c', 'd'], correctIndex: 0, explanation: 'E' }],
    exercises: ['a', 'b', 'c'].map(exercise),
    hintLadder: ['h1', 'h2', 'h3'],
  },
})

// The server's copy of an item, its keys written in another order.
const reordered = <T extends object>(item: T) => Object.fromEntries(Object.entries(item).reverse()) as T

const replaceBlock: SuggestedEdit = { action: 'replace', kind: 'block', index: 0, before: reordered(text('One')), after: text('Uno') }
const apply = (on: AssistantModule, edit: SuggestedEdit) => applyEdit(on, edit, { newId: () => 'exercise_new' }) as AppliedEdit

describe('a suggested edit', () => {
  it('replaces the item it was made for, and undoes', () => {
    const on = module()
    expect(editState(on, replaceBlock)).toBe('ready')
    const applied = apply(on, replaceBlock)
    expect(on.content!.materials).toEqual([text('Uno'), text('Two')])
    expect(undoEdit(on, applied)).toBe(true)
    expect(on).toEqual(module())
  })

  it('is stale once the item has been edited, and its undo ends the same way', () => {
    const on = module()
    on.content!.hintLadder[1] = 'mine'
    const hint: SuggestedEdit = { action: 'replace', kind: 'hint', index: 1, before: 'h2', after: 'theirs' }
    expect(editState(on, hint)).toBe('stale')
    expect(apply(on, hint)).toBeNull()
    const applied = apply(on, replaceBlock)
    ;(on.content!.materials[0] as { markdown: string }).markdown = 'Mine'
    expect(undoEdit(on, applied)).toBe(false)
    expect(on.content!.materials[0]).toEqual(text('Mine'))
  })

  it('follows a block that only moved', () => {
    const on = module()
    on.content!.materials.reverse()
    apply(on, replaceBlock)
    expect(on.content!.materials).toEqual([text('Two'), text('Uno')])
  })

  it('adds a block after the one it followed, and an exercise with an id of its own', () => {
    const on = module()
    on.content!.materials.unshift(text('Zero'))
    applyEdit(on, { action: 'add', kind: 'block', index: 1, after: text('New') }, { newId: () => '', follows: text('One') })
    expect(on.content!.materials.map(block => (block as { markdown: string }).markdown)).toEqual(['Zero', 'One', 'New', 'Two'])
    const { id: _, ...added } = exercise('d')
    const applied = apply(on, { action: 'add', kind: 'exercise', after: added })
    expect(on.content!.exercises.map(item => item.id)).toEqual(['a', 'b', 'c', 'exercise_new'])
    expect(undoEdit(on, applied)).toBe(true)
    expect(on.content!.exercises).toHaveLength(3)
  })

  it('removes an item and puts it back, but never below what a module needs', () => {
    const on = module()
    const remove: SuggestedEdit = { action: 'remove', kind: 'exercise', before: exercise('b') }
    expect(editState(on, remove)).toBe('too_few')
    on.content!.exercises.push(exercise('d'))
    const applied = apply(on, remove)
    expect(on.content!.exercises.map(item => item.id)).toEqual(['a', 'c', 'd'])
    undoEdit(on, applied)
    expect(on.content!.exercises.map(item => item.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('has nothing to apply to once the item or module is gone', () => {
    expect(editState(null, replaceBlock)).toBe('gone')
    expect(editState(module(), { action: 'replace', kind: 'exercise', before: exercise('z'), after: exercise('z') })).toBe('gone')
  })
})
