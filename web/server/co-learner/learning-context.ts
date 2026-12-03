import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { AnsweredQuizResult } from '../agents'
import type { Course, StudyModule } from '../course'
import { learningPattern as patternOf, weakSpotFailures as failuresOf, type LearningPattern, type WeakSpotFailure } from '../learning-pattern'
import { gatherLearningRecords, type LearningPatternSources } from '../learning-pattern/gather'
import { readCheckedChat } from '../storage/mistake-analysis-store'
import type { QuizAnswerRow } from '../storage/quiz-answer-store'
import type { PlanningBrief } from './planning-brief'
import type { CoLearnerScope } from './scope'

// The contract version the Teacher's side reads. Adding an optional field keeps it; removing,
// renaming or changing a field's meaning bumps it and needs an adapter.
export const learningContextVersion = 1

// What the Co-learner hands the Teacher about the student for one turn. Built from the records at
// the start of the turn: no cache and no state version.
export interface LearningContext {
  contractVersion: typeof learningContextVersion
  // The student's learning pattern in the whole course.
  learningPattern: LearningPattern
  // Up to three recent checked analyses of the student's messages on this exercise, newest first.
  earlierMessageAnalyses: readonly MistakeAnalysis[]
  // The unresolved failures behind the pattern's weak spots, each tagged verified (a failed
  // Submission or wrong Quiz answer) or provisional (a failed Run or a checked student message).
  // Optional, so the contract stays at version 1.
  weakSpotFailures?: readonly WeakSpotFailure[]
  // The module's earlier answered quiz questions, in the Teacher's answered-quiz shape, each with
  // its question id. The answer given this turn is not part of it.
  earlierQuizAnswers: readonly EarlierQuizAnswer[]
  // This turn's checked analysis, when an operation produced one.
  mistakeAnalysis: MistakeAnalysis | null
  // Set when this turn's analysis timed out, failed or was blocked; the Teacher answers without it.
  analysisUnavailable: boolean
  // The Planning brief, or null on a turn that writes none.
  planningBrief: PlanningBrief | null
}

export type EarlierQuizAnswer = AnsweredQuizResult & { questionId: string }

export interface LearningContextInput {
  course: Pick<Course, 'id' | 'modules' | 'studyModules'>
  // The stores the pattern and the earlier records are read through. One the turn does not hold
  // contributes nothing.
  sources: LearningPatternSources
  // The chat message analysed this turn, left out of the earlier analyses.
  excludeMessageId?: string
  // The quiz question answered this turn, left out of the earlier answers.
  excludeQuizQuestionId?: string
  // Joined when the existing operations have produced them.
  mistakeAnalysis?: MistakeAnalysis | null
  analysisUnavailable?: boolean
  planningBrief?: PlanningBrief | null
}

// The Learning context for a turn. A failed read of the learning pattern or the quiz answers fails
// the turn; an empty pattern is never substituted. The earlier message analyses fall back to none
// after their one-second read limit.
export async function learningContext(scope: CoLearnerScope, input: LearningContextInput): Promise<LearningContext> {
  const checkedChat = readCheckedChat(input.sources.analysisRuns, scope.studentId, scope.courseId)
  const [records, chats, quizRows] = await Promise.all([
    gatherLearningRecords(input.sources, scope.studentId, input.course, checkedChat),
    checkedChat,
    quizRowsFor(scope, input.sources),
  ])
  const module = input.course.studyModules.find(item => item.id === scope.moduleId)
  return {
    contractVersion: learningContextVersion,
    learningPattern: patternOf(records),
    weakSpotFailures: failuresOf(records),
    earlierMessageAnalyses: earlierAnalyses(scope, chats, input.excludeMessageId),
    earlierQuizAnswers: earlierQuizAnswers(module, quizRows, input.excludeQuizQuestionId),
    mistakeAnalysis: input.mistakeAnalysis ?? null,
    analysisUnavailable: input.analysisUnavailable ?? false,
    planningBrief: input.planningBrief ?? null,
  }
}

async function quizRowsFor(scope: CoLearnerScope, sources: LearningPatternSources): Promise<readonly QuizAnswerRow[]> {
  return await sources.quizAnswers?.forStudentModule(scope.studentId, scope.moduleId) ?? []
}

function earlierAnalyses(
  scope: CoLearnerScope,
  chats: readonly { moduleId: string, exerciseId: string, evidenceRef: string, checkedAt: string, analysis: MistakeAnalysis }[],
  excludeMessageId: string | undefined,
): MistakeAnalysis[] {
  return chats
    .filter(record => record.moduleId === scope.moduleId && record.exerciseId === scope.exercise.id
      && record.evidenceRef !== excludeMessageId)
    .sort((left, right) => Date.parse(right.checkedAt) - Date.parse(left.checkedAt) || right.checkedAt.localeCompare(left.checkedAt))
    .slice(0, 3)
    .map(record => record.analysis)
}

function earlierQuizAnswers(
  module: StudyModule | undefined,
  rows: readonly QuizAnswerRow[],
  excludeQuestionId: string | undefined,
): EarlierQuizAnswer[] {
  if (!module) return []
  return module.quiz.flatMap((question) => {
    if (question.id === excludeQuestionId) return []
    const row = rows.find(answer => answer.questionId === question.id)
    return row ? [quizResult(row, question)] : []
  })
}

// One answered question in the Teacher's shape. Only answered questions become results, so an
// unanswered question's correct choice never reaches a prompt.
function quizResult(
  row: QuizAnswerRow,
  question: StudyModule['quiz'][number],
): EarlierQuizAnswer {
  return {
    questionId: question.id,
    prompt: question.prompt,
    choice: row.choice,
    correctIndex: question.correctIndex,
    correct: row.correct,
    explanation: question.explanation,
    feedback: question.choiceFeedback?.[row.choice as 0 | 1 | 2 | 3] ?? null,
  }
}
