// On a phone (below 48rem) Practice shows one view at a time, as coding sites do:
// the Problem, the Code editor, or the Result of the last Run or Submit. A wider
// screen shows all three stacked, so these rules only change what a phone shows.

export type PracticeView = 'problem' | 'code' | 'result'

export const practiceViews: readonly { id: PracticeView, name: string }[] = [
  { id: 'problem', name: 'Problem' },
  { id: 'code', name: 'Code' },
  { id: 'result', name: 'Result' },
]

export type PracticeViewEvent = 'run-started' | 'submit-started' | 'exercise-switched'

export function practiceViewAfter(view: PracticeView, event: PracticeViewEvent): PracticeView {
  switch (event) {
    // Run and Submit report in the Result view, so it opens as soon as either starts
    // and its "Running…" line is the first thing the student sees.
    case 'run-started':
    case 'submit-started':
      return 'result'
    // A new exercise opens on its statement, so the student reads it before coding.
    case 'exercise-switched':
      return 'problem'
  }
  return view
}

export type ResultMark = 'none' | 'passed' | 'failed'

/** The dot on the Result tab: green when the last Run or check went cleanly, red when it did not. */
export function resultMark(result: { ranWithError?: boolean, testsPassed?: readonly boolean[] }): ResultMark {
  if (result.testsPassed) return result.testsPassed.every(Boolean) ? 'passed' : 'failed'
  if (result.ranWithError === undefined) return 'none'
  return result.ranWithError ? 'failed' : 'passed'
}

/** The headline over a practice check, e.g. "All 3 tests passed" or "1 of 3 tests passed". */
export function checkHeadline(passed: readonly boolean[]): string {
  const count = passed.filter(Boolean).length
  const noun = passed.length === 1 ? 'test' : 'tests'
  return count === passed.length && count > 0
    ? `All ${passed.length} ${noun} passed`
    : `${count} of ${passed.length} ${noun} passed`
}
