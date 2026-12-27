import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, reactive } from 'vue'
import { recheckPauseMs, useCourseIssues } from '../../app/lecturer/course-issues'
import type { AssistantModule, CourseSuggestion } from '../../shared/assistant'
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

// An editor whose scans also ask a stand-in Assistant.
function assisted(answer: (id: string) => CourseSuggestion[] = () => []) {
  const course = reactive({ parts: ['Basics'], modules: [module('one', 'pass'), module('two', 'pass')] })
  const asked: string[] = []
  const python = fakePython()
  const scope = effectScope()
  const issues = scope.run(() => useCourseIssues(() => course, () => python.runner, async (request) => {
    asked.push(request.module.id)
    return { suggestions: answer(request.module.id) }
  }))!
  const scan = async (ids: string[], suggest = true) => {
    const done = issues.scan(ids, { suggest })
    await vi.runAllTimersAsync()
    return done
  }
  return { course, asked, issues, scan, python }
}

const block: CourseSuggestion = { item: { kind: 'block', index: 0 }, text: 'A spelling mistake.' }

describe('suggestions', () => {
  it('come with a scan, and never with the fixed checks alone', async () => {
    const { issues, asked, scan } = assisted(() => [block])
    await scan(['one', 'two'], false)
    expect(asked).toEqual([])
    await scan(['one'])
    expect(asked).toEqual(['one'])
    await scan(['two'], false)
    expect(issues.suggestions.value.map(suggestion => [suggestion.moduleId, suggestion.text])).toEqual([['one', 'A spelling mistake.']])
  })

  it('are marked changed, follow a moved block, and go with a removed one', async () => {
    const { course, issues, scan } = assisted(id => id === 'one' ? [block] : [])
    await scan(['one'])
    const materials = course.modules[0]!.content!.materials
    materials.unshift({ type: 'text', markdown: 'Above' })
    expect(issues.suggestions.value.map(suggestion => suggestion.changed)).toEqual([false])
    ;(materials[1] as { markdown: string }).markdown = 'Hello there'
    expect(issues.suggestions.value.map(suggestion => suggestion.changed)).toEqual([true])
    materials.splice(1, 1)
    expect(issues.suggestions.value).toEqual([])
  })

  it('can be dismissed', async () => {
    const { issues, scan } = assisted(() => [block])
    await scan(['one'])
    issues.dismiss(issues.suggestions.value[0]!.key)
    expect(issues.suggestions.value).toEqual([])
  })

  it('are said to be missing when the call fails, keeping the verified issues', async () => {
    const { course, issues, scan } = assisted(() => { throw new Error('down') })
    course.modules[0]!.summary = ''
    await scan(['one'])
    expect(issues.issues.value.map(issue => issue.rule)).toEqual(['empty_field'])
    expect(issues.missing.value).toBe(1)
  })

  it('wait for Python to start only once in a scan', async () => {
    const course = reactive({ parts: ['Basics'], modules: [module('one'), module('two')] })
    const python = fakePython({ boots: false })
    const issues = effectScope().run(() => useCourseIssues(() => course, () => python.runner))!
    const done = issues.scan(['one', 'two'])
    await vi.runAllTimersAsync()
    await expect(done).resolves.toMatchObject({ unchecked: true })
    expect(python.runs).toHaveLength(1)
  })
})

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
