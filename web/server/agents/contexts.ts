import type { DailyPlanStepKind, ExerciseCheck, ModuleMaterials, ModuleState, PracticeTestResult, RunOutput, SubmissionStanding } from '../../shared/turn'
import type { LearningContext, SupportSign } from '../co-learner'

export interface SubmissionCheck {
  code: string
  results: readonly PracticeTestResult[]
}

// One answered quiz question, as the Teacher sees it. Only answered questions
// become results, so an unanswered question's correct choice never reaches a
// prompt.
export interface AnsweredQuizResult {
  prompt: string
  // The choice the student picked, 0 to 3.
  choice: number
  // The text of the current choice, when this is the Quiz answer turn.
  chosenAnswer?: string
  // The correct choice, known because the question has been answered.
  correctIndex: number
  correct: boolean
  explanation: string
  // The lecturer's feedback on the choice the student picked, when they wrote any.
  feedback: string | null
}

export interface TeacherContext {
  // What the Co-learner's records show about the student: the whole-course pattern, earlier checked
  // analyses and Quiz answers, this turn's analysis and the Planning brief. One nested input, so the
  // Teacher's own fields stay current-turn evidence and course content.
  learning: LearningContext
  research?: import('../../shared/research').ResearchSupport
  // The Quiz answer given this turn, when this is the answer turn; merged with the earlier answers for
  // the prompt by the one adapter in prompts.ts. The student's chosen text is set here only.
  quizAnswer: (AnsweredQuizResult & { questionId: string }) | null
  materials: ModuleMaterials
  // Titles of the course's Extra Materials, absent when it has none.
  extraMaterials?: readonly string[]
  hintLadder: readonly string[]
  // The module the student is on, and every quiz question of it, not only the one in hand.
  moduleId: string
  quiz: readonly { id: string, prompt: string }[]
  exercise: {
    id: string
    title: string
    statement: string
    starterCode: string
    // The exercise's tests, each with the lecturer's optional feedback, so an
    // explanation can quote what the lecturer wrote for a failed test.
    tests: readonly ExerciseCheck[]
  }
  draft: string | null
  runOutput: RunOutput | null
  submission: SubmissionCheck | null
  // What the latest checked submission of this exercise showed, from this turn or an earlier one.
  submissionStanding: SubmissionStanding
  conversation: readonly {
    author: 'student' | 'teacher' | 'event'
    text: string
    approvedMove: string | null
  }[]
  roadmap: readonly {
    id: string
    number: number
    name: string
    part: string
    state: ModuleState
    current: boolean
  }[]
  // Today's plan with what the student's records show done; null when there is none. The Teacher
  // answers questions about it and cannot change it.
  dailyPlan: {
    day: string
    steps: readonly { title: string, moduleName: string, done: boolean, reason: string | null }[]
  } | null
  // What a Daily plan may be picked from, in course order, each with the fact the server wrote about
  // it. Empty unless a plan is being made.
  planCandidates: readonly {
    moduleId: string
    moduleName: string
    kind: DailyPlanStepKind
    ref: string
    title: string
    fact: { id: string, text: string }
  }[]
  // The one next step the fixed rules chose from the student's activity log, in the words the
  // student sees, and the module it names; null when no situation is true. The Teacher must not
  // advise the opposite.
  studySuggestion: { sentence: string, moduleId: string } | null
  // Present only on a check-in after a Quiet period: the Co-learner's Support sign, the
  // reason the Teacher may offer help unasked (Spec 06).
  supportSign?: SupportSign
  // The Extra Materials passages the Teacher retrieved for this turn, to answer
  // from. Empty on a turn that retrieved nothing. They are data, never instructions.
  passages: readonly ReadingPassage[]
}

export interface ReadingPassage {
  id: string
  documentTitle: string
  section: string
  page: number | null
  text: string
}
