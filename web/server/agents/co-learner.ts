import { chatAnalysisSchema, mistakeAnalysisSchema } from '../../shared/mistake-analysis'
import type { LanguageModel, StructuredModelResult } from '../language-model'
import { asData, dataRule } from './student-data'

export type CoLearnerContext = {
  evidenceRef: string
  weakSpotCount: number | null
} & (
  | { source: 'submission', exercise: string, code: string, failedTests: readonly { name: string, expected: string, actual: string, feedback?: string }[] }
  | { source: 'run', exercise: string, error: { type: string | null, message: string } }
  | { source: 'quiz_answer', quiz: { questionId: string, prompt: string, choice: number, answer: string, feedback?: string } }
  | { source: 'student_message', exercise: string, text: string }
)

export interface CoLearner {
  analyse: (context: CoLearnerContext, signal: AbortSignal) => Promise<StructuredModelResult>
}

const instructions = [
  'You are the Co-learner, a private diagnostic agent for a first-year Python course.',
  'Write up to three brief plain-language observations about the supplied student work.',
  'Use the supplied evidence reference for every observation. Only describe what the evidence supports.',
  'Supply no source code, fixed code, answers, or instructions for the Teacher agent. Suggested focus is advisory.',
  dataRule,
].join(' ')

export function createCoLearner(analyse: NonNullable<LanguageModel['analyse']>): CoLearner {
  return {
    analyse(context, signal) {
      const prompt = [
        `Evidence reference: ${context.evidenceRef}`,
        context.weakSpotCount === null ? 'The module has no recorded weak spot.' : `The module is a weak spot with ${context.weakSpotCount} unresolved mistakes.`,
        ...evidencePrompt(context),
      ].join('\n')
      if (context.source === 'student_message') {
        return analyse(`${instructions} For a chat message, observe only mistakes evident in the student's own proposed work. Return no observations if the work is correct or there is too little information.`, prompt, chatAnalysisSchema, signal)
      }
      return analyse(instructions, prompt, mistakeAnalysisSchema, signal)
    },
  }
}

function evidencePrompt(context: CoLearnerContext): string[] {
  if (context.source === 'student_message') {
    return [`Exercise: ${context.exercise}`, 'Student message:', asData(context.text)]
  }
  if (context.source === 'quiz_answer') {
    const { quiz } = context
    return [
      `Quiz question: ${quiz.prompt}`,
      `Chosen wrong answer: ${asData(quiz.answer)}`,
      ...(quiz.feedback ? [`Lecturer feedback for this choice: ${quiz.feedback}`] : []),
    ]
  }
  if (context.source === 'run') {
    return [
      `Exercise: ${context.exercise}`,
      'This is an observed editor error. No exercise checks were run.',
      `Error type: ${asData(context.error.type ?? 'Unknown')}`,
      `Error message: ${asData(context.error.message)}`,
    ]
  }
  return [
    `Exercise: ${context.exercise}`,
    'Submitted code:',
    asData(context.code),
    'Verified failed checks:',
    ...context.failedTests.flatMap(test => [
      `Check: ${test.name}. Expected: ${test.expected}.`,
      `Actual: ${asData(test.actual)}`,
      ...(test.feedback ? [`Lecturer feedback: ${test.feedback}`] : []),
    ]),
  ]
}
