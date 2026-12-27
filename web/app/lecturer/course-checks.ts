import type { AssistantExercise, AssistantModule, ModuleItem, VerifiedIssue } from '#shared/assistant'
import { RunStopped, type PythonRunner } from '../python/runner'
import { emptyItems, type EmptyItem } from './course-editor'

// The fixed checks of the Course editor (Spec 15, ADR 0030): what makes a verified Course issue,
// and whether a course may be published. No model takes part. Python runs in the lecturer's
// browser, one exercise at a time, and nothing it returns is Evidence.

// As long as a student's submission gets in the sandbox.
export const checkLimitMs = 10_000

export interface CheckReport {
  issues: VerifiedIssue[]
  // Python could not start, so some exercises were not checked.
  unchecked: boolean
}

// How long Python gets to start, so a stalled download does not hang a check.
export const startLimitMs = 60_000

// How one run of an exercise's three tests went.
export type Outcome = 'passed' | 'failed' | 'timed_out' | 'unchecked'

export interface CheckOptions {
  signal?: AbortSignal
  // Run again even what was run before, as Publish and Scan do.
  fresh?: boolean
  // Python already failed to start: leave the exercises unchecked without waiting again.
  noPython?: boolean
}

function itemOf(module: AssistantModule, empty: EmptyItem): ModuleItem {
  switch (empty.step) {
    case 'details': return { kind: 'details' }
    case 'materials': return { kind: 'block', index: empty.at }
    case 'quiz': return { kind: 'question', id: module.content!.quiz[empty.at]!.id }
    case 'exercises': return { kind: 'exercise', id: module.content!.exercises[empty.at]!.id }
    case 'hints': return { kind: 'hint', index: empty.at as 0 | 1 | 2 }
  }
}

const itemNames = { details: 'Details', materials: 'Block', quiz: 'Question', exercises: 'Exercise', hints: 'Hint' } as const

export function createCourseChecker(createRunner: () => PythonRunner | Promise<PythonRunner>) {
  let runner: PythonRunner | null = null
  // The runner takes one request at a time, so every run waits for the one before it.
  let queue: Promise<unknown> = Promise.resolve()
  const ran = new Map<string, Outcome>()

  async function runNow(code: string, tests: AssistantExercise['tests'], signal?: AbortSignal): Promise<Outcome> {
    if (signal?.aborted) throw new RunStopped()
    let python: PythonRunner
    try {
      python = runner ??= await createRunner()
    }
    catch {
      return 'unchecked'
    }
    if (signal?.aborted) throw new RunStopped()
    const stop = () => python.stop()
    signal?.addEventListener('abort', stop)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const run = python.runTests(code, tests)
      const starting = new Promise<false>((resolve) => {
        timer = setTimeout(resolve, startLimitMs, false)
      })
      const hasStarted = await Promise.race([starting, run.started.then(() => true, () => false)])
      clearTimeout(timer)
      if (signal?.aborted) throw new RunStopped()
      if (!hasStarted) {
        python.stop()
        return 'unchecked'
      }
      // The ten seconds begin once Python has started on the code.
      const tooLong = new Promise<'timed_out'>((resolve) => {
        timer = setTimeout(() => {
          resolve('timed_out')
          python.stop()
        }, checkLimitMs)
      })
      const report = await Promise.race([tooLong, run.result.catch(() => null)])
      if (signal?.aborted) throw new RunStopped()
      if (report === 'timed_out') return 'timed_out'
      // Code that took Python down with it failed too.
      return report && report.results.length && report.results.every(test => test.passed) ? 'passed' : 'failed'
    }
    finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }
  }

  function run(code: string, tests: AssistantExercise['tests'], options: CheckOptions): Promise<Outcome> {
    const key = JSON.stringify([code, tests.map(test => [test.expression, test.expected])])
    const next = queue.then(async () => {
      const known = options.fresh ? undefined : ran.get(key)
      if (known) return known
      const outcome = await runNow(code, tests, options.signal)
      if (outcome !== 'unchecked') ran.set(key, outcome)
      return outcome
    })
    queue = next.catch(() => {})
    return next
  }

  // Rejects with RunStopped when cancelled.
  async function checkModule(module: AssistantModule, parts: readonly string[], options: CheckOptions = {}): Promise<CheckReport> {
    const issues: VerifiedIssue[] = []
    let unchecked = false
    const add = (item: ModuleItem, rule: VerifiedIssue['rule'], text: string) => issues.push({ moduleId: module.id, item, rule, text })

    for (const empty of emptyItems(module, parts)) {
      const name = empty.step === 'details'
        ? itemNames.details
        : empty.step === 'materials' && !module.content!.materials.length
          ? 'Materials'
          : `${itemNames[empty.step]} ${empty.at + 1}`
      add(itemOf(module, empty), 'empty_field', `${name}: still to write: ${empty.fields.join(', ')}.`)
    }

    for (const [index, question] of (module.content?.quiz ?? []).entries()) {
      const written = question.choices.map(choice => choice.trim()).filter(Boolean)
      if (new Set(written).size < written.length) add({ kind: 'question', id: question.id }, 'same_choices', `Question ${index + 1}: two choices are identical.`)
    }

    for (const [index, exercise] of (module.content?.exercises ?? []).entries()) {
      const item: ModuleItem = { kind: 'exercise', id: exercise.id }
      const name = exercise.title.trim() ? `Exercise ${index + 1} (${exercise.title})` : `Exercise ${index + 1}`
      if (options.noPython) {
        unchecked = true
        break
      }
      // A missing solution is already an empty field.
      if (exercise.referenceSolution.trim()) {
        const solution = await run(exercise.referenceSolution, exercise.tests, options)
        if (solution === 'unchecked') {
          unchecked = true
          break
        }
        if (solution === 'failed') add(item, 'solution_fails', `${name}: the reference solution fails its tests.`)
        if (solution === 'timed_out') add(item, 'solution_fails', `${name}: the reference solution runs for more than ten seconds.`)
      }
      const starter = await run(exercise.starterCode, exercise.tests, options)
      if (starter === 'unchecked') {
        unchecked = true
        break
      }
      if (starter === 'passed') add(item, 'starter_passes', `${name}: the starter code already passes all three tests.`)
    }

    return { issues, unchecked }
  }

  // Whether an exercise's reference solution passes its tests, as a Suggested edit shows before
  // it is applied.
  function checkSolution(exercise: Pick<AssistantExercise, 'referenceSolution' | 'tests'>): Promise<Outcome> {
    return exercise.referenceSolution.trim() ? run(exercise.referenceSolution, exercise.tests, {}) : Promise.resolve('failed')
  }

  return {
    checkModule,
    checkSolution,
    stop() {
      runner?.stop()
    },
  }
}

export type CourseChecker = ReturnType<typeof createCourseChecker>

// Any verified issue stops publishing. Exercises that could not be checked do not: only a known
// fault blocks. The rule is the editor's own, not a security boundary.
export function publishVerdict(report: CheckReport): { allowed: boolean, warning: string | null } {
  return {
    allowed: report.issues.length === 0,
    warning: report.unchecked ? 'The exercises could not be checked.' : null,
  }
}
