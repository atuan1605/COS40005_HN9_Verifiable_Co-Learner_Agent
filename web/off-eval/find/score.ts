// Scores Find's search over labelled questions. Each question goes through the research operation
// the turn runs, so the rule-based rewrite is tried when the question itself finds nothing. No
// model rewrites here.
// Passages are ranked in memory by cosine similarity, as the database function scores them.
import { defaultResearchConfig, researchOperation } from '../../server/agents'
import type { Embed, Passage, PassageContent, PassageSearch } from '../../server/passage-search'
import type { ExtraMaterial } from '../../shared/turn'
import type { FindQuestion } from './questions'

export interface FindDocument extends ExtraMaterial {
  passages: PassageContent[]
}

export interface ThresholdRow {
  threshold: number
  // Questions a file answers: found at rank 1, within the passages handed on, or not there.
  related: number
  first: number
  topThree: number
  missed: number
  // Of the questions that name a section, those whose section was handed on.
  section: number
  withSection: number
  unrelated: number
  wronglyFound: number
}

export interface QuestionResult extends FindQuestion {
  // The highest score any of the queries reached, whatever the threshold.
  best: { score: number, url: string, section: string }
  // What was handed on at each threshold, best first.
  found: { url: string, section: string, score: number }[][]
}

export interface FindQualityReport {
  passageCount: number
  rows: ThresholdRow[]
  questions: QuestionResult[]
}

const courseId = 'find-quality'

export async function measureFindQuality(options: {
  documents: FindDocument[]
  questions: FindQuestion[]
  embed: Embed
  thresholds: number[]
}): Promise<FindQualityReport> {
  const passages: Omit<Passage, 'score'>[] = options.documents.flatMap(document => document.passages.map((passage, position) => ({
    ...passage, id: `${document.url}:${position}`, documentId: document.url, documentTitle: document.title, courseId,
  })))
  const vectors = await options.embed(passages.map(passage => passage.text))
  const queries = new Map<string, number[]>()
  const search: PassageSearch = {
    indexDocument: async () => {},
    async search(_course, query, limit) {
      let vector = queries.get(query)
      if (!vector) {
        vector = (await options.embed([query]))[0]!
        queries.set(query, vector)
      }
      return passages
        .map((passage, position) => ({ ...passage, score: cosine(vector, vectors[position]!) }))
        .sort((left, right) => right.score - left.score)
        .slice(0, limit)
    },
  }
  const byId = new Map(passages.map(passage => [passage.id, passage]))
  const research = (question: string, threshold: number) => researchOperation(
    { courseId, moduleName: '' }, question, [], search, { ...defaultResearchConfig, threshold },
  )

  const questions: QuestionResult[] = []
  for (const question of options.questions) {
    // No passage reaches an infinite threshold, so every query the turn could try is tried.
    const scored = (await research(question.question, Infinity)).rounds.flatMap(round => round.passages)
    const top = scored.reduce((best, passage) => passage.score > best.score ? passage : best)
    const found: QuestionResult['found'] = []
    for (const threshold of options.thresholds) {
      const { passages: handed } = await research(question.question, threshold)
      found.push(handed.map(passage => ({ url: passage.documentId, section: passage.section, score: passage.score })))
    }
    const { documentId, section } = byId.get(top.id)!
    questions.push({ ...question, best: { score: top.score, url: documentId, section }, found })
  }

  const related = questions.filter(question => question.files.length)
  const unrelated = questions.filter(question => !question.files.length)
  const rows = options.thresholds.map((threshold, index) => {
    const topThree = related.filter(question => question.found[index]!.some(passage => question.files.includes(passage.url))).length
    const withSection = related.filter(question => question.section)
    return {
      threshold,
      related: related.length,
      first: related.filter(question => question.files.includes(question.found[index]![0]?.url ?? '')).length,
      topThree,
      missed: related.length - topThree,
      section: withSection.filter(question => question.found[index]!.some(passage => question.files.includes(passage.url) && passage.section === question.section)).length,
      withSection: withSection.length,
      unrelated: unrelated.length,
      wronglyFound: unrelated.filter(question => question.found[index]!.length).length,
    }
  })
  return { passageCount: passages.length, rows, questions }
}

// Both vectors are normalized, so their dot product is the cosine similarity.
function cosine(left: number[], right: number[]): number {
  return left.reduce((sum, value, index) => sum + value * right[index]!, 0)
}

// The table over the thresholds, then what went wrong at `threshold` and every best score.
export function renderFindQuality(report: FindQualityReport, threshold: number): string {
  const lines = [
    `${report.passageCount} passages, ${report.questions.length} questions.`,
    '',
    '| Threshold | Expected file at rank 1 | In the top 3 | Missed | Section in the top 3 | Unrelated wrongly found |',
    '| --- | --- | --- | --- | --- | --- |',
    ...report.rows.map(row => `| ${row.threshold.toFixed(2)} | ${row.first}/${row.related} | ${row.topThree}/${row.related} | ${row.missed}/${row.related} | ${row.section}/${row.withSection} | ${row.wronglyFound}/${row.unrelated} |`),
  ]
  const index = report.rows.findIndex(row => row.threshold === threshold)
  if (index >= 0) {
    lines.push('', `At ${threshold.toFixed(2)}:`)
    for (const question of report.questions) {
      const found = question.found[index]!
      if (question.files.length && !found.some(passage => question.files.includes(passage.url))) lines.push(`- Missed: ${question.question}`)
      if (!question.files.length && found.length) lines.push(`- Wrongly found: ${question.question} (${found[0]!.url}, ${found[0]!.section})`)
    }
  }
  lines.push('', 'Best score of each question over every query tried:', '')
  for (const question of [...report.questions].sort((left, right) => right.best.score - left.best.score)) {
    const expected = !question.files.length ? 'unrelated' : question.files.includes(question.best.url) ? 'expected file' : 'other file'
    lines.push(`- ${question.best.score.toFixed(3)} ${expected}: ${question.question} (${question.best.url}, ${question.best.section})`)
  }
  return lines.join('\n')
}
