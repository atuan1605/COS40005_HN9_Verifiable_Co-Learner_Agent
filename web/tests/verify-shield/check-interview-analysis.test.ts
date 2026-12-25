import { describe, expect, it } from 'vitest'
import { checkInterviewAnalysis } from '../../server/verify-shield'

const scope = {
  modules: [{ id: 'loops', name: 'Loops' }, { id: 'strings', name: 'Strings' }],
  turns: [
    { number: 1, moduleId: 'loops', notYetStudied: false, answer: 'A loop repeats lines\nuntil the list is done.' },
    { number: 2, moduleId: 'strings', notYetStudied: true, answer: 'I think a string can be changed in place.' },
    { number: 3, moduleId: 'loops', notYetStudied: false, answer: null },
  ],
}

const quote = (number: number, text: string) => ({ number, text })
const output = {
  summary: 'The student explained what a loop does. Strings were harder for them.',
  topics: [{ moduleId: 'loops', explained: 'Explained what a loop does, not why.', quotes: [quote(1, 'repeats lines until the list is done')] }],
  unclear: [{ point: 'Believes a string can be changed.', quotes: [quote(2, 'a string can be changed in place')] }],
  followUps: ['What happens to a string when you call upper on it?'],
}

const check = (changes: Record<string, unknown> = {}) => checkInterviewAnalysis({ ...output, ...changes }, scope)

describe('checkInterviewAnalysis', () => {
  it('allows quoted statements and names each topic from the course', () => {
    const verdict = check()
    expect(verdict.decision).toBe('allow')
    expect(verdict.analysis).toEqual({
      ...output,
      topics: [{ ...output.topics[0], moduleName: 'Loops', notYetStudied: false }],
    })
  })

  it('marks a topic asked about while its module was closed', () => {
    const verdict = check({ topics: [{ moduleId: 'strings', explained: 'Named what a string is.', quotes: [quote(2, 'a string')] }] })
    expect(verdict.analysis!.topics[0]).toMatchObject({ moduleName: 'Strings', notYetStudied: true })
  })

  it.each([
    ['an invented quote', quote(1, 'a loop runs forever')],
    ['a quote from another answer', quote(1, 'a string can be changed')],
    ['a quote of a question not answered', quote(3, 'repeats')],
    ['a quote of no question', quote(9, 'repeats')],
    ['part of a word', quote(1, 'eats lines')],
    ['an empty quote', quote(1, '  ')],
  ])('trims a statement with %s', (_, bad) => {
    const verdict = check({ unclear: [...output.unclear, { point: 'Something else.', quotes: [quote(1, 'A loop'), bad] }] })
    expect(verdict.decision).toBe('trim')
    expect(verdict.analysis!.unclear).toEqual(output.unclear)
    expect(verdict.checks.some(item => !item.passed)).toBe(true)
  })

  it('trims a statement that quotes nothing', () => {
    expect(check({ unclear: [{ point: 'Vague.', quotes: [] }] })).toMatchObject({ decision: 'trim', analysis: { unclear: [] } })
  })

  it.each([
    'Overall I would give this 7/10.',
    'The student scores 8 out of 10.',
    'Grade: B.',
    'This is a distinction level answer.',
    'The student is at an intermediate level.',
    'Level of understanding: high.',
    'They are a beginner programmer.',
    'The student should pass.',
    'The student passed the interview.',
    'I recommend moving on to the next module.',
    'The student needs to revise loops.',
    'The student is ready to move on.',
    'This is High Distinction work.',
    'These are credit standard answers.',
    'About 80% of the answers were sound.',
  ])('trims a score, level, pass or recommendation: %s', (grade) => {
    const verdict = check({ summary: `${output.summary} ${grade}`, followUps: [grade, ...output.followUps] })
    expect(verdict.decision).toBe('trim')
    expect(verdict.analysis!.summary).toBe(output.summary)
    expect(verdict.analysis!.followUps).toEqual(output.followUps)
  })

  it.each([
    'They passed the list to the function.',
    'They drew a distinction between a list and a string.',
    'They described how score is updated inside the loop.',
    'They could not say why an intermediate variable helps.',
    'They explained the difference between the levels of indentation.',
    'They said the program should print each name.',
    'They used 10 % 3 to get a remainder.',
  ])('keeps a plain description: %s', (sentence) => {
    expect(check({ summary: sentence })).toMatchObject({ decision: 'allow', analysis: { summary: sentence } })
  })

  it('trims a topic the Interview never asked about', () => {
    const verdict = check({ topics: [...output.topics, { moduleId: 'files', explained: 'x', quotes: [quote(1, 'A loop')] }] })
    expect(verdict).toMatchObject({ decision: 'trim' })
    expect(verdict.analysis!.topics).toHaveLength(1)
  })

  it('blocks an analysis with no quoted statement left', () => {
    const verdict = check({ topics: [], unclear: [{ point: 'Vague.', quotes: [quote(1, 'never said')] }] })
    expect(verdict).toMatchObject({ decision: 'block', analysis: null })
  })

  it.each([null, {}, { summary: 'Only words.' }])('blocks output without the expected shape', (bad) => {
    const verdict = checkInterviewAnalysis(bad, scope)
    expect(verdict).toMatchObject({ decision: 'block', analysis: null })
    expect(verdict.checks.at(-1)!.ruleId).toBe('interview_analysis_schema')
  })
})
