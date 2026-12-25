import type { ActivityRow } from '../activity-recorder'
import { stripMoveLabel } from '../agents'
import { presentedRoadmap, type Course, type Exercise, type StudyModule } from '../course'
import { learningPattern, type LearningPattern, type MistakeTarget } from '../learning-pattern'
import { planView, type LearningPlan } from '../learning-plan'
import type { StoredMessage } from '../storage/conversation-store'
import type { QuizAnswerRow } from '../storage/quiz-answer-store'
import type { CourseStanding } from '../student-model'
import { visibleStudySuggestion } from '../study-suggestion'
import type { ConversationMessage, CurrentExercise, LearningPlanView, ProgressView, QuizQuestionView, RedrawState, StudySuggestionView, TurnEvent, TurnTrace, WeakSpotCard } from '../../shared/turn'
import { nameOfModule, planStateFor, studentRecords, studyStepFor, turnClock, type Placement, type StudentTurn } from './student-turn'

// The screen state a turn answers with. Nothing here decides anything or writes a record.

export type TurnState = Omit<RedrawState, 'notice'>

export type InnerEvent = Exclude<TurnEvent, { type: 'state' }> | { type: 'state', state: TurnState }

// The state event that ends most turns: the workspace as the records now stand.
export async function redrawn(
  turn: StudentTurn,
  shown: { mode?: 'learn' | null, pattern?: LearningPattern, trace?: TurnTrace } = {},
): Promise<InnerEvent> {
  const state = await redraw(turn, shown.mode, shown.pattern)
  return { type: 'state', state: shown.trace ? { ...state, trace: shown.trace } : state }
}

async function redraw(turn: StudentTurn, mode: 'learn' | null = null, pattern?: LearningPattern): Promise<TurnState> {
  const { studentId, placement, standing, environment } = turn
  // A turn that already holds the pattern only needs the log; any other reads the records once.
  const records = pattern ? undefined : await studentRecords(turn)
  const seen = pattern ?? learningPattern(records!)
  const activity = records?.allActivity ?? await environment.activity.forStudent(studentId)
  const [messages, displayName, quizAnswers, learningPlan, suggestion] = await Promise.all([
    environment.conversations.messages(studentId, placement.module.id),
    environment.conversations.displayName(studentId),
    environment.quizAnswers.forStudentModule(studentId, placement.module.id),
    presentedPlan(turn, { pattern: seen, records, activity }),
    studySuggestionFor(turn, activity),
  ])
  return composeState(placement, standing, messages, displayName, mode, quizAnswers, seen, learningPlan, suggestion)
}

// The plan as the student sees it, with its steps marked done from their records.
export async function presentedPlan(turn: StudentTurn, read: Parameters<typeof planStateFor>[1]): Promise<LearningPlanView | null> {
  const { placement } = turn
  const state = await planStateFor(turn, read)
  return state ? planView(state.plan, placement.module, state.progress) : null
}

// The step as the dialog shows it: null once this episode of it was dismissed.
export async function studySuggestionFor(turn: StudentTurn, activity?: readonly ActivityRow[]): Promise<StudySuggestionView | null> {
  const { studentId, environment } = turn
  const step = await studyStepFor(turn, activity)
  if (!step) return null
  const dismissed = await environment.studySuggestions.dismissed(studentId)
  return visibleStudySuggestion(step, dismissed, turnClock(environment))
}

export function composeState(
  placement: Placement,
  standing: CourseStanding,
  messages: readonly StoredMessage[],
  displayName: string,
  mode: 'learn' | null,
  quizAnswers: readonly QuizAnswerRow[],
  pattern: LearningPattern,
  learningPlan: LearningPlanView | null = null,
  studySuggestion: StudySuggestionView | null = null,
): TurnState {
  const weakSpotCards = weakSpotCardsFor(pattern, placement)
  return {
    displayName,
    course: placement.course.title,
    courseDescription: placement.course.description,
    courseExtraMaterials: placement.course.extraMaterials,
    courseRoadmap: presentedRoadmap(placement.course, standing),
    masteryThreshold: placement.course.masteryThreshold,
    weakSpots: weakSpotTexts(weakSpotCards),
    weakSpotCards,
    progress: presentedProgress(placement.course, pattern),
    learningPlan,
    studySuggestion,
    workingArea: {
      mode,
      moduleId: placement.module.id,
      moduleName: nameOfModule(placement.course, placement.module.id),
      materials: placement.module.materials.map(block => ({ ...block })),
      exercise: presentExercise(placement.exercise),
      exercises: placement.module.exercises.map(choice => ({
        id: choice.id,
        title: choice.title,
      })),
      quiz: presentQuiz(placement.module, quizAnswers),
    },
    conversation: messages.map(message => presentMessage(message, displayName)),
  }
}

// The pattern's weak spots in plain words: for each module, how many mistakes
// are still open and the exercise or quiz question each sits on, named from the
// course, so the student is told what to work on without any ids.
function weakSpotTexts(cards: readonly WeakSpotCard[]): string[] {
  return cards.map(card => `In ${card.moduleName}: ${card.count} mistakes still open, on ${joinList(card.targets)}.`)
}

function weakSpotCardsFor(pattern: LearningPattern, placement: Placement): WeakSpotCard[] {
  return pattern.weakSpots.map(spot => ({
    moduleId: spot.moduleId,
    moduleName: nameOfModule(placement.course, spot.moduleId),
    count: spot.count,
    targets: spot.targets.map(target => targetText(placement.course, spot.moduleId, target)),
  }))
}

