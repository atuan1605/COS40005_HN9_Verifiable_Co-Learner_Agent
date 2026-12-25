import type { z } from 'zod'
import { materialsText } from '../../shared/materials'
import type { InterviewAnalysis } from '../../shared/interview'
import type { RuleCheck } from '../../shared/turn'
import { callWithin } from '../bounded-call'
import type { Course } from '../course'
import type { LanguageModel, ModelTokenUsage } from '../language-model'
import type { StoredInterviewTurn } from '../storage/interview-store'
import type { StoredSubmission } from '../storage/submission-store'
import type { ModuleState } from '../../shared/turn'
import {
  checkInterviewAnalysis,
  checkInterviewQuestion,
  interviewAnalysisSchema,
  interviewQuestionSchema,
  type InterviewQuestionScope,
} from '../verify-shield'
import { preparedQuestions } from './prepared-questions'
import { analysisInstructions, courseText, questionInstructions, submissionsText, turnsText } from './prompts'

// The student is waiting for a question; the analysis is written outside their request.
const questionTimeoutMs = 15_000
const analysisTimeoutMs = 60_000

export interface QuestionInput {
  course: Course
  // Each module's state for the student. A module left out is closed.
  moduleStates: Readonly<Record<string, ModuleState>>
  // Every submission of the student; the Interviewer reads the latest of each exercise.
  submissions: readonly StoredSubmission[]
  // The turns so far, in order.
  turns: readonly StoredInterviewTurn[]
  // The question to ask, one-based, and how many the Interview asks.
  number: number
  total: number
}

export type AnalysisInput = Pick<QuestionInput, 'course' | 'submissions' | 'turns'>

// One VerifyShield ruling, for the decision log. The last rule check is the deciding one.
export interface InterviewRuling {
  // `prepared`: the ruling on a prepared question, not on the model's own.
  source: 'model' | 'prepared'
  decision: 'allow' | 'trim' | 'block'
  checks: RuleCheck[]
}

export interface AskedQuestion {
  question: string
  moduleId: string
  // The module was closed to the student.
  notYetStudied: boolean
  prepared: boolean
  // In order. Empty only if nothing was ruled.
  rulings: InterviewRuling[]
  // Both null when no call reported any.
  tokens: ModelTokenUsage
}

export interface WrittenAnalysis {
  // Null when the model failed or the VerifyShield blocked it: record it as failed.
  analysis: InterviewAnalysis | null
  // Empty after a timeout or model error, since there was nothing to rule on.
  rulings: InterviewRuling[]
  tokens: ModelTokenUsage
}

export interface Interviewer {
  askQuestion: (input: QuestionInput) => Promise<AskedQuestion>
  writeAnalysis: (input: AnalysisInput) => Promise<WrittenAnalysis>
}

export function createInterviewer(model: LanguageModel, options: { questionTimeoutMs?: number, analysisTimeoutMs?: number } = {}): Interviewer {
  // Null for a timeout or a model error.
  async function call(timeout: number, instructions: string, prompt: string, schema: z.ZodType) {
    const result = await callWithin(timeout, async (signal) => {
      if (!model.analyse) throw new Error('The model has no structured call.')
      return model.analyse(instructions, prompt, schema, signal)
    })
    return result.status === 'ok' ? result.value : null
  }

  return {
    async askQuestion(input) {
      const scope = questionScope(input.course, input.submissions)
      const prompt = [
        `Question ${input.number} of ${input.total}.`,
        'The course:',
        courseText(input.course, input.moduleStates),
        'The student\'s latest submitted code:',
        submissionsText(input.course, input.submissions),
        'The Interview so far:',
        turnsText(input.turns),
      ].join('\n\n')
      const rulings: InterviewRuling[] = []
      let tokens: ModelTokenUsage = { input: null, output: null }
      const asked = (question: string, moduleId: string, prepared: boolean): AskedQuestion => ({
        question, moduleId, prepared, rulings, tokens,
        notYetStudied: (input.moduleStates[moduleId] ?? 'closed') === 'closed',
      })

      let refusal = ''
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const reply = await call(options.questionTimeoutMs ?? questionTimeoutMs, questionInstructions, prompt + refusal, interviewQuestionSchema)
        if (!reply) break
        tokens = added(tokens, reply.tokens)
        const verdict = checkInterviewQuestion(reply.output, scope)
        rulings.push({ source: 'model', decision: verdict.decision, checks: verdict.checks })
        if (verdict.question) return asked(verdict.question.question, verdict.question.moduleId, false)
        refusal = `\n\nYour last question was refused by the rule ${verdict.checks.at(-1)!.ruleId}. Ask one that keeps every instruction.`
      }

      for (const candidate of preparedQuestions(input)) {
        const verdict = checkInterviewQuestion(candidate, scope)
        if (!verdict.question) continue
        rulings.push({ source: 'prepared', decision: verdict.decision, checks: verdict.checks })
        return asked(verdict.question.question, verdict.question.moduleId, true)
      }
      throw new Error('No prepared question passes the Interview checks.')
    },

    async writeAnalysis(input) {
      const prompt = [
        'The course\'s modules:',
        courseText(input.course),
        'The student\'s latest submitted code:',
        submissionsText(input.course, input.submissions),
        'The Interview:',
        turnsText(input.turns),
      ].join('\n\n')
      const reply = await call(options.analysisTimeoutMs ?? analysisTimeoutMs, analysisInstructions, prompt, interviewAnalysisSchema)
      if (!reply) return { analysis: null, rulings: [], tokens: { input: null, output: null } }
      const verdict = checkInterviewAnalysis(reply.output, { modules: input.course.modules, turns: input.turns })
      return {
        analysis: verdict.analysis,
        rulings: [{ source: 'model', decision: verdict.decision, checks: verdict.checks }],
        tokens: reply.tokens,
      }
    },
  }
}

function questionScope(course: Course, submissions: readonly StoredSubmission[]): InterviewQuestionScope {
  const exercises = course.studyModules.flatMap(module => module.exercises)
  return {
    moduleIds: course.modules.map(module => module.id),
    referenceSolutions: exercises.map(exercise => exercise.referenceSolution),
    studentCode: submissions.map(submission => submission.code),
    shownText: [
      ...course.studyModules.map(module => materialsText(module.materials)),
      ...exercises.flatMap(exercise => [exercise.statement, exercise.starterCode]),
    ],
    outOfCourseKeywords: course.scope.outOfCourseKeywords,
  }
}

function added(total: ModelTokenUsage, more: ModelTokenUsage): ModelTokenUsage {
  const sum = (a: number | null, b: number | null) => a === null && b === null ? null : (a ?? 0) + (b ?? 0)
  return { input: sum(total.input, more.input), output: sum(total.output, more.output) }
}
