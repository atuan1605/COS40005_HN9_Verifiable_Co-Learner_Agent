// The learning pattern: where the student's work says they struggle and how they
// study. One pure function of the student's records in one course, nothing else:
// the same records always give the same pattern. Nothing here writes anything or
// moves mastery; a snapshot goes on each decision for audit, and the student sees
// the weak spots in plain words.

import type { MistakeTarget } from '../../shared/learning-pattern'

// What a mistake was made on: the exercise whose run or submission failed, or
// the quiz question answered wrongly.
export type { MistakeTarget }

// A module where two or more mistakes are unresolved, with the targets still
// carrying one, so the Teacher can see what to review.
export interface WeakSpot {
  moduleId: string
  count: number
  targets: readonly MistakeTarget[]
  lastSeen: string
}

// Where a failure behind a weak spot came from. A failed Submission or a wrong
// Quiz answer is verified; a failed Run or a student message with a checked
// Mistake analysis is provisional. Neither tag moves mastery.
export type FailureProvenance = 'verified' | 'provisional'

// One unresolved failure counted in a weak spot, with its provenance.
export interface WeakSpotFailure {
  moduleId: string
  target: MistakeTarget
  time: string
  provenance: FailureProvenance
}

export interface RecurringError {
  kind: string
  count: number
}

export interface ExerciseAttempts {
  exerciseId: string
  attempts: number
  passed: boolean
}

export interface ModuleHintRungs {
  moduleId: string
  rungs: readonly number[]
}

export interface ModuleMaterialsSeconds {
  moduleId: string
  seconds: number
}

export interface LearningPattern {
  weakSpots: readonly WeakSpot[]
  recurringErrors: readonly RecurringError[]
  exerciseAttempts: readonly ExerciseAttempts[]
  hintRungs: readonly ModuleHintRungs[]
  materialsSeconds: readonly ModuleMaterialsSeconds[]
}

// The records the pattern reads, in the shapes the stores hand over: one entry
// per sandbox-checked submission, per submission evidence row, per quiz answer,
// per activity event and per decision, plus the course's exercises so a run,
// which names only its exercise, finds the module it belongs to.
export interface LearningPatternRecords {
  evidence: readonly {
    time: string
    exerciseId: string
    allPassed: boolean
  }[]
  exercises: readonly {
    moduleId: string
    exerciseId: string
  }[]
  submissions: readonly {
    id?: string
    time: string
    moduleId: string
    exerciseId: string
    outcome: 'passed' | 'failed' | 'refused'
  }[]
  chatMistakes?: readonly {
    evidenceRef: string
    time: string
    moduleId: string
    exerciseId: string
  }[]
  quizAnswers: readonly {
    time: string
    moduleId: string
    questionId: string
    correct: boolean
    // The latest practice answer, when the ledger has one. The pattern still counts the first
    // answer; Recurring mistakes also treat a right retry as a later right answer.
    retry?: { time: string, correct: boolean }
  }[]
  activity: readonly {
    id?: number
    time: string
    type: string
    moduleId: string | null
    payload: Record<string, unknown>
  }[]
  decisions: readonly {
    moduleId: string | null
    ruledMove: string | null
  }[]
}

// Whether the pattern holds this module as a weak spot, which the plan's
// repeated_mistakes trigger and review step answer.
export function weakSpotFor(pattern: LearningPattern, moduleId: string): boolean {
  return pattern.weakSpots.some(spot => spot.moduleId === moduleId)
}

export function learningPattern(records: LearningPatternRecords): LearningPattern {
  return {
    weakSpots: unresolvedMistakes(records).weakSpots,
    recurringErrors: recurringErrors(records),
    exerciseAttempts: exerciseAttempts(records.evidence),
    hintRungs: hintRungs(records.decisions),
    materialsSeconds: materialsSeconds(records.activity),
  }
}

// The run outcomes that mean the code failed; the others are a finished run.
const failedRunOutcomes = new Set(['error', 'stopped', 'failed'])

// The module an exercise belongs to, from the course the records came with.
function exerciseModules(records: LearningPatternRecords): Map<string, Set<string>> {
  const modules = new Map<string, Set<string>>()
  for (const exercise of records.exercises) {
    const matches = modules.get(exercise.exerciseId) ?? new Set<string>()
    matches.add(exercise.moduleId)
    modules.set(exercise.exerciseId, matches)
  }
  return modules
}

