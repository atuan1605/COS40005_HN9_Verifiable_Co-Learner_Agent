import type { ActivityRow } from '../activity-recorder'
import { learningPattern } from '../learning-pattern'
import { gatherLearningRecords, type StudentRecords } from '../learning-pattern/gather'
import type { Agents, AnsweredQuizResult, SubmissionCheck, TeacherContext } from '../agents'
import { learningContextWithRecords, type ActivityAnalysis, type ChatAnalysis, type SupportSign } from '../co-learner'
import { roadmapForStanding, type Course, type Exercise, type StudyModule } from '../course'
import { weakSpotFor, type LearningPattern } from '../learning-pattern'
import { planProgress, planStepTitle, type LearningPlan, type PlanProgress, type PlanRecords } from '../learning-plan'
import type { StoredMessage } from '../storage/conversation-store'
import type { CourseStanding } from '../student-model'
import { chooseStudyStep, type StudyStep } from '../study-suggestion'
import type { RunOutput, SubmissionStanding } from '../../shared/turn'
import type { TurnEnvironment, TurnModel } from './turn-environment'

// What one turn knows about its student, and the reads every event shares.

// Where the student is: a module and an exercise in one course. The course is the one read for
// this turn, so every helper that has the placement reads the same course.
export interface Placement {
  course: Course
  module: StudyModule
  exercise: Exercise
}

// The student, where they are, and the stores that hold their records.
export interface StudentPlace {
  studentId: string
  placement: Placement
  environment: TurnEnvironment
}

// One student's turn. The standing is taken again when the turn adds evidence.
export interface StudentTurn extends StudentPlace {
  standing: CourseStanding
  model: TurnModel
}

// A turn on which the Teacher can be asked.
export type TeachingTurn = StudentTurn & { model: { agents: Agents } }

export function canTeach(turn: StudentTurn): turn is TeachingTurn {
  return turn.model.agents !== null
}

export interface SeenWork {
  // The Co-learner's Support sign, only on a check-in after a Quiet period.
  supportSign?: SupportSign
  draft: string | null
  runOutput: RunOutput | null
  submission: SubmissionCheck | null
  submissionEvidenceRef?: string
  activityAnalysis?: ActivityAnalysis
  chatAnalysis?: ChatAnalysis
  // The quiz answer stored in this turn, null on any other event. Only the
  // answer just made can count as this turn's mistake.
  quizAnswer: { correct: boolean, questionId: string, choice: number } | null
}

// The student saw and did nothing on this turn: the fields an opening turn or a
// plan call hands the Teacher.
export function noSeenWork(): SeenWork {
  return { draft: null, runOutput: null, submission: null, quizAnswer: null }
}

export function failedTest(seen: SeenWork): boolean {
  return seen.submission?.results.some(result => !result.passed) ?? false
}

export function wrongQuizAnswer(seen: SeenWork): boolean {
  return seen.quizAnswer !== null && !seen.quizAnswer.correct
}

export function turnClock(environment: TurnEnvironment): Date {
  return environment.now?.() ?? new Date()
}

export function hanoiCalendarDay(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) => {
    const value = parts.find(item => item.type === type)?.value
    if (!value) throw new Error('The Hanoi calendar day could not be read.')
    return value
  }
  return `${part('year')}-${part('month')}-${part('day')}`
}

// The turn scope the Co-learner's operations take.
export function learningScope({ studentId, placement }: Pick<StudentPlace, 'studentId' | 'placement'>) {
  return { studentId, courseId: placement.course.id, moduleId: placement.module.id, exercise: placement.exercise }
}

// The Co-learner's Learning context for this place, with the records it was built from.
export function learningRecordsAndContext(place: StudentPlace, exclude: { messageId?: string, quizQuestionId?: string } = {}) {
  const { placement, environment } = place
  return learningContextWithRecords(learningScope(place), {
    course: placement.course,
    courseHistoryId: environment.courseHistoryId,
    sources: { ...environment, stateVersions: environment.stateVersions ?? undefined },
    excludeMessageId: exclude.messageId,
    excludeQuizQuestionId: exclude.quizQuestionId,
  })
}

export async function teacherContext(turn: StudentTurn, seen: SeenWork): Promise<TeacherContext> {
  return (await teacherContextWithRecords(turn, seen)).context
}

