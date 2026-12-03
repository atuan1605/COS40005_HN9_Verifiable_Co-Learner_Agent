import { describe, expect, it } from 'vitest'
import { buildPlanningBrief, type BriefModule, type PlanningBriefInput } from '../server/co-learner'

const hello: BriefModule = {
  id: 'hello',
  name: 'Hello Python',
  exercises: [{ id: 'say_hello', title: 'Say hello' }],
  quiz: [{ id: 'print-text', prompt: 'Which call prints text?' }],
}

const loops: BriefModule = {
  id: 'loops',
  name: 'Loops',
  exercises: [{ id: 'sum_of_a_list', title: 'Sum of a list' }],
  quiz: [{ id: 'running-total', prompt: 'Where should you set a running total to zero?' }],
}

function input(overrides: Partial<PlanningBriefInput> = {}): PlanningBriefInput {
  return {
    modules: [hello, loops],
    weakSpots: [],
    quizAnswers: [],
    masteries: [],
    masteryThreshold: 0.95,
    approaches: [],
    ...overrides,
  }
}

describe('buildPlanningBrief', () => {
  it('turns a retrieved passage into a finding that names the passage', () => {
    const brief = buildPlanningBrief(input({
      passages: [{ moduleId: 'loops', passage: { passageId: 'byte-5-3', documentTitle: 'A Byte of Python', section: '5.3', page: 41 } }],
    }))
    expect(brief.findings).toEqual([{
      id: 'passage:loops:passage:byte-5-3',
      record: 'passage:byte-5-3',
      moduleId: 'loops',
      text: 'A concept question in Loops was answered from §5.3 of A Byte of Python, p. 41.',
    }])
    expect(brief.records).toEqual(['passage:byte-5-3'])
    expect(brief.passages).toEqual([{ passageId: 'byte-5-3', documentTitle: 'A Byte of Python', section: '5.3', page: 41 }])
  })

  it('turns an unresolved mistake into a finding naming its record and module', () => {
    const brief = buildPlanningBrief(input({
      weakSpots: [{ moduleId: 'loops', targets: [{ kind: 'exercise', id: 'sum_of_a_list' }] }],
    }))
    expect(brief.findings).toEqual([{
      id: 'mistake:loops:exercise:sum_of_a_list',
      record: 'exercise:sum_of_a_list',
      moduleId: 'loops',
      text: 'Mistakes on Sum of a list are still unresolved in Loops.',
    }])
    expect(brief.records).toEqual(['exercise:sum_of_a_list'])
  })

  it('turns a wrongly answered quiz question into a finding', () => {
    const brief = buildPlanningBrief(input({
      quizAnswers: [
        { moduleId: 'hello', questionId: 'print-text', correct: false },
        { moduleId: 'loops', questionId: 'running-total', correct: true },
      ],
    }))
    expect(brief.findings).toEqual([{
      id: 'quiz:hello:question:print-text',
      record: 'question:print-text',
      moduleId: 'hello',
      text: 'The quiz question "Which call prints text?" was answered wrongly in Hello Python.',
    }])
  })

  it('reports a module below the mastery threshold and leaves mastery above it alone', () => {
    const brief = buildPlanningBrief(input({
      masteries: [
        { moduleId: 'hello', mastery: 0.5 },
        { moduleId: 'loops', mastery: 1 },
      ],
    }))
    expect(brief.findings.map(finding => finding.id)).toEqual(['mastery:hello'])
    expect(brief.findings[0]!.text).toBe('Mastery of Hello Python is 50 percent.')
    expect(brief.records).toEqual(['module:hello'])
  })

  it('reports an approach written but not yet tried', () => {
    const brief = buildPlanningBrief(input({
      approaches: [{ moduleId: 'loops', exerciseId: 'sum_of_a_list' }],
    }))
    expect(brief.findings).toEqual([{
      id: 'approach:loops:exercise:sum_of_a_list',
      record: 'exercise:sum_of_a_list',
      moduleId: 'loops',
      text: 'An approach for Sum of a list is written in Loops but not yet tried.',
    }])
  })

  it('keeps one finding per record, preferring the mistake', () => {
    const brief = buildPlanningBrief(input({
      weakSpots: [{ moduleId: 'loops', targets: [{ kind: 'exercise', id: 'sum_of_a_list' }] }],
      quizAnswers: [{ moduleId: 'loops', questionId: 'running-total', correct: false }],
      approaches: [{ moduleId: 'loops', exerciseId: 'sum_of_a_list' }],
    }))
    expect(brief.findings.map(finding => finding.id)).toEqual([
      'mistake:loops:exercise:sum_of_a_list',
      'quiz:loops:question:running-total',
    ])
    expect(brief.records).toEqual(['exercise:sum_of_a_list', 'question:running-total'])
  })

  it('carries a finding from an earlier unlocked module into a later module brief, naming that module', () => {
    const brief = buildPlanningBrief(input({
      weakSpots: [{ moduleId: 'hello', targets: [{ kind: 'exercise', id: 'say_hello' }] }],
    }))
    expect(brief.findings[0]).toMatchObject({ moduleId: 'hello' })
    expect(brief.findings[0]!.text).toContain('Hello Python')
  })

  it('ignores records that belong to no unlocked module', () => {
    const brief = buildPlanningBrief(input({
      weakSpots: [{ moduleId: 'functions', targets: [{ kind: 'exercise', id: 'say_hello' }] }],
      quizAnswers: [{ moduleId: 'hello', questionId: 'unknown', correct: false }],
    }))
    expect(brief.findings).toEqual([])
    expect(brief.records).toEqual([])
  })

  it('orders findings by module order, then by id', () => {
    const brief = buildPlanningBrief(input({
      masteries: [{ moduleId: 'loops', mastery: 0.4 }, { moduleId: 'hello', mastery: 0.2 }],
      quizAnswers: [{ moduleId: 'hello', questionId: 'print-text', correct: false }],
    }))
    expect(brief.findings.map(finding => finding.id)).toEqual([
      'mastery:hello',
      'quiz:hello:question:print-text',
      'mastery:loops',
    ])
  })
})
