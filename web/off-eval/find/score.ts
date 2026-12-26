// Scores Find's search over labelled questions at several thresholds. The search itself is the one
// the SysEval page runs (server/sys-eval).
import { defaultResearchConfig, researchOperation } from '../../server/agents'
import type { Embed } from '../../server/passage-search'
import { createFindSearch, findCourseId, type FindDocument, type FindQuestion } from '../../server/sys-eval'

export type { FindDocument }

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

export async function measureFindQuality(options: {
  documents: FindDocument[]
  questions: FindQuestion[]
  embed: Embed
  thresholds: number[]
}): Promise<FindQualityReport> {
  const { search, index } = createFindSearch(async () => options.documents, options.embed)
  const { passages } = await index()
  const byId = new Map(passages.map(passage => [passage.id, passage]))
  const research = (question: string, threshold: number) => researchOperation(
    { courseId: findCourseId, moduleName: '' }, question, [], search, { ...defaultResearchConfig, threshold },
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