// The Teacher's context and the one read of the student's records its figures come from.
export async function teacherContextWithRecords(turn: StudentTurn, seen: SeenWork): Promise<{ context: TeacherContext, records: StudentRecords }> {
  const { studentId, placement, standing, environment } = turn
  const [messages, { context: learning, records }] = await Promise.all([
    environment.conversations.messages(studentId, placement.module.id),
    learningRecordsAndContext(turn, { messageId: seen.chatAnalysis?.message.id, quizQuestionId: seen.quizAnswer?.questionId }),
  ])
  const context: TeacherContext = {
    learning,
    quizAnswer: quizAnswerFor(placement.module, seen.quizAnswer),
    moduleId: placement.module.id,
    exercises: placement.module.exercises.map(exercise => ({ id: exercise.id, title: exercise.title })),
    quiz: placement.module.quiz.map(question => ({ id: question.id, prompt: question.prompt })),
    materials: placement.module.materials.map(block => ({ ...block })),
    ...(placement.course.extraMaterials?.length ? { extraMaterials: placement.course.extraMaterials.map(item => item.title) } : {}),
    hintLadder: [...placement.module.hintLadder],
    exercise: {
      id: placement.exercise.id,
      title: placement.exercise.title,
      statement: placement.exercise.statement,
      starterCode: placement.exercise.starterCode,
      tests: placement.exercise.tests.map(test => ({ ...test })),
    },
    draft: seen.draft,
    runOutput: seen.runOutput,
    submission: copySubmission(seen.submission),
    submissionStanding: submissionStanding(placement.exercise.id, seen, records),
    conversation: messages.map(message => ({
      author: message.author,
      text: textWithQuote(message),
      approvedMove: message.approvedMove,
    })),
    // Mastery stays out: the Teacher looks it up with get_student_mastery.
    roadmap: roadmapForStanding(placement.course, standing).map(({ mastery: _mastery, ...module }) => module),
    plan: planContext(placement.module, await planStateFor(turn, { pattern: learning.learningPattern, records })),
    // Told even after the student has dismissed the dialog, for as long as the rules choose it.
    studySuggestion: await studyStepFor(turn, records.allActivity)
      .then(step => step ? { sentence: step.sentence, moduleId: step.moduleId } : null),
    passages: [],
    researchFindings: { findings: [] },
    ...(seen.supportSign ? { supportSign: { ...seen.supportSign } } : {}),
  }
  return { context, records }
}

// What the Teacher is told of the plan in force: its steps in the student's
// words with what is done and where they are, and what happened since the last
// revision.
function planContext(module: StudyModule, state: PlanState | null): TeacherContext['plan'] {
  if (!state) return null
  return {
    revision: state.plan.revision,
    agreed: state.plan.agreedAt !== null,
    steps: state.plan.steps.map((step, index) => ({
      kind: step.kind,
      ref: step.ref,
      title: planStepTitle(step, module),
      done: state.progress.done[index] ?? false,
      current: index === state.progress.currentStep,
      ...(step.reading?.documentTitle && step.reading.section !== undefined
        ? { reading: { passageId: step.reading.passageId, documentTitle: step.reading.documentTitle, section: step.reading.section, page: step.reading.page ?? null } }
        : {}),
    })),
    triggers: [...state.progress.triggers],
    approachAwaitingTry: state.progress.approachAwaitingTry,
  }
}

// This turn's Quiz answer in the Teacher's answered-quiz shape, or null on any other event. An
// unanswered question yields nothing, so its correct choice never leaves the server.
function quizAnswerFor(
  module: StudyModule,
  current: SeenWork['quizAnswer'],
): (AnsweredQuizResult & { questionId: string }) | null {
  if (!current) return null
  const question = module.quiz.find(item => item.id === current.questionId)
  if (!question) return null
  return {
    questionId: question.id,
    prompt: question.prompt,
    choice: current.choice,
    chosenAnswer: question.choices[current.choice],
    correctIndex: question.correctIndex,
    correct: current.correct,
    explanation: question.explanation,
    feedback: question.choiceFeedback?.[current.choice as 0 | 1 | 2 | 3] ?? null,
  }
}

function textWithQuote(message: StoredMessage): string {
  return message.quote ? `${message.quote.text}\n${message.text}` : message.text
}

// This turn's submission, else the latest one stored. A refused submission was never checked.
function submissionStanding(exerciseId: string, seen: SeenWork, records: StudentRecords): SubmissionStanding {
  if (seen.submission) return failedTest(seen) ? 'failed' : 'passed'
  const checked = records.submissions.filter(row => row.exerciseId === exerciseId && row.outcome !== 'refused')
  if (checked.length === 0) return 'none'
  const latest = checked.reduce((last, row) => Date.parse(row.time) >= Date.parse(last.time) ? row : last)
  return latest.outcome === 'passed' ? 'passed' : 'failed'
}

