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

// A misconception the records keep meeting. It still drives the plan's
// misconception step until that library is retired.
export interface MisconceptionSighting {
  misconceptionId: string
  count: number
  lastSeen: string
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
  misconceptionSightings: readonly MisconceptionSighting[]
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
    findings: readonly string[]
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
    misconceptionId: string | null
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
    weakSpots: unresolvedMistakes(records),
    misconceptionSightings: misconceptionSightings(records),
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

// Each failed Run, failed Submission, wrong Quiz answer and diagnosed message
// counts once on its target. A pass on that exercise or a right answer to that
// question clears earlier mistakes there. Two unresolved mistakes make a weak spot.
function unresolvedMistakes(records: LearningPatternRecords): WeakSpot[] {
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

  const tally = new Map<string, { moduleId: string, target: MistakeTarget, count: number, lastSeen: string }>()
  const seen = new Set<string>()
  for (const event of ordered) {
    if (event.identity !== undefined) {
      if (seen.has(event.identity)) continue
      seen.add(event.identity)
    }
    const key = `${event.moduleId}|${targetKey(event.target)}`
    const entry = tally.get(key) ?? { moduleId: event.moduleId, target: event.target, count: 0, lastSeen: event.time }
    if (event.resolves) entry.count = 0
    else {
      entry.count += 1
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

  return [...byModule]
    .filter(([, module]) => module.count >= 2)
    .map(([moduleId, module]) => ({
      moduleId,
      count: module.count,
      targets: [...module.targets].sort((left, right) => targetKey(left).localeCompare(targetKey(right))),
      lastSeen: module.lastSeen,
    }))
    .sort((left, right) => right.count - left.count || compare(left.moduleId, right.moduleId))
}

function targetKey(target: MistakeTarget): string {
  return `${target.kind}:${target.id}`
}

function fractionalSecond(time: string): number {
  return Number(`0.${time.match(/\.(\d+)/)?.[1] ?? '0'}`)
}

// A misconception the submissions' findings or the wrong quiz answers keep
// meeting. Each sighting counts once; the last one seen decides the recency.
function misconceptionSightings(records: LearningPatternRecords): MisconceptionSighting[] {
  const sightings = new Map<string, { count: number, lastSeen: string }>()
  const seen = (id: string, time: string) => {
    const spot = sightings.get(id) ?? { count: 0, lastSeen: time }
    spot.count += 1
    if (Date.parse(time) >= Date.parse(spot.lastSeen)) spot.lastSeen = time
    sightings.set(id, spot)
  }
  for (const submission of records.submissions) {
    for (const id of submission.findings) seen(id, submission.time)
  }
  for (const answer of records.quizAnswers) {
    if (!answer.correct && answer.misconceptionId) seen(answer.misconceptionId, answer.time)
  }
  return [...sightings]
    .map(([misconceptionId, spot]) => ({ misconceptionId, ...spot }))
    .sort((left, right) => right.count - left.count || compare(left.misconceptionId, right.misconceptionId))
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
    const rung = /^hint_level_(\d)$/.exec(decision.ruledMove ?? '')?.[1]
    if (!rung) continue
    const set = rungs.get(decision.moduleId) ?? new Set<number>()
    set.add(Number(rung))
    rungs.set(decision.moduleId, set)
  }
  return [...rungs]
    .map(([moduleId, set]) => ({ moduleId, rungs: [...set].sort((left, right) => left - right) }))
    .sort((left, right) => compare(left.moduleId, right.moduleId))
}

// Time on materials per module: each module_opened starts a stretch on that
// module's materials, a mode_switched away from materials or another
// module_opened ends it. A stretch back to materials belongs to the module that
// is open. The last stretch ends at the last event, so no clock is needed.
function materialsSeconds(
  activity: readonly { time: string, type: string, moduleId: string | null, payload: Record<string, unknown> }[],
): ModuleMaterialsSeconds[] {
  const ordered = [...activity]
    .map((event, index) => ({ event, index }))
    .sort((left, right) => Date.parse(left.event.time) - Date.parse(right.event.time) || left.index - right.index)
  const seconds = new Map<string, number>()
  const add = (moduleId: string, from: string, to: string) => {
    const span = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000))
    seconds.set(moduleId, (seconds.get(moduleId) ?? 0) + span)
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

  return [...seconds]
    .map(([moduleId, total]) => ({ moduleId, seconds: total }))
    .filter(item => item.seconds > 0)
    .sort((left, right) => compare(left.moduleId, right.moduleId))
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}
