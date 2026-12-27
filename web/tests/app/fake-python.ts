import { RunStopped, type PythonRunner } from '../../app/python/runner'
import type { ExerciseCheck } from '../../shared/turn'

// Stands in for Python in the fixed checks: what a test run does is named by the code itself.
// 'pass' passes every test, 'fail' fails them, 'loop' never ends until the runner is stopped.
export function fakePython(options: { boots?: boolean, startAfterMs?: number } = {}) {
  const runs: string[] = []
  let busy = false
  let fail: ((error: unknown) => void) | null = null
  let failStart: ((error: unknown) => void) | null = null
  const runner: PythonRunner = {
    run() {
      throw new Error('The fixed checks only run tests.')
    },
    runTests(code: string, tests: readonly ExerciseCheck[]) {
      if (busy) throw new Error('The runner takes one request at a time.')
      busy = true
      runs.push(code)
      const started = new Promise<void>((resolve, reject) => {
        if (options.boots === false) return reject(new Error('Python failed to start.'))
        failStart = reject
        setTimeout(resolve, options.startAfterMs ?? 0)
      })
      const result = started.then(() => new Promise<{ results: { name: string, passed: boolean, expected: string, actual: string }[] }>((resolve, reject) => {
        fail = reject
        if (code === 'loop') return
        resolve({ results: tests.map(test => ({ name: test.name, passed: code === 'pass', expected: test.expected, actual: '' })) })
      })).finally(() => { busy = false })
      started.catch(() => { busy = false })
      result.catch(() => {})
      return { started, result }
    },
    stop() {
      busy = false
      fail?.(new RunStopped())
      fail = null
      failStart?.(new RunStopped())
      failStart = null
    },
  }
  return { runner, runs }
}
