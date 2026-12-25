import { describe, expect, it } from 'vitest'
import { containsMoveIdentifier, stripMoveLabel } from '../../server/agents'

describe('stripMoveLabel', () => {
  it.each([
    'teacher [answer_question]: Loops repeat.',
    '[hint_level_2] Loops repeat.',
    'Approved move: explain_concept\n\nLoops repeat.',
    'answer_question: Loops repeat.',
    'hint_level_1\nLoops repeat.',
    '**[hint_level_1]** Loops repeat.',
    '**Approved move:** `explain_concept`.\nLoops repeat.',
    'Teacher: [advance_to_module:variables]: Loops repeat.',
    'Approved move: hint_level_2\nteacher [hint_level_2]: Loops repeat.',
  ])('cuts the label from %j', (text) => {
    expect(stripMoveLabel(text)).toBe('Loops repeat.')
  })

  it.each([
    'Loops repeat.',
    'teacher: Loops repeat.',
    '[1] Loops repeat.',
    '**Answer the question:** what repeats?',
    'answer_question is the name of your function.',
    'Loops repeat. [hint_level_1]',
  ])('leaves %j as it is', (text) => {
    expect(stripMoveLabel(text)).toBe(text)
  })

  it('keeps the markdown of the words after the label', () => {
    expect(stripMoveLabel('[answer_question]: **Loops** repeat.')).toBe('**Loops** repeat.')
  })

  it('leaves nothing of a reply that is only a label', () => {
    expect(stripMoveLabel('Approved move: continue_plan')).toBe('')
    expect(containsMoveIdentifier('Approved move: continue_plan')).toBe(true)
  })
})
