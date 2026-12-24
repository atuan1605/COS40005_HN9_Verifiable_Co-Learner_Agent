import { errorKinds, type ErrorKind } from '../../shared/error-kind'
import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { MistakeTarget } from '../../shared/learning-pattern'
import type { AnsweredQuizResult } from '../agents'
import { callWithin } from '../bounded-call'
import type { Course, StudyModule } from '../course'
import { learningPattern as patternOf, weakSpotFailures as failuresOf, type LearningPattern, type LearningPatternRecords, type WeakSpotFailure } from '../learning-pattern'
import { gatherLearningRecords, type LearningPatternSources, type StudentRecords } from '../learning-pattern/gather'
import { readCheckedChat, type MistakeAnalysisStore, type MistakeRecordRow } from '../storage/mistake-analysis-store'
import type { QuizAnswerRow } from '../storage/quiz-answer-store'
import type { LearningStateSourceStore } from '../storage/learning-state-source-store'
import type { PlanningBrief } from './planning-brief'
import type { CoLearnerScope } from './scope'
import { stateVersion } from './state-version'

// How long the Recurring mistakes read may take before the turn goes on without them.
const recurringMistakesReadMs = 1_000

// The contract version the Teacher's side reads. Adding an optional field keeps it; removing,
// renaming or changing a field's meaning bumps it and needs an adapter.
export const learningContextVersion = 2

// What the Co-learner hands the Teacher about the student for one turn. Built from the records at
// the start of the turn, without a cache.
export interface LearningContext {
  contractVersion: typeof learningContextVersion
  // Opaque equality-only fingerprint of the source records and course history.
  stateVersion?: string
  // The student's learning pattern in the whole course.
  learningPattern: LearningPattern
  // Up to three recent checked analyses of the student's messages on this exercise, newest first.
  earlierMessageAnalyses: readonly MistakeAnalysis[]
  // The unresolved failures behind the pattern's weak spots, each tagged verified (a failed
  // Submission or wrong Quiz answer) or provisional (a failed Run or a checked student message).
  // Optional. The propose prompt names each failure's provenance.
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
  // Recurring mistakes in the course, from Mistake records. Optional.
  // Empty when the student has none, or when the read is unavailable. The propose prompt lists them
  // unless the unavailable marker is set. The render prompt does not.
  recurringMistakes?: readonly RecurringMistake[]
  // Set when the Recurring mistakes read failed or passed its one-second limit. The turn still proceeds.
  recurringMistakesUnavailable?: boolean
}

export type EarlierQuizAnswer = AnsweredQuizResult & { questionId: string }

// Fixed-rule standing of one Recurring mistake. A model never sets it.
export type RecurringMistakeStanding = 'verified' | 'provisional' | 'resolved'

// One kind of Mistake record seen at least twice in one module.
export interface RecurringMistake {
  moduleId: string
  kind: ErrorKind
  targets: readonly MistakeTarget[]
  // Ids of the Mistake records, oldest by the time the student made them.
  recordRefs: readonly string[]
  firstSeen: string
  lastSeen: string
  standing: RecurringMistakeStanding
}

export interface LearningContextInput {
  course: Pick<Course, 'id' | 'modules' | 'studyModules' | 'masteryThreshold'>
  courseHistoryId?: number | null
  // The stores the pattern and the earlier records are read through. One the turn does not hold
  // contributes nothing.
  sources: LearningPatternSources & { stateVersions?: LearningStateSourceStore }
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
// after their one-second read limit. A failed or slow Recurring-mistakes read falls back to none
// with an unavailable marker and does not fail the turn.
export async function learningContext(scope: CoLearnerScope, input: LearningContextInput): Promise<LearningContext> {
  return (await learningContextWithRecords(scope, input)).context
}

// The Learning context and the records it was built from, so a caller's other figures describe
// the same records as its State version. The records are the server's: they never enter a prompt.
export async function learningContextWithRecords(scope: CoLearnerScope, input: LearningContextInput): Promise<{ context: LearningContext, records: StudentRecords }> {
  // Independent store requests need a stable bracket: a concurrent append must
  // never label newly read records with the earlier watermark. Fail rather than
  // claim a consistent version after three continuously changing reads.
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = await input.sources.stateVersions?.read(scope.studentId, scope.courseId)
    const read = await readLearningContext(scope, input)
    if (!input.sources.stateVersions) return read
    const after = await input.sources.stateVersions.read(scope.studentId, scope.courseId)
    if (stateVersion(scope, before) !== stateVersion(scope, after)) continue
    const version = stateVersion(scope, {
      course: input.course,
      courseHistoryId: input.courseHistoryId ?? null,
      sources: before,
    })
    return { records: read.records, context: { ...read.context, stateVersion: version } }
  }
  throw new Error('Learning state changed during the read. Please try again.')
}

