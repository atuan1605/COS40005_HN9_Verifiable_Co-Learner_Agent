import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, reactive } from 'vue'
import { recheckPauseMs, useCourseIssues } from '../../app/lecturer/course-issues'
import type { AssistantModule } from '../../shared/assistant'
import { fakePython } from './fake-python'

const tests = ['test_1', 'test_2', 'test_3'].map(name => ({ name, expression: 'x', expected: '1' }))
const module = (id: string, referenceSolution = 'fail'): AssistantModule => ({
  id,
  part: 'Basics',
  name: id,
  summary: 'S',
  keywords: [],
  content: {
    materials: [{ type: 'text', markdown: 'Hello' }],
    quiz: [],
    exercises: [{ id: `${id}-exercise`, title: 'T', statement: 'S', starterCode: 'fail', tests: tests as any, referenceSolution }],
    hintLadder: ['1', '2', '3'],
  },
})

function editor() {
  const course = reactive({ parts: ['Basics'], modules: [module('one'), module('two')] })
  const python = fakePython()
  const scope = effectScope()
  const issues = scope.run(() => useCourseIssues(() => course, () => python.runner))!
  const rules = () => issues.issues.value.map(issue => [issue.moduleId, issue.rule])
  return { course, python, issues, rules }
}

const pause = () => vi.advanceTimersByTimeAsync(recheckPauseMs + 100)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('course issues', () => {
  it('lists what a scan finds, and clears an issue once typing pauses on the fix', async () => {
    const { course, issues, rules } = editor()
    const scan = issues.scan(['one', 'two'])
    await vi.runAllTimersAsync()
    await scan
    expect(rules()).toEqual([['one', 'solution_fails'], ['two', 'solution_fails']])

    course.modules[0]!.content!.exercises[0]!.referenceSolution = 'pass'
    await vi.advanceTimersByTimeAsync(recheckPauseMs - 100)
    expect(rules()).toHaveLength(2)
    await pause()
    expect(rules()).toEqual([['two', 'solution_fails']])
  })

  it('runs nothing for edits to a module that was never checked', async () => {
    const { course, python } = editor()
    course.modules[0]!.summary = ''
    await pause()
    expect(python.runs).toEqual([])
  })

  it('keeps the modules already scanned when cancelled', async () => {
    const { course, issues, rules } = editor()
    course.modules[1]!.content!.exercises[0]!.referenceSolution = 'loop'
    const scan = issues.scan(['one', 'two'])
    await vi.advanceTimersByTimeAsync(100)
    expect(issues.progress.value).toEqual({ done: 1, total: 2 })
    issues.cancel()
    await expect(scan).resolves.toBeNull()
    expect(issues.progress.value).toBeNull()
    expect(rules()).toEqual([['one', 'solution_fails']])
  })

  it('forgets everything on reset, as when a draft is discarded', async () => {
    const { issues, rules } = editor()
    const scan = issues.scan(['one', 'two'])
    await vi.advanceTimersByTimeAsync(0)
    issues.reset()
    await vi.runAllTimersAsync()
    await expect(scan).resolves.toBeNull()
    expect(rules()).toEqual([])
  })
})