function copySubmission(submission: SubmissionCheck | null): SubmissionCheck | null {
  if (!submission) return null
  return {
    code: submission.code,
    results: submission.results.map(result => ({ ...result })),
  }
}

interface PlanState {
  plan: LearningPlan
  progress: PlanProgress
}

// What a step has already read of the student's records. Whatever is missing is read.
export interface ReadRecords {
  records?: StudentRecords
  pattern?: LearningPattern
  activity?: readonly ActivityRow[]
}

// The student's records of the module, as the plan reads them to tell what is done.
export async function planRecordsFor(turn: StudentPlace, read: ReadRecords = {}): Promise<PlanRecords> {
  const { studentId, placement, environment } = turn
  const moduleId = placement.module.id
  const exerciseIds = new Set(placement.module.exercises.map(exercise => exercise.id))
  // With neither the records nor the pattern, one read serves the pattern and the rest.
  const records = read.records ?? (read.pattern ? undefined : await studentRecords(turn))
  const pattern = read.pattern ?? learningPattern(records!)
  const [quizRows, submissions, activity] = await Promise.all([
    records
      ? records.quizAnswers.filter(answer => answer.moduleId === moduleId)
      : environment.quizAnswers.forStudentModule(studentId, moduleId),
    records
      ? records.submissions
      : environment.submissions.forStudent(studentId).then(rows => rows.map(row => ({ ...row, time: row.createdAt }))),
    records?.allActivity ?? read.activity ?? environment.activity.forStudent(studentId),
  ])
  return {
    // A right retry answers the question for the plan, as a right first answer does.
    quizAnswers: quizRows.flatMap(row => [
      { questionId: row.questionId, correct: row.correct, time: row.time },
      ...(row.retry?.correct ? [{ questionId: row.questionId, correct: true, time: row.retry.time }] : []),
    ]),
    submissions: submissions
      .filter(row => row.moduleId === moduleId)
      .map(row => ({ exerciseId: row.exerciseId, outcome: row.outcome, time: row.time })),
    activity: activity
      .filter(event => event.moduleId === moduleId || (typeof event.payload.exerciseId === 'string' && exerciseIds.has(event.payload.exerciseId)))
      .map(event => ({ type: event.type, time: event.time, payload: event.payload })),
    materialsSeconds: pattern.materialsSeconds.find(item => item.moduleId === moduleId)?.seconds ?? 0,
    weakSpot: weakSpotFor(pattern, moduleId),
  }
}

// The plan in force for the module and how far the student's records say it has got. `known` is
// the plan row when the caller has read it.
export async function planStateFor(turn: StudentPlace, read: ReadRecords & { known?: LearningPlan | null } = {}): Promise<PlanState | null> {
  const { studentId, placement, environment } = turn
  const plan = read.known === undefined ? await environment.plans?.latest(studentId, placement.module.id) : read.known
  // A plan whose steps were all retired (ADR 0015) is not in force.
  if (!plan || plan.allStepsRetired) return null
  const records = await planRecordsFor(turn, read)
  return { plan, progress: planProgress(plan, records, placement.course.failuresBeforeRevision) }
}

// One read of the student's records in the turn's course, nothing written. Never kept past the
// step that asked for it: after a write, read again.
export function studentRecords(turn: StudentPlace): Promise<StudentRecords> {
  const { studentId, placement, environment } = turn
  return gatherLearningRecords(environment, studentId, placement.course)
}

// The one step the fixed rules choose from the student's activity log for this course, or null
// when no situation is true. Nothing is written: the log is not evidence.
export async function studyStepFor(turn: StudentTurn, activity?: readonly ActivityRow[]): Promise<StudyStep | null> {
  const { studentId, placement, standing, environment } = turn
  return chooseStudyStep({
    course: placement.course,
    rows: [...activity ?? await environment.activity.forStudent(studentId)],
    currentModuleId: placement.module.id,
    currentExerciseId: placement.exercise.id,
    unlockedModuleIds: standing.unlockedModuleIds,
  })
}

export function nameOfModule(course: Course, id: string): string {
  const named = course.modules.find(item => item.id === id)
  if (!named) throw new Error(`Study module ${id} is missing from the course module list.`)
  return named.name
}