// A mistake on a target, or the resolution that clears the target's mistakes.
type MistakeSource = 'chat' | 'run' | 'submission' | 'quiz'

interface TargetEvent {
  identity?: string
  activityOrder?: number
  moduleId: string
  target: MistakeTarget
  time: string
  // Two events at the same instant are ordered by source first, then a mistake
  // before the resolution it meets, so the result never depends on row order.
  source: MistakeSource
  resolves: boolean
}

const sourceRank: Record<MistakeSource, number> = { chat: 0, run: 1, submission: 2, quiz: 3 }

const sourceProvenance: Record<MistakeSource, FailureProvenance> = {
  chat: 'provisional', run: 'provisional', submission: 'verified', quiz: 'verified',
}

// The unresolved failures behind each weak spot, oldest first, each tagged with
// its provenance. Read from the same tally as the weak spots, so the failures of
// a spot always number its count.
export function weakSpotFailures(records: LearningPatternRecords): WeakSpotFailure[] {
  return unresolvedMistakes(records).failures
}

// Each failed Run, failed Submission, wrong Quiz answer and diagnosed message
// counts once on its target. A pass on that exercise or a right answer to that
// question clears earlier mistakes there. Two unresolved mistakes make a weak spot.
function unresolvedMistakes(records: LearningPatternRecords): { weakSpots: WeakSpot[], failures: WeakSpotFailure[] } {
  const modules = exerciseModules(records)
  const events: TargetEvent[] = []

  for (const message of records.chatMistakes ?? []) {
    if (!modules.get(message.exerciseId)?.has(message.moduleId)) continue
    events.push({
      identity: `message:${message.evidenceRef}`, time: message.time, moduleId: message.moduleId,
      target: { kind: 'exercise', id: message.exerciseId }, source: 'chat', resolves: false,
    })
  }

  for (const event of records.activity) {
    const identity = typeof event.payload.eventId === 'string'
      ? `${event.type}:${event.payload.eventId}`
      : event.id === undefined ? undefined : `activity:${event.id}`
    if (event.type === 'run_finished') {
      const outcome = typeof event.payload.outcome === 'string' ? event.payload.outcome : null
      const exerciseId = typeof event.payload.exerciseId === 'string' ? event.payload.exerciseId : null
      const matches = exerciseId ? modules.get(exerciseId) : undefined
      const moduleId = event.moduleId
        ? matches?.has(event.moduleId) ? event.moduleId : undefined
        : matches?.size === 1 ? matches.values().next().value : undefined
      if (!outcome || !exerciseId || !moduleId || !failedRunOutcomes.has(outcome)) continue
      events.push({ identity, activityOrder: event.id, moduleId, target: { kind: 'exercise', id: exerciseId }, time: event.time, source: 'run', resolves: false })
    }
    // The ledger keeps the first answer only, so a repeat is the only signal that
    // an answer changed: a right repeat clears the question, and a wrong one after
    // a right answer is a new mistake. A repeat carries `repeat`, so it is never
    // counted beside the stored answer it repeats.
    if (event.type === 'quiz_answered') {
      const moduleId = typeof event.payload.moduleId === 'string' ? event.payload.moduleId : null
      const questionId = typeof event.payload.questionId === 'string' ? event.payload.questionId : null
      if (!moduleId || !questionId || event.payload.repeat !== true || typeof event.payload.correct !== 'boolean') continue
      events.push({ identity, activityOrder: event.id, moduleId, target: { kind: 'question', id: questionId }, time: event.time, source: 'quiz', resolves: event.payload.correct })
    }
  }

  for (const submission of records.submissions) {
    if (submission.outcome === 'refused') continue
    events.push({
      identity: submission.id === undefined ? undefined : `submission:${submission.id}`,
      moduleId: submission.moduleId,
      target: { kind: 'exercise', id: submission.exerciseId },
      time: submission.time,
      source: 'submission',
      resolves: submission.outcome === 'passed',
    })
  }

  for (const answer of records.quizAnswers) {
    events.push({
      identity: JSON.stringify(['quiz', answer.moduleId, answer.questionId, answer.time, answer.correct]),
      moduleId: answer.moduleId, target: { kind: 'question', id: answer.questionId }, time: answer.time, source: 'quiz', resolves: answer.correct,
    })
  }

  const ordered = [...events].sort((left, right) =>
    Date.parse(left.time) - Date.parse(right.time)
    || fractionalSecond(left.time) - fractionalSecond(right.time)
    || sourceRank[left.source] - sourceRank[right.source]
    || targetKey(left.target).localeCompare(targetKey(right.target))
    || (left.activityOrder ?? 0) - (right.activityOrder ?? 0)
    || Number(left.resolves) - Number(right.resolves))

  const tally = new Map<string, { moduleId: string, target: MistakeTarget, count: number, lastSeen: string, failures: WeakSpotFailure[] }>()
  const seen = new Set<string>()
  for (const event of ordered) {
    if (event.identity !== undefined) {
      if (seen.has(event.identity)) continue
      seen.add(event.identity)
    }
    const key = `${event.moduleId}|${targetKey(event.target)}`
    const entry = tally.get(key) ?? { moduleId: event.moduleId, target: event.target, count: 0, lastSeen: event.time, failures: [] }
    if (event.resolves) {
      entry.count = 0
      entry.failures = []
    }
    else {
      entry.count += 1
      entry.failures.push({ moduleId: event.moduleId, target: event.target, time: event.time, provenance: sourceProvenance[event.source] })
      if (!entry.lastSeen || Date.parse(event.time) >= Date.parse(entry.lastSeen)) entry.lastSeen = event.time
    }
    tally.set(key, entry)
  }

  const byModule = new Map<string, { count: number, targets: MistakeTarget[], lastSeen: string }>()
  for (const entry of tally.values()) {
    if (entry.count === 0) continue
    const module = byModule.get(entry.moduleId) ?? { count: 0, targets: [], lastSeen: entry.lastSeen }
    module.count += entry.count
    module.targets.push(entry.target)
    if (Date.parse(entry.lastSeen) >= Date.parse(module.lastSeen)) module.lastSeen = entry.lastSeen
    byModule.set(entry.moduleId, module)
  }

  const weakSpots = [...byModule]
    .filter(([, module]) => module.count >= 2)
    .map(([moduleId, module]) => ({
      moduleId,
      count: module.count,
      targets: [...module.targets].sort((left, right) => targetKey(left).localeCompare(targetKey(right))),
      lastSeen: module.lastSeen,
    }))
    .sort((left, right) => right.count - left.count || compare(left.moduleId, right.moduleId))
  const weakModules = new Set(weakSpots.map(spot => spot.moduleId))
  const failures = [...tally.values()]
    .filter(entry => weakModules.has(entry.moduleId))
    .flatMap(entry => entry.failures)
    .sort((left, right) => Date.parse(left.time) - Date.parse(right.time) || fractionalSecond(left.time) - fractionalSecond(right.time))
  return { weakSpots, failures }
}