function targetText(course: Course, moduleId: string, target: MistakeTarget): string {
  const module = course.studyModules.find(item => item.id === moduleId)
  if (target.kind === 'exercise') {
    const exercise = module?.exercises.find(item => item.id === target.id)
    return exercise ? `the exercise "${exercise.title}"` : `the exercise ${target.id}`
  }
  const question = module?.quiz.find(item => item.id === target.id)
  return question ? `the quiz question "${question.prompt}"` : `the quiz question ${target.id}`
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

// The exercises the student has passed, with the verified attempts each took:
// the learning pattern's counts, named from the course, in course order. Mastery
// is the roadmap's; no review signal and no raw activity event reaches here.
function presentedProgress(course: Course, pattern: LearningPattern): ProgressView {
  const attempts = new Map(pattern.exerciseAttempts.filter(item => item.passed).map(item => [item.exerciseId, item.attempts]))
  return {
    completedExercises: course.studyModules.flatMap(module =>
      module.exercises.flatMap((exercise) => {
        const taken = attempts.get(exercise.id)
        return taken === undefined
          ? []
          : [{ moduleId: module.id, moduleName: nameOfModule(course, module.id), exerciseId: exercise.id, title: exercise.title, attempts: taken }]
      })),
  }
}

function presentQuiz(
  module: StudyModule,
  quizAnswers: readonly QuizAnswerRow[],
): QuizQuestionView[] {
  return module.quiz.map((question) => {
    const answered = quizAnswers.find(row => row.questionId === question.id)
    // The latest choice: the latest retry of a wrong first answer, or the first answer.
    const choice = answered?.retry?.choice ?? answered?.choice
    const solved = Boolean(answered && (answered.correct || answered.retry?.correct))
    const feedback = !solved && choice !== undefined ? question.choiceFeedback?.[choice as 0 | 1 | 2 | 3] : undefined
    return {
      id: question.id,
      prompt: question.prompt,
      choices: question.choices,
      ...(answered && !solved ? { canPractise: true } : {}),
      // The correct choice and the explanation are attached only once the
      // student has chosen it, so a question they can still retry never
      // reveals them (ADR 0019).
      result: answered && choice !== undefined
        ? {
            choice,
            correctIndex: solved ? question.correctIndex : null,
            correct: solved,
            explanation: solved ? question.explanation : null,
            ...(feedback ? { feedback } : {}),
          }
        : null,
    }
  })
}

function presentMessage(message: StoredMessage, displayName: string): ConversationMessage {
  const speaker = message.author === 'event' && isSubmissionSummary(message.text)
    ? { name: 'Practice check', role: 'Result' }
    : message.author === 'event' && isQuizSummary(message.text)
      ? { name: 'Quiz', role: 'Result' }
      : {
          student: { name: displayName, role: 'Student' },
          teacher: { name: 'Teacher', role: 'Teacher' },
          event: { name: 'Exercise', role: 'Marker' },
        }[message.author]

  return {
    id: message.id,
    author: message.author,
    name: speaker.name,
    role: message.author === 'teacher' ? teacherMoveLabel(message.approvedMove) : speaker.role,
    // A Teacher message stored before labels were cut may still start with a move name.
    text: message.author === 'teacher' ? stripMoveLabel(message.text) : message.text,
    exerciseId: message.exerciseId,
    approvedMove: message.approvedMove,
    openInLearn: message.author === 'teacher'
      && (message.approvedMove === 'explain_concept' || message.approvedMove === 'answer_question'),
    ...(message.createdAt ? { createdAt: message.createdAt } : {}),
    ...(message.quote ? { quote: message.quote } : {}),
    ...(message.readingSuggestion ? { readingSuggestion: message.readingSuggestion } : {}),
  }
}

function teacherMoveLabel(approvedMove: string | null): string {
  if (approvedMove === 'redirect_to_module') return 'Not yet'
  if (approvedMove === 'explain_concept') return 'Explanation'
  if (approvedMove === 'answer_question') return 'Answer'
  if (approvedMove?.startsWith('hint_level_')) return 'Hint'
  if (approvedMove === 'explain_mistake') return 'Mistake'
  if (approvedMove === 'reveal_answer') return 'Answer revealed'
  if (approvedMove?.startsWith('advance_to_module:')) return 'Next module'
  if (approvedMove === 'stay_and_practise') return 'Keep practising'
  if (approvedMove === 'revise_plan') return 'Plan revised'
  if (approvedMove === 'continue_plan') return 'Check-in'
  return ''
}

function presentExercise(exercise: Exercise): CurrentExercise {
  return {
    id: exercise.id,
    title: exercise.title,
    statement: exercise.statement,
    starterCode: exercise.starterCode,
    // Test feedback is the lecturer's, sent only in the course preview.
    tests: [
      { name: exercise.tests[0].name, expression: exercise.tests[0].expression, expected: exercise.tests[0].expected },
      { name: exercise.tests[1].name, expression: exercise.tests[1].expression, expected: exercise.tests[1].expected },
      { name: exercise.tests[2].name, expression: exercise.tests[2].expression, expected: exercise.tests[2].expected },
    ],
  }
}

export function submissionSummary(results: readonly { passed: boolean }[]): string {
  const passed = results.filter(result => result.passed).length
  return `${passed}/${results.length} tests passed`
}

function isSubmissionSummary(text: string): boolean {
  return /^\d+\/\d+ tests passed$/.test(text)
}

// e.g. "Quiz 2: chose C, wrong". The number is the question's place in the
// module's quiz; the letter is the choice.
export function quizEventText(number: number, choice: number, correct: boolean): string {
  return `Quiz ${number}: chose ${'ABCD'[choice]}, ${correct ? 'right' : 'wrong'}`
}

function isQuizSummary(text: string): boolean {
  return /^Quiz \d+: chose [A-D], (right|wrong)$/.test(text)
}
