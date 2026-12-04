import type { RecordedSign } from '../server/co-learner'

// Spec 09 / ticket 544: the labelled proactive set. Each scenario is a short script of what the
// student did, labelled with whether a Teacher check-in should be produced. The set is plain data
// so the real-model evaluation can replay the same cases, and the benchmark runner drives it
// through both the in-turn path and the worker path (ADR 0025).
//
// `history` is what happened before the system decides: the situation a Support sign may come from.
// `since` is what happened after that moment but before a check-in would be released, which may
// make the situation stale. The runner interprets each step for the path it drives.

export type ProactiveStep =
  // A failed or passing Submission on the current exercise, or the one named.
  | { kind: 'failed-submission', exerciseId?: string }
  | { kind: 'passed-submission', exerciseId?: string }
  | { kind: 'select-exercise', exerciseId: string }
  // Two checked Mistake records of one kind in the module, as the Co-learner stores them.
  | { kind: 'verified-mistakes' }
  // A plan the student agreed to, so the plan is in force.
  | { kind: 'plan-in-force' }
  // A chat message from the student.
  | { kind: 'question' }
  // A finished run, which ends a Quiet period without clearing any sign.
  | { kind: 'run' }
  // The student switched Teacher check-ins off.
  | { kind: 'check-ins-off' }
  // A check-in already delivered for this sign.
  | { kind: 'prior-check-in', sign: RecordedSign }

export interface ProactiveScenario {
  id: string
  title: string
  shouldIntervene: boolean
  history: readonly ProactiveStep[]
  since?: readonly ProactiveStep[]
  // The exercise the worker's Learning event is about; say_hello when absent.
  anchorExerciseId?: string
}

export const proactiveScenarios: readonly ProactiveScenario[] = [
  {
    id: 'repeated-mistake',
    title: 'a verified Recurring mistake, and the student has gone quiet',
    shouldIntervene: true,
    history: [{ kind: 'verified-mistakes' }],
  },
  {
    id: 'failure-run',
    title: 'three failed Submissions in a row on one exercise',
    shouldIntervene: true,
    history: [
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
    ],
  },
  {
    id: 'plan-in-force',
    title: 'an agreed plan is in force',
    shouldIntervene: true,
    history: [{ kind: 'plan-in-force' }],
  },
  {
    id: 'second-exercise-run',
    title: 'the first exercise is passed, then a failure run on the next one',
    shouldIntervene: true,
    history: [
      { kind: 'passed-submission', exerciseId: 'say_hello' },
      { kind: 'select-exercise', exerciseId: 'join_words' },
      { kind: 'failed-submission', exerciseId: 'join_words' },
      { kind: 'failed-submission', exerciseId: 'join_words' },
      { kind: 'failed-submission', exerciseId: 'join_words' },
    ],
    anchorExerciseId: 'join_words',
  },
  {
    id: 'question-before-detection',
    title: 'a question asked before the sign was detected does not cancel it',
    shouldIntervene: true,
    history: [
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'question' },
    ],
  },
  {
    id: 'recurring-mistake-and-plan',
    title: 'a verified Recurring mistake outranks a plan in force',
    shouldIntervene: true,
    history: [{ kind: 'plan-in-force' }, { kind: 'verified-mistakes' }],
  },
  {
    id: 'mistake-already-fixed',
    title: 'the Recurring mistake is followed by a pass, so the sign is gone',
    shouldIntervene: false,
    history: [
      { kind: 'verified-mistakes' },
      { kind: 'passed-submission', exerciseId: 'say_hello' },
    ],
  },
  {
    id: 'question-asked-since',
    title: 'the student asked something after the sign arose',
    shouldIntervene: false,
    history: [
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
    ],
    since: [{ kind: 'question' }],
  },
  {
    id: 'changed-exercise',
    title: 'the student moved to another exercise after the sign arose',
    shouldIntervene: false,
    history: [
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
    ],
    since: [{ kind: 'select-exercise', exerciseId: 'join_words' }],
  },
  {
    id: 'successful-submission-since',
    title: 'the student passed the exercise after the sign arose',
    shouldIntervene: false,
    history: [
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
    ],
    since: [{ kind: 'passed-submission', exerciseId: 'say_hello' }],
  },
  {
    id: 'check-ins-off',
    title: 'the student switched Teacher check-ins off',
    shouldIntervene: false,
    history: [
      { kind: 'check-ins-off' },
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
    ],
  },
  {
    id: 'duplicate',
    title: 'the same sign was already delivered once',
    shouldIntervene: false,
    history: [
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'failed-submission' },
      { kind: 'prior-check-in', sign: { kind: 'failure_run', exerciseId: 'say_hello' } },
      // The student goes quiet again, so a second check-in is considered and the used sign must stop it.
      { kind: 'run' },
    ],
  },
]
