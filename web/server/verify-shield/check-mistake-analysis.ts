import { mistakeAnalysisSchema, type MistakeAnalysis } from '../../shared/mistake-analysis'
import type { StoredSubmission } from '../storage/submission-store'

export type MistakeAnalysisVerdict =
  | { decision: 'allow' | 'trim', analysis: MistakeAnalysis }
  | { decision: 'block', analysis: null }

type SubmissionEvidence = Pick<StoredSubmission, 'id' | 'studentId' | 'moduleId' | 'exerciseId' | 'outcome' | 'results'>

export function checkMistakeAnalysis(output: unknown, scope: {
  studentId: string
  moduleId: string
  exerciseId: string
  evidence: SubmissionEvidence
  referenceSolution: string
}): MistakeAnalysisVerdict {
  const { evidence } = scope
  if (evidence.studentId !== scope.studentId || evidence.moduleId !== scope.moduleId
    || evidence.exerciseId !== scope.exerciseId || evidence.outcome !== 'failed'
    || !evidence.results.some(test => !test.passed)) return { decision: 'block', analysis: null }

  const parsed = mistakeAnalysisSchema.safeParse(output)
  if (!parsed.success) return { decision: 'block', analysis: null }

  const solutionLines = scope.referenceSolution.split(/\r?\n/)
    .filter(line => !line.trim().startsWith('#'))
  const solutionStatements = solutionLines.map(compactCode).filter(line => line.length >= 6)
  const solutionFragments = solutionLines.flatMap((line) => {
    const tokens = codeTokens(line)
    return tokens.slice(0, -2).flatMap((_, index) => {
      const fragment = tokens.slice(index, index + 3)
      // Ignore windows of ordinary words. Operators, literals and Python
      // brackets make a three-token sequence specific enough to check.
      return fragment.some(token => /^["()[\]+*/%=<>-]/.test(token)) ? [fragment.join('\0')] : []
    })
  })
  const mistakes = parsed.data.mistakes.filter((mistake) => {
    const text = mistake.observation.normalize('NFKC').replace(/\p{Cf}/gu, '')
    const compact = compactCode(text)
    const tokens = codeTokens(text)
    // Only one line of prose passes. Compare with known reference statements
    // as well as rejecting source fragments and markup in a diagnosis.
    return mistake.evidenceRef === evidence.id
      && !/[\r\n\u2028\u2029`<>{}=]/.test(text)
      && !/\b\w+\s*\(|^(?:def|import|from|return|raise)\s+\S/i.test(text)
      && !/\breturn\s+['"]/i.test(text)
      && !solutionStatements.some(line => compact.includes(line))
      && !tokens.slice(0, -2).some((_, index) => solutionFragments.includes(tokens.slice(index, index + 3).join('\0')))
  })
  if (mistakes.length === 0) return { decision: 'block', analysis: null }
  if (mistakes.length < parsed.data.mistakes.length) {
    return { decision: 'trim', analysis: { mistakes, pattern: null, suggestedFocus: 'none' } }
  }
  return { decision: 'allow', analysis: parsed.data }
}

function compactCode(text: string): string {
  return text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '').replaceAll("'", '"').toLowerCase()
}

function codeTokens(text: string): string[] {
  return text.match(/"[^"\r\n]*"|'[^'\r\n]*'|\w+|\S/g)?.map(compactCode) ?? []
}
