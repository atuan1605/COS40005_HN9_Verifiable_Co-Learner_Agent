import { mistakeAnalysisSchema } from '../../shared/mistake-analysis'
import type { LanguageModel, StructuredModelResult } from '../language-model'
import { asData, dataRule } from './student-data'

export interface CoLearnerContext {
  evidenceRef: string
  exercise: string
  code: string
  failedTests: readonly { name: string, expected: string, actual: string, feedback?: string }[]
  weakSpotCount: number | null
}

export interface CoLearner {
  analyse: (context: CoLearnerContext, signal: AbortSignal) => Promise<StructuredModelResult>
}

const instructions = [
  'You are the Co-learner, a private diagnostic step for a first-year Python course.',
  'Write up to three brief plain-language observations about why these verified checks failed.',
  'Use the supplied evidence reference for every observation. Only describe what the evidence supports.',
  'Supply no source code, fixed code, answers, or instructions for the Teacher. Suggested focus is advisory.',
  dataRule,
].join(' ')

export function createCoLearner(analyse: NonNullable<LanguageModel['analyse']>): CoLearner {
  return {
    analyse(context, signal) {
      const prompt = [
        `Evidence reference: ${context.evidenceRef}`,
        `Exercise: ${context.exercise}`,
        context.weakSpotCount === null ? 'The module has no recorded weak spot.' : `The module is a weak spot with ${context.weakSpotCount} unresolved mistakes.`,
        'Submitted code:',
        asData(context.code),
        'Verified failed checks:',
        ...context.failedTests.flatMap(test => [
          `Check: ${test.name}. Expected: ${test.expected}.`,
          `Actual: ${asData(test.actual)}`,
          ...(test.feedback ? [`Lecturer feedback: ${test.feedback}`] : []),
        ]),
      ].join('\n')
      return analyse(instructions, prompt, mistakeAnalysisSchema, signal)
    },
  }
}