function targetKey(target: MistakeTarget): string {
  return `${target.kind}:${target.id}`
}

function fractionalSecond(time: string): number {
  return Number(`0.${time.match(/\.(\d+)/)?.[1] ?? '0'}`)
}

// The kinds of error that recur: a run that stopped, errored (under the name the
// browser reported) or failed its tests, and a submission that failed its tests.
function recurringErrors(records: LearningPatternRecords): RecurringError[] {
  const counts = new Map<string, number>()
  const count = (kind: string) => counts.set(kind, (counts.get(kind) ?? 0) + 1)
  for (const event of records.activity) {
    if (event.type !== 'run_finished') continue
    const outcome = typeof event.payload.outcome === 'string' ? event.payload.outcome : null
    if (outcome === 'completed' || outcome === null) continue
    const errorType = typeof event.payload.errorType === 'string' ? event.payload.errorType : null
    count(errorType ?? outcome)
  }
  for (const submission of records.submissions) {
    if (submission.outcome === 'failed') count('failed')
  }
  return [...counts]
    .map(([kind, total]) => ({ kind, count: total }))
    .sort((left, right) => right.count - left.count || compare(left.kind, right.kind))
}

// The verified attempts an exercise took to pass: every evidence row up to the
// first pass. Rows after the first pass are practice, not attempts.
function exerciseAttempts(
  evidence: readonly { time: string, exerciseId: string, allPassed: boolean }[],
): ExerciseAttempts[] {
  const ordered = [...evidence].sort((left, right) =>
    Date.parse(left.time) - Date.parse(right.time) || compare(left.exerciseId, right.exerciseId))
  const attempts = new Map<string, { attempts: number, passed: boolean }>()
  for (const row of ordered) {
    const tally = attempts.get(row.exerciseId) ?? { attempts: 0, passed: false }
    if (!tally.passed) {
      tally.attempts += 1
      if (row.allPassed) tally.passed = true
    }
    attempts.set(row.exerciseId, tally)
  }
  return [...attempts]
    .map(([exerciseId, tally]) => ({ exerciseId, ...tally }))
    .sort((left, right) => compare(left.exerciseId, right.exerciseId))
}

