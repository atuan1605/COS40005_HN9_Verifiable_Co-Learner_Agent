import type { ExerciseCheck, PracticeTestResult } from '../../shared/turn'

export function submissionCheckForResult(tests: readonly ExerciseCheck[], result: PracticeTestResult, index: number): ExerciseCheck | undefined {
  const matches = (test: ExerciseCheck) => test.name === result.name && test.expected === result.expected
  const inOrder = tests[index]
  if (inOrder && matches(inOrder)) return inOrder
  const candidates = tests.filter(matches)
  return candidates.length === 1 ? candidates[0] : undefined
}
