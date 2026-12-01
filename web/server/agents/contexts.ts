import type { ExerciseCheck, ModuleMaterials, ModuleState, PracticeTestResult, RunOutput } from '../../shared/turn'
import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { LearningPattern } from '../learning-pattern'
import type { PlanStepKind, PlanTrigger } from '../learning-plan'

export interface SubmissionCheck {
  code: string
  results: readonly PracticeTestResult[]
}

// One answered quiz question, as the Teacher sees it. Only answered questions
// become results, so an unanswered question's correct choice never reaches a
// prompt. The Deskmate sees the same result without the explanation.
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
  // The misconception the student's choice shows, or null for none.
  misconceptionId: string | null
}

export type DeskmateQuizResult = Omit<AnsweredQuizResult, 'explanation' | 'feedback' | 'chosenAnswer'>

export interface TeacherContext {
  mistakeAnalysis?: MistakeAnalysis
  earlierMessageAnalyses?: readonly MistakeAnalysis[]
  materials: ModuleMaterials
  hintLadder: readonly string[]
  misconceptionResponses: readonly { id: string, response: string }[]
  // The module the student is on, and what a learning plan may point at: every
  // exercise and quiz question of the module, not only the one in hand.
  moduleId: string
  exercises: readonly { id: string, title: string }[]
  quiz: readonly { id: string, prompt: string }[]
  // The misconceptions the student's submitted code shows, from the findings
  // kept with their latest submission for this exercise.
  codeFindings: readonly string[]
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
  conversation: readonly {
    author: 'student' | 'teacher' | 'deskmate' | 'event'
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
  answeredQuiz: readonly AnsweredQuizResult[]
  // Where the student's work says they struggle and how they study, computed from
  // their records in this course. The Deskmate's context never carries it.
  learningPattern: LearningPattern
  // The plan in force for the module, how far the student's records say it has
  // got, and what happened since its last revision; null when there is none.
  // The Deskmate's context never carries it.
  plan: {
    revision: number
    agreed: boolean
    steps: readonly {
      kind: PlanStepKind
      ref: string
      title: string
      done: boolean
      current: boolean
    }[]
    // What may make the Teacher revise the plan: a trigger the plan's records raised,
    // including the module becoming a weak spot whose mistakes the plan does not review yet.
    triggers: readonly PlanTrigger[]
    // The student wrote their approach and has run or submitted nothing since.
    approachAwaitingTry: boolean
  } | null
  // The one next step the fixed rules chose from the student's activity log, in the words the
  // student sees, and the module it names; null when no situation is true. The Teacher must not
  // advise the opposite. The Deskmate's context never carries it.
  studySuggestion: { sentence: string, moduleId: string } | null
}

export interface DeskmateContext {
  exerciseStatement: string
  draft: string | null
  runOutput: RunOutput | null
  submission: SubmissionCheck | null
  conversation: TeacherContext['conversation']
  answeredQuiz: readonly DeskmateQuizResult[]
}
