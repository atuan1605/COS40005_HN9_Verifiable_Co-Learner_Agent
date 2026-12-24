import { describe, expect, it } from 'vitest'
import type { QuizQuestionView } from '#shared/turn'
import { quizCheck, quizProgress, quizProgressText } from '../../app/workspace/quiz-progress'

function question(id: string, result: 'right' | 'wrong' | null): QuizQuestionView {
  return {
    id,
    prompt: id,
    choices: ['a', 'b', 'c', 'd'],
    result: result === null
      ? null
      : { choice: 0, correct: result === 'right', correctIndex: result === 'right' ? 0 : null, explanation: null },
  }
}

describe('quiz progress', () => {
  it('counts right, to-retry and untried questions', () => {
    const questions = [question('q1', 'right'), question('q2', 'wrong'), question('q3', null)]
    expect(quizProgress(questions)).toEqual({ total: 3, right: 1, retry: 1, untried: 1 })
  })

  it('names only the question count before any answer', () => {
    expect(quizProgressText(quizProgress([question('q1', null), question('q2', null)]))).toEqual([
      { text: '2 questions', tone: 'plain' },
    ])
  })

  it('names one question in the singular', () => {
    expect(quizProgressText(quizProgress([question('q1', null)]))).toEqual([
      { text: '1 question', tone: 'plain' },
    ])
  })

  it('leaves out the parts that are zero once answering has started', () => {
    expect(quizProgressText(quizProgress([question('q1', 'right'), question('q2', 'right')]))).toEqual([
      { text: '2 of 2 right', tone: 'right' },
    ])
    expect(quizProgressText(quizProgress([question('q1', 'wrong'), question('q2', null), question('q3', 'right')]))).toEqual([
      { text: '1 of 3 right', tone: 'right' },
      { text: '1 to retry', tone: 'retry' },
      { text: '1 not tried', tone: 'plain' },
    ])
  })
})

describe('quiz check', () => {
  it('records nothing until an answer is chosen', () => {
    expect(quizCheck(question('q1', null), null, false)).toBeNull()
  })

  it('records the chosen answer of an unanswered question', () => {
    expect(quizCheck(question('q1', null), 2, false)).toEqual({ questionId: 'q1', choice: 2, practice: false })
  })

  it('records nothing for an answered question that is not being retried', () => {
    expect(quizCheck(question('q1', 'wrong'), 1, false)).toBeNull()
  })

  it('records a retry of a wrong answer as practice', () => {
    expect(quizCheck(question('q1', 'wrong'), 1, true)).toEqual({ questionId: 'q1', choice: 1, practice: true })
  })
})