async function readLearningContext(scope: CoLearnerScope, input: LearningContextInput): Promise<{ context: LearningContext, records: StudentRecords }> {
  const checkedChat = readCheckedChat(input.sources.analysisRuns, scope.studentId, scope.courseId)
  const mistakeRead = readMistakeRecords(input.sources.analysisRuns, scope.studentId, scope.courseId)
  const [records, chats, quizRows, mistakes] = await Promise.all([
    gatherLearningRecords(input.sources, scope.studentId, input.course, checkedChat),
    checkedChat,
    quizRowsFor(scope, input.sources),
    mistakeRead,
  ])
  const module = input.course.studyModules.find(item => item.id === scope.moduleId)
  const context: LearningContext = {
    contractVersion: learningContextVersion,
    learningPattern: patternOf(records),
    weakSpotFailures: failuresOf(records),
    earlierMessageAnalyses: earlierAnalyses(scope, chats, input.excludeMessageId),
    earlierQuizAnswers: earlierQuizAnswers(module, quizRows, input.excludeQuizQuestionId),
    mistakeAnalysis: input.mistakeAnalysis ?? null,
    analysisUnavailable: input.analysisUnavailable ?? false,
    planningBrief: input.planningBrief ?? null,
    recurringMistakes: mistakes.unavailable ? [] : recurringMistakesOf(records, mistakes.records),
    recurringMistakesUnavailable: mistakes.unavailable,
  }
  return { context, records }
}

// A store with no Mistake-record read contributes none. A failed or slow read is unavailable, and
// never fails the turn: the learning-pattern read above is what rejects.
async function readMistakeRecords(
  store: MistakeAnalysisStore | undefined,
  studentId: string,
  courseId: string,
): Promise<{ records: MistakeRecordRow[], unavailable: boolean }> {
  if (!store?.mistakeRecords) return { records: [], unavailable: false }
  const read = store.mistakeRecords
  // An abort means the deadline already won. Settling that rejection keeps it from going unhandled.
  const result = await callWithin(recurringMistakesReadMs, signal => read(studentId, courseId, signal).catch((error: unknown) => {
    if (signal.aborted) return []
    throw error
  }))
  if (result.status !== 'ok') return { records: [], unavailable: true }
  return {
    records: result.value.filter(record => record.studentId === studentId && record.courseId === courseId),
    unavailable: false,
  }
}

// Two or more Mistake records with the same module and kind are one Recurring mistake. One is none.
// A later pass or right answer is read from the same records as the learning pattern, so the two
// cannot disagree about what has since been passed.
function recurringMistakesOf(patternRecords: LearningPatternRecords, records: readonly MistakeRecordRow[]): RecurringMistake[] {
  const passes = laterPasses(patternRecords)
  const groups = new Map<string, MistakeRecordRow[]>()
  for (const record of records) {
    if (!targetOf(record)) continue
    const key = `${record.moduleId}\u0000${record.errorKind}`
    const group = groups.get(key)
    if (group) group.push(record)
    else groups.set(key, [record])
  }
  return [...groups]
    .filter(([, group]) => group.length >= 2)
    .map(([, group]) => recurringMistake(group, passes, patternRecords))
    .sort((left, right) => left.moduleId.localeCompare(right.moduleId) || errorKinds.indexOf(left.kind) - errorKinds.indexOf(right.kind))
}

