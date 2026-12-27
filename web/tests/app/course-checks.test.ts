import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCourseChecker, publishVerdict } from '../../app/lecturer/course-checks'
import type { AssistantExercise, AssistantModule } from '../../shared/assistant'
import { fakePython } from './fake-python'

const tests = ['test_1', 'test_2', 'test_3'].map(name => ({ name, expression: 'x', expected: '1' })) as AssistantExercise['tests']
const exercise = (id: string, changes: Partial<AssistantExercise> = {}): AssistantExercise =>
  ({ id, title: `Title ${id}`, statement: 'S', starterCode: 'fail', tests, referenceSolution: 'pass', ...changes })
const question = (id: string) => ({ id, prompt: 'Q', choices: ['a', 'b', 'c', 'd'] as [string, string, string, string], correctIndex: 0 as const, explanation: 'E' })
const module = (exercises: AssistantExercise[] = [exercise('one')]): AssistantModule => ({
  id: 'm1',
  part: 'Basics',
  name: 'Variables',
  summary: 'Naming values',
  keywords: [],
  content: { materials: [{ type: 'text', markdown: 'Hello' }], quiz: [question('q1'), question('q2'), question('q3')], exercises, hintLadder: ['1', '2', '3'] },
})

const check = (of: AssistantModule, python = fakePython()) => createCourseChecker(() => python.runner).checkModule(of, ['Basics'])
const found = async (of: AssistantModule) => {
  const report = check(of)
  await vi.runAllTimersAsync()
  return (await report).issues.map(issue => [issue.rule, issue.item])
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('fixed checks', () => {
  it('find nothing in a sound module, nor in one listed without content', async () => {
    expect(await found(module())).toEqual([])
    expect(await found({ ...module(), content: undefined })).toEqual([])
  })

  it('find a reference solution that fails, and starter code that already passes', async () => {
    expect(await found(module([exercise('a', { referenceSolution: 'fail' }), exercise('b', { starterCode: 'pass' })]))).toEqual([
      ['solution_fails', { kind: 'exercise', id: 'a' }],
      ['starter_passes', { kind: 'exercise', id: 'b' }],
    ])
  })

  it('find empty fields, starter text and identical choices', async () => {
    const bad = module()
    bad.summary = ' '
    bad.content!.materials = [{ type: 'text', markdown: 'New text' }]
    bad.content!.quiz[1] = { ...question('q2'), choices: ['a', 'b', 'a ', 'd'] }
    bad.content!.hintLadder = ['1', '', '3']
    expect(await found(bad)).toEqual([
      ['empty_field', { kind: 'details' }],
      ['empty_field', { kind: 'block', index: 0 }],
      ['empty_field', { kind: 'hint', index: 1 }],
      ['same_choices', { kind: 'question', id: 'q2' }],
    ])
  })

  it('stop a check at ten seconds, count it as failed, and carry on', async () => {
    const python = fakePython()
    const report = check(module([exercise('a', { referenceSolution: 'loop' }), exercise('b', { referenceSolution: 'fail' })]), python)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(python.runs).toEqual(['loop'])
    await vi.advanceTimersByTimeAsync(1)
    await vi.runAllTimersAsync()
    const { issues, unchecked } = await report
    expect(issues.map(issue => issue.item)).toEqual([{ kind: 'exercise', id: 'a' }, { kind: 'exercise', id: 'b' }])
    expect(issues[0]!.text).toContain('ten seconds')
    expect(unchecked).toBe(false)
  })

  it('do not count the time Python takes to start', async () => {
    const report = check(module(), fakePython({ startAfterMs: 50_000 }))
    await vi.runAllTimersAsync()
    expect((await report).issues).toEqual([])
  })

  it('report exercises as unchecked, not as issues, when Python cannot start', async () => {
    const broken = module()
    broken.name = ''
    const report = await check(broken, fakePython({ boots: false }))
    expect(report.unchecked).toBe(true)
    expect(report.issues.map(issue => issue.rule)).toEqual(['empty_field'])
  })

  it('give Python sixty seconds to start, then leave the exercises unchecked', async () => {
    const python = fakePython({ startAfterMs: 1_000_000 })
    const report = check(module(), python)
    await vi.advanceTimersByTimeAsync(60_000)
    await expect(report).resolves.toEqual({ issues: [], unchecked: true })
  })

  it('name a module with no materials as such', async () => {
    const empty = module()
    empty.content!.materials = []
    const report = check(empty)
    await vi.runAllTimersAsync()
    expect((await report).issues.map(issue => issue.text)).toEqual(['Materials: still to write: materials.'])
  })

  it('run one exercise at a time, and stop when cancelled', async () => {
    const python = fakePython()
    const checker = createCourseChecker(() => python.runner)
    const cancel = new AbortController()
    const first = checker.checkModule(module([exercise('a', { referenceSolution: 'loop' })]), ['Basics'], { signal: cancel.signal })
    const cancelled = expect(first).rejects.toThrow('Stopped')
    const second = checker.checkModule(module([exercise('b')]), ['Basics'])
    await vi.advanceTimersByTimeAsync(1_000)
    expect(python.runs).toEqual(['loop'])
    cancel.abort()
    await vi.runAllTimersAsync()
    await cancelled
    expect((await second).issues).toEqual([])
    expect(python.runs).toEqual(['loop', 'pass', 'fail'])
  })
})

describe('publishing', () => {
  it('is stopped by any verified issue', () => {
    const issue = { moduleId: 'm1', item: { kind: 'details' }, rule: 'empty_field', text: 'x' } as const
    expect(publishVerdict({ issues: [issue], unchecked: false }).allowed).toBe(false)
    expect(publishVerdict({ issues: [], unchecked: false })).toEqual({ allowed: true, warning: null })
  })

  it('is allowed, with a warning, when the exercises could not be checked', () => {
    expect(publishVerdict({ issues: [], unchecked: true })).toEqual({ allowed: true, warning: 'The exercises could not be checked.' })
  })
})
