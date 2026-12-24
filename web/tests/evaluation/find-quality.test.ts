import { describe, expect, it, vi } from 'vitest'
import { findQuestions } from '../../off-eval/find/questions'
import { measureFindQuality, renderFindQuality, type FindDocument } from '../../off-eval/find/score'
import courseSpec from '../../course-specs/intro-python.json'

const passage = (text: string, section: string) => ({ text, section, page: 1 })

const documents: FindDocument[] = [
  { url: '/loops.pdf', title: 'Loops', passages: [passage('loops', 'The for loop'), passage('range', 'Counting with range')] },
  { url: '/history.pdf', title: 'History', passages: [passage('history', 'The beginning')] },
]

// Each text is one direction, so a score is the cosine written here.
const at = (cosine: number, axis: number) => [0, 1, 2].map(index => index === axis ? cosine : 0).concat(Math.sqrt(1 - cosine * cosine))
const vectors: Record<string, number[]> = {
  'loops': [1, 0, 0, 0],
  'range': [0, 1, 0, 0],
  'history': [0, 0, 1, 0],
  'how do I repeat': at(0.9, 0),
  'who made it': at(0.7, 2),
  'capital of Vietnam': at(0.6, 2),
  // Found only through the rule-based rewrite of 'what is a decorator', its content words.
  'what is a decorator': at(0.1, 2),
  'decorator': at(0.85, 2),
}
const embed = async (texts: readonly string[]) => texts.map(text => vectors[text] ?? [0, 0, 0, 1])

const measure = (thresholds: number[]) => measureFindQuality({
  documents,
  embed,
  thresholds,
  questions: [
    { question: 'how do I repeat', files: ['/loops.pdf'], section: 'The for loop' },
    { question: 'who made it', files: ['/history.pdf'] },
    { question: 'capital of Vietnam', files: [] },
    { question: 'what is a decorator', files: [] },
  ],
})

describe('find search quality', () => {
  it('counts found, missed and wrongly found questions at each threshold', async () => {
    const report = await measure([0.5, 0.8, 0.88])
    expect(report.rows).toEqual([
      { threshold: 0.5, related: 2, first: 2, topThree: 2, missed: 0, section: 1, withSection: 1, unrelated: 2, wronglyFound: 2 },
      // The decorator question is found through its rewrite, as the turn would find it.
      { threshold: 0.8, related: 2, first: 1, topThree: 1, missed: 1, section: 1, withSection: 1, unrelated: 2, wronglyFound: 1 },
      { threshold: 0.88, related: 2, first: 1, topThree: 1, missed: 1, section: 1, withSection: 1, unrelated: 2, wronglyFound: 0 },
    ])
  })

  it('reports the best score any of the queries reached and which questions failed', async () => {
    const report = await measure([0.8])
    expect(report.questions.map(question => [question.question, question.best.url, Number(question.best.score.toFixed(2))])).toEqual([
      ['how do I repeat', '/loops.pdf', 0.9],
      ['who made it', '/history.pdf', 0.7],
      ['capital of Vietnam', '/history.pdf', 0.6],
      ['what is a decorator', '/history.pdf', 0.85],
    ])
    const text = renderFindQuality(report, 0.8)
    expect(text).toContain('| 0.80 | 1/2 | 1/2 | 1/2 | 1/1 | 1/2 |')
    expect(text).toContain('Missed: who made it')
    expect(text).toContain('Wrongly found: what is a decorator')
  })

  it('embeds each text once however many thresholds are measured', async () => {
    const spy = vi.fn(embed)
    await measureFindQuality({ documents, embed: spy, thresholds: [0.5, 0.8], questions: [{ question: 'who made it', files: [] }] })
    const sent = spy.mock.calls.flatMap(([texts]) => texts)
    expect(sent).toHaveLength(new Set(sent).size)
  })

  it('labels questions with files the demo course lists, including enough unrelated ones', () => {
    const listed = courseSpec.extraMaterials.map(file => file.url)
    expect(findQuestions.flatMap(question => question.files).filter(url => !listed.includes(url))).toEqual([])
    expect(findQuestions.length).toBeGreaterThanOrEqual(20)
    expect(findQuestions.length).toBeLessThanOrEqual(30)
    expect(findQuestions.filter(question => !question.files.length).length).toBeGreaterThanOrEqual(8)
  })
})