function recurringMistake(
  records: readonly MistakeRecordRow[],
  passes: readonly Pass[],
  patternRecords: LearningPatternRecords,
): RecurringMistake {
  const ordered = [...records].sort((left, right) =>
    timeValue(seenTime(left, patternRecords)) - timeValue(seenTime(right, patternRecords)) || left.id.localeCompare(right.id))
  const targets: MistakeTarget[] = []
  for (const record of ordered) {
    const target = targetOf(record)
    if (target && !targets.some(item => item.kind === target.kind && item.id === target.id)) targets.push(target)
  }
  const first = ordered[0]!
  const last = ordered[ordered.length - 1]!
  return {
    moduleId: first.moduleId,
    kind: first.errorKind,
    targets,
    recordRefs: ordered.map(record => record.id),
    firstSeen: seenTime(first, patternRecords),
    lastSeen: seenTime(last, patternRecords),
    standing: standingOf(ordered, targets, passes, patternRecords),
  }
}

// When the student made the mistake: the Submission, the message, or the activity event. The row's
// own clock is the insert, which for a chat record is after the reply, so a pass in between would
// otherwise look earlier than a mistake the student had already made.
function seenTime(record: MistakeRecordRow, patternRecords: LearningPatternRecords): string {
  if (record.source === 'submission') {
    const submission = patternRecords.submissions.find(item => item.id === record.evidenceRef)
    if (submission) return submission.time
  }
  if (record.source === 'student_message') {
    const message = patternRecords.chatMistakes?.find(item => item.evidenceRef === record.evidenceRef)
    if (message) return message.time
  }
  if (record.source === 'run' || record.source === 'quiz_answer' || record.source === 'snapshot') {
    const eventType = record.source === 'run' ? 'run_finished' : record.source === 'quiz_answer' ? 'quiz_answered' : 'editor_snapshot'
    const event = patternRecords.activity.find(item => item.type === eventType && item.payload.eventId === record.evidenceRef)
    if (event) return event.time
  }
  return record.recordedAt
}

interface Pass {
  moduleId: string
  target: MistakeTarget
  time: string
}

// A passing Submission clears an exercise. A right Quiz answer, including a later practice answer,
// clears a question. A finished Run clears neither.
function laterPasses(records: LearningPatternRecords): Pass[] {
  const passes: Pass[] = []
  for (const submission of records.submissions) {
    if (submission.outcome === 'passed') {
      passes.push({ moduleId: submission.moduleId, target: { kind: 'exercise', id: submission.exerciseId }, time: submission.time })
    }
  }
  for (const answer of records.quizAnswers) {
    if (answer.correct) passes.push({ moduleId: answer.moduleId, target: { kind: 'question', id: answer.questionId }, time: answer.time })
    if (answer.retry?.correct) passes.push({ moduleId: answer.moduleId, target: { kind: 'question', id: answer.questionId }, time: answer.retry.time })
  }
  for (const event of records.activity) {
    if (event.type !== 'quiz_answered' || event.payload.correct !== true) continue
    const moduleId = typeof event.payload.moduleId === 'string' ? event.payload.moduleId : event.moduleId
    const questionId = typeof event.payload.questionId === 'string' ? event.payload.questionId : null
    if (!moduleId || !questionId) continue
    passes.push({ moduleId, target: { kind: 'question', id: questionId }, time: event.time })
  }
  return passes
}

function standingOf(
  records: readonly MistakeRecordRow[],
  targets: readonly MistakeTarget[],
  passes: readonly Pass[],
  patternRecords: LearningPatternRecords,
): RecurringMistakeStanding {
  const moduleId = records[0]?.moduleId
  const resolved = targets.length > 0 && targets.every((target) => {
    const latest = Math.max(...records.filter(record => sameTarget(record, target)).map(record => timeValue(seenTime(record, patternRecords))))
    return passes.some(pass => pass.moduleId === moduleId && pass.target.kind === target.kind && pass.target.id === target.id && timeValue(pass.time) > latest)
  })
  if (resolved) return 'resolved'
  return records.some(record => record.source === 'submission' || record.source === 'quiz_answer') ? 'verified' : 'provisional'
}

function sameTarget(record: MistakeRecordRow, target: MistakeTarget): boolean {
  const own = targetOf(record)
  return own?.kind === target.kind && own.id === target.id
}

function targetOf(record: MistakeRecordRow): MistakeTarget | null {
  if (record.questionId) return { kind: 'question', id: record.questionId }
  if (record.exerciseId) return { kind: 'exercise', id: record.exerciseId }
  return null
}

function timeValue(time: string): number {
  const parsed = Date.parse(time)
  return Number.isNaN(parsed) ? 0 : parsed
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