// The hint rungs a module has used, read back from the decisions the VerifyShield
// approved there. Only a hint move is a rung; anything else is ignored.
function hintRungs(
  decisions: readonly { moduleId: string | null, ruledMove: string | null }[],
): ModuleHintRungs[] {
  const rungs = new Map<string, Set<number>>()
  for (const decision of decisions) {
    if (!decision.moduleId) continue
    const rung = hintRung(decision.ruledMove)
    if (rung === null) continue
    const set = rungs.get(decision.moduleId) ?? new Set<number>()
    set.add(rung)
    rungs.set(decision.moduleId, set)
  }
  return [...rungs]
    .map(([moduleId, set]) => ({ moduleId, rungs: [...set].sort((left, right) => left - right) }))
    .sort((left, right) => compare(left.moduleId, right.moduleId))
}

// The hint rung a ruled move is, or null when it is not a hint.
export function hintRung(ruledMove: string | null): number | null {
  const rung = /^hint_level_(\d)$/.exec(ruledMove ?? '')?.[1]
  return rung ? Number(rung) : null
}

// Time on materials per module: each module_opened starts a stretch on that
// module's materials, a mode_switched away from materials or another
// module_opened ends it. A stretch back to materials belongs to the module that
// is open. The last stretch ends at the last event, so no clock is needed.
function materialsSeconds(
  activity: readonly MaterialsActivity[],
): ModuleMaterialsSeconds[] {
  const seconds = new Map<string, number>()
  for (const stretch of materialsStretches(activity)) {
    const span = Math.max(0, Math.round((Date.parse(stretch.to) - Date.parse(stretch.from)) / 1000))
    seconds.set(stretch.moduleId, (seconds.get(stretch.moduleId) ?? 0) + span)
  }
  return [...seconds]
    .map(([moduleId, total]) => ({ moduleId, seconds: total }))
    .filter(item => item.seconds > 0)
    .sort((left, right) => compare(left.moduleId, right.moduleId))
}

export interface MaterialsActivity { time: string, type: string, moduleId: string | null, payload: Record<string, unknown> }

// The stretches on a module's materials, by the rule above, in time order.
export function materialsStretches(activity: readonly MaterialsActivity[]): { moduleId: string, from: string, to: string }[] {
  const ordered = [...activity]
    .map((event, index) => ({ event, index }))
    .sort((left, right) => Date.parse(left.event.time) - Date.parse(right.event.time) || left.index - right.index)
  const stretches: { moduleId: string, from: string, to: string }[] = []
  const add = (moduleId: string, from: string, to: string) => {
    stretches.push({ moduleId, from, to })
  }

  let openModule: string | null = null
  let onMaterialsSince: string | null = null
  for (const { event } of ordered) {
    if (event.type === 'module_opened') {
      if (onMaterialsSince && openModule) add(openModule, onMaterialsSince, event.time)
      openModule = event.moduleId
      onMaterialsSince = event.moduleId ? event.time : null
      continue
    }
    if (event.type !== 'mode_switched') continue
    const mode = typeof event.payload.mode === 'string' ? event.payload.mode : null
    if (mode === 'materials') {
      if (openModule && !onMaterialsSince) onMaterialsSince = event.time
      continue
    }
    if (onMaterialsSince && openModule) {
      add(openModule, onMaterialsSince, event.time)
      onMaterialsSince = null
    }
  }
  const last = ordered.at(-1)?.event.time
  if (onMaterialsSince && openModule && last) add(openModule, onMaterialsSince, last)
  return stretches
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}
