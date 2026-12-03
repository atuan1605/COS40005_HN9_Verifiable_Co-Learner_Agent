// The Co-learner's Support sign (Spec 06): the reason, chosen by fixed rules with no
// model call, that a quiet student may welcome a check-in from the Teacher.

export type SupportSign =
  | { kind: 'plan' }
  // `failures` verified failures in a row on one exercise or quiz question.
  | { kind: 'failure_run', exerciseId: string, failures: number }
  | { kind: 'failure_run', questionId: string, failures: number }

// What is kept of a sign on the check-in's activity event, so it is used only once.
export type RecordedSign = { kind: 'plan' } | { kind: 'failure_run', exerciseId: string } | { kind: 'failure_run', questionId: string }

export interface SupportSignInput {
  planInForce: boolean
  // The module's verified records: checked submissions and marked quiz answers.
  submissions: readonly { exerciseId: string, outcome: 'passed' | 'failed' | 'refused', time: string }[]
  quizAnswers: readonly { questionId: string, correct: boolean, time: string }[]
  // The course spec's revision threshold, three unless the course says otherwise.
  failureLimit: number
  // Signs already used, with when, from earlier check-ins.
  used: readonly { sign: RecordedSign, time: string }[]
}

// A failure run outranks the plan: it is the more specific reason. A failure run is used once;
// the plan sign is not, so a plan in force keeps its one check-in per Quiet period, as before
// Spec 06. Runs, messages and Editor snapshots are not among the inputs, so they never raise a sign.
export function supportSign(input: SupportSignInput): SupportSign | null {
  const exerciseRuns = runs(
    input.submissions.filter(item => item.outcome !== 'refused')
      .map(item => ({ target: item.exerciseId, failed: item.outcome === 'failed', time: item.time })),
    target => usedAt(input.used, sign => 'exerciseId' in sign && sign.exerciseId === target),
  )
  const questionRuns = runs(
    input.quizAnswers.map(item => ({ target: item.questionId, failed: !item.correct, time: item.time })),
    target => usedAt(input.used, sign => 'questionId' in sign && sign.questionId === target),
  )
  const exercise = exerciseRuns.find(run => run.failures >= input.failureLimit)
  if (exercise) return { kind: 'failure_run', exerciseId: exercise.target, failures: exercise.failures }
  const question = questionRuns.find(run => run.failures >= input.failureLimit)
  if (question) return { kind: 'failure_run', questionId: question.target, failures: question.failures }
  return input.planInForce ? { kind: 'plan' } : null
}

export function recordedSign(sign: SupportSign): RecordedSign {
  if (sign.kind === 'plan') return { kind: 'plan' }
  return 'exerciseId' in sign ? { kind: 'failure_run', exerciseId: sign.exerciseId } : { kind: 'failure_run', questionId: sign.questionId }
}

// Each target's failures in a row since its last pass and since the sign was last used on it.
function runs(
  records: readonly { target: string, failed: boolean, time: string }[],
  lastUsed: (target: string) => number,
): { target: string, failures: number }[] {
  const byTarget = new Map<string, { failed: boolean, time: number }[]>()
  for (const record of records) {
    const list = byTarget.get(record.target) ?? []
    list.push({ failed: record.failed, time: Date.parse(record.time) })
    byTarget.set(record.target, list)
  }
  return [...byTarget].map(([target, list]) => {
    const since = lastUsed(target)
    let failures = 0
    for (const record of list.filter(item => item.time > since).sort((a, b) => a.time - b.time)) {
      failures = record.failed ? failures + 1 : 0
    }
    return { target, failures }
  })
}

function usedAt(used: SupportSignInput['used'], matches: (sign: RecordedSign) => boolean): number {
  return Math.max(-Infinity, ...used.filter(item => item.sign.kind === 'failure_run' && matches(item.sign)).map(item => Date.parse(item.time)))
}
