// Bayesian Knowledge Tracing over the evidence ledger. The estimate is a pure
// function of the evidence: the same ledger always gives the same numbers.
// The parameters and the threshold are passed in. mastery-parameters.ts, in this
// component, is the one place they are written down, so every module shares them.

export interface MasteryParameters {
  prior: number
  byKind: Record<Observation['kind'], { slip: number, guess: number, learning: number }>
  threshold: number
}

// One row of the evidence ledger, as much of it as the estimate needs.
// exerciseId is null for evidence that is not an exercise submission, such as a
// quiz answer: it can move mastery but never counts as a passed exercise.
export type Observation = {
  moduleId: string
  allPassed: boolean
} & ({ kind: 'submission', exerciseId: string } | { kind: 'quiz_answer', questionId: string })

export interface ModuleMastery {
  moduleId: string
  mastery: number
  // Whether at least one of the module's exercises has been passed. A module is
  // mastered only once this holds, so raising mastery without writing working
  // code never opens the next module.
  passedExercise: boolean
  // Whether the mastery ever reached the threshold with a passed exercise.
  // Unlocking reads this, so a module the student unlocked stays unlocked when
  // their mastery later falls.
  everMastered: boolean
}

// One item of evidence replayed through the estimate, tagged by the change in mastery alone:
// `raised` moved it up (a wrong answer can, through the learning step); `held` left it where it
// was (mastery never falls, ADR 0018);
// `did_not_count` was not an observation at all, for the reason given (ADR 0019).
export type TraceTag = 'raised' | 'held' | 'did_not_count'
export type UncountedReason = 'exercise_already_passed' | 'question_already_answered_right'

export interface TraceStep<O extends Observation = Observation> {
  observation: O
  before: number
  after: number
  tag: TraceTag
  reason: UncountedReason | null
  // This step first made the module mastered: threshold reached with a passed exercise.
  firstMastered: boolean
}

export interface ModuleTrace<O extends Observation = Observation> {
  moduleId: string
  prior: number
  steps: TraceStep<O>[]
}

export function estimateMastery(
  evidence: readonly Observation[],
  moduleIds: readonly string[],
  parameters: MasteryParameters,
): ModuleMastery[] {
  return replay(evidence, moduleIds, parameters).map(({ estimate }) => ({ ...estimate }))
}

// The BKT estimate as a replay: every evidence step per module, in ledger order.
// The estimate above is the last step of this, so the two never diverge.
export function traceMastery<O extends Observation>(
  evidence: readonly O[],
  moduleIds: readonly string[],
  parameters: MasteryParameters,
): ModuleTrace<O>[] {
  return replay(evidence, moduleIds, parameters).map(({ estimate, steps }) => ({
    moduleId: estimate.moduleId,
    prior: parameters.prior,
    steps,
  }))
}

function replay<O extends Observation>(
  evidence: readonly O[],
  moduleIds: readonly string[],
  parameters: MasteryParameters,
): { estimate: ModuleMastery, steps: TraceStep<O>[] }[] {
  const estimates = new Map(moduleIds.map(moduleId => [moduleId, {
    estimate: { moduleId, mastery: parameters.prior, passedExercise: false, everMastered: false } as ModuleMastery,
    steps: [] as TraceStep<O>[],
  }]))

  const passedExercises = new Set<string>()
  const answeredQuestions = new Set<string>()

  for (const observation of evidence) {
    const entry = estimates.get(observation.moduleId)
    if (!entry) continue
    const { estimate } = entry
    const before = estimate.mastery
    const uncounted = (reason: UncountedReason) =>
      entry.steps.push({ observation, before, after: before, tag: 'did_not_count', reason, firstMastered: false })
    // A submission is one observation per exercise, correct only when every
    // test passed. Once an exercise is passed, later submissions on it, passes
    // and failures alike, stop being observations, so experimenting on a
    // finished exercise neither raises nor lowers mastery. A quiz question is the
    // same: its first answer and each retry count until one is right, and none
    // after (ADR 0019).
    if (observation.kind === 'quiz_answer') {
      const question = `${observation.moduleId} ${observation.questionId}`
      if (answeredQuestions.has(question)) {
        uncounted('question_already_answered_right')
        continue
      }
      if (observation.allPassed) answeredQuestions.add(question)
    }
    if (observation.kind === 'submission') {
      const exercise = `${observation.moduleId} ${observation.exerciseId}`
      if (passedExercises.has(exercise)) {
        uncounted('exercise_already_passed')
        continue
      }
      if (observation.allPassed) {
        passedExercises.add(exercise)
        estimate.passedExercise = true
      }
    }
    estimate.mastery = afterObservation(estimate.mastery, observation.allPassed, parameters, observation.kind)
    // Mastered, and so ever-mastered, needs the threshold and a passed exercise.
    const wasMastered = estimate.everMastered
    if (estimate.mastery >= parameters.threshold && estimate.passedExercise) {
      estimate.everMastered = true
    }
    entry.steps.push({
      observation,
      before,
      after: estimate.mastery,
      tag: estimate.mastery > before ? 'raised' : 'held',
      reason: null,
      firstMastered: estimate.everMastered && !wasMastered,
    })
  }

  return moduleIds.map(moduleId => estimates.get(moduleId)!)
}

// The posterior for one observation, then the learning step. A wrong answer
// never lowers mastery: it can hold it where it is, but the estimate only ever
// moves up, so a student is not set back for a mistake made while learning.
function afterObservation(mastery: number, correct: boolean, parameters: MasteryParameters, kind: Observation['kind']): number {
  const { slip, guess, learning } = parameters.byKind[kind]
  const knew = correct ? mastery * (1 - slip) : mastery * slip
  const guessed = correct ? (1 - mastery) * guess : (1 - mastery) * (1 - guess)
  const evidenceWeight = knew + guessed
  const posterior = evidenceWeight === 0 ? mastery : knew / evidenceWeight
  return Math.max(mastery, posterior + (1 - posterior) * learning)
}

// A module the unlocking chain can open: it needs content for the student to
// study, and a place in the course order.
export interface UnlockableModule {
  id: string
  available: boolean
}

// Unlocking is a straight chain and it is permanent. The first module with
// content is unlocked from the start; each later module opens once the module
// before it has ever been mastered, and never closes again. A module with no
// content stays closed whatever the student has mastered.
export function unlockedModuleIds(
  modules: readonly UnlockableModule[],
  estimated: readonly ModuleMastery[],
): string[] {
  const unlocked: string[] = []
  let openedByTheOneBefore = true

  for (const module of modules) {
    if (module.available && openedByTheOneBefore) unlocked.push(module.id)
    openedByTheOneBefore = Boolean(
      estimated.find(item => item.moduleId === module.id)?.everMastered,
    )
  }

  return unlocked
}
