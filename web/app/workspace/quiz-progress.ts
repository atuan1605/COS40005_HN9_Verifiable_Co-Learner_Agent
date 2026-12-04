// How far a student is through a module's quiz, said on the quiz's header so they can tell
// without opening it.

import type { QuizQuestionView, QuizSelection } from '#shared/turn'

export interface QuizProgress {
  total: number
  right: number
  // Answered, but only wrongly so far: these can be tried again.
  retry: number
  untried: number
}

export interface QuizProgressPart {
  text: string
  tone: 'plain' | 'right' | 'retry'
}

export function quizProgress(questions: readonly QuizQuestionView[]): QuizProgress {
  const right = questions.filter(question => question.result?.correct).length
  const retry = questions.filter(question => question.result && !question.result.correct).length
  return { total: questions.length, right, retry, untried: questions.length - right - retry }
}

// "2 questions" before any answer; then "1 of 3 right · 1 to retry · 1 not tried",
// leaving out the parts that are zero.
export function quizProgressText(progress: QuizProgress): QuizProgressPart[] {
  if (progress.right + progress.retry === 0) {
    return [{ text: `${progress.total} ${progress.total === 1 ? 'question' : 'questions'}`, tone: 'plain' }]
  }
  const parts: QuizProgressPart[] = [{ text: `${progress.right} of ${progress.total} right`, tone: 'right' }]
  if (progress.retry) parts.push({ text: `${progress.retry} to retry`, tone: 'retry' })
  if (progress.untried) parts.push({ text: `${progress.untried} not tried`, tone: 'plain' })
  return parts
}

// What Check answer records: the chosen answer of an unanswered question, or of a
// wrongly answered one being retried for Mastery. Choosing alone records nothing.
export function quizCheck(question: QuizQuestionView, chosen: number | null, retrying: boolean): QuizSelection | null {
  if (chosen === null) return null
  if (question.result !== null && !retrying) return null
  return { questionId: question.id, choice: chosen, practice: retrying }
}
