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
    .map(compactCode)
    .filter(line => line.length >= 6)
  const mistakes = parsed.data.mistakes.filter((mistake) => {
    const text = mistake.observation.normalize('NFKC').replace(/\p{Cf}/gu, '')
    const compact = compactCode(text)
    // Only one line of prose passes. Compare with known reference statements
    // as well as rejecting source fragments and markup in a diagnosis.
    return mistake.evidenceRef === evidence.id
      && !/[\r\n`<>{}=]/.test(text)
      && !/\b\w+\s*\(|^(?:def|import|from|return|raise)\s+\S/i.test(text)
      && !solutionLines.some(line => compact.includes(line))
  })
  if (mistakes.length === 0) return { decision: 'block', analysis: null }
  if (mistakes.length < parsed.data.mistakes.length) {
    return { decision: 'trim', analysis: { mistakes, pattern: null, suggestedFocus: 'none' } }
  }
  return { decision: 'allow', analysis: parsed.data }
}

function compactCode(text: string): string {
  return text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '').toLowerCase()
}
