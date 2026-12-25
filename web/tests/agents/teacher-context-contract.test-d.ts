import { describe, expectTypeOf, it } from 'vitest'
import type { AnsweredQuizResult, SubmissionCheck, TeacherContext } from '../../server/agents'
import type { LearningContext, PlanningBrief, RecurringMistake, SupportSign } from '../../server/co-learner'
import type { LearningPattern, WeakSpotFailure } from '../../server/learning-pattern'
import type { PlanStepKind, PlanTrigger } from '../../server/learning-plan'
import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { ExerciseCheck, ModuleMaterials, ModuleState, ReadingSuggestion, ResearchFindings, RunOutput } from '../../shared/turn'

// The Teacher's inputs are current-turn evidence and course content, plus exactly one nested Learning
// context. Reintroducing a flat cross-event field (the learning pattern, this turn's analysis, earlier
// analyses, the Planning brief or the merged answered quiz) or a raw history field would let a caller
// hand the Teacher records the Co-learner is meant to shape, so the type checker refuses it instead.
describe('Teacher context contract', () => {
  it('gives the Teacher current-turn evidence, course content and one nested Learning context', () => {
    expectTypeOf<TeacherContext>().toEqualTypeOf<{
      learning: LearningContext
      researchFindings: ResearchFindings
      submissionStanding: 'passed' | 'failed' | 'none'
      extraMaterials?: readonly string[]
      supportSign?: SupportSign
      research?: import('../../shared/research').ResearchSupport
      quizAnswer: (AnsweredQuizResult & { questionId: string }) | null
      materials: ModuleMaterials
      hintLadder: readonly string[]
      moduleId: string
      exercises: readonly { id: string, title: string }[]
      quiz: readonly { id: string, prompt: string }[]
      exercise: {
        id: string
        title: string
        statement: string
        starterCode: string
        tests: readonly ExerciseCheck[]
      }
      draft: string | null
      runOutput: RunOutput | null
      submission: SubmissionCheck | null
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
      plan: {
        revision: number
        agreed: boolean
        steps: readonly {
          kind: PlanStepKind
          ref: string
          title: string
          done: boolean
          current: boolean
          reading?: ReadingSuggestion
        }[]
        triggers: readonly PlanTrigger[]
        approachAwaitingTry: boolean
      } | null
      studySuggestion: { sentence: string, moduleId: string } | null
      passages: readonly {
        id: string
        documentTitle: string
        section: string
        page: number | null
        text: string
      }[]
    }>()
  })

  // The Learning context is pinned field by field too: every cross-event input now sits inside it, so
  // a new raw record field there would otherwise slip past the pin above, which names the type only.
  it('gives the Learning context only the fields the Co-learner shapes', () => {
    expectTypeOf<LearningContext>().toEqualTypeOf<{
      contractVersion: 2
      stateVersion?: string
      learningPattern: LearningPattern
      weakSpotFailures?: readonly WeakSpotFailure[]
      earlierMessageAnalyses: readonly MistakeAnalysis[]
      earlierQuizAnswers: readonly (AnsweredQuizResult & { questionId: string })[]
      mistakeAnalysis: MistakeAnalysis | null
      analysisUnavailable: boolean
      planningBrief: PlanningBrief | null
      recurringMistakes?: readonly RecurringMistake[]
      recurringMistakesUnavailable?: boolean
    }>()
  })

  // The brief is the student's verified records only; a passage finding belongs to the Teacher's
  // research findings instead, so the checker refuses one smuggled back in.
  it('keeps passages out of the Planning brief', () => {
    expectTypeOf<PlanningBrief>().toEqualTypeOf<{
      findings: readonly { id: string, record: string, moduleId: string, text: string }[]
      records: readonly string[]
    }>()
  })
})
