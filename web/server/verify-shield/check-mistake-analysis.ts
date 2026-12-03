import { mistakeAnalysisSchema, type MistakeAnalysis } from '../../shared/mistake-analysis'
import type { RuleCheck } from '../../shared/turn'
import type { StoredSubmission } from '../storage/submission-store'
import { namesQuizOption, solutionScreen } from './check-solution-disclosure'

// The rules of the analysis check, in the order they apply. The last check made decides.
export const analysisRuleIds = {
  evidence: 'analysis_evidence',
  schema: 'analysis_schema',
  observations: 'analysis_observations',
} as const

export type MistakeAnalysisVerdict = { checks: RuleCheck[] } & (
  | { decision: 'allow' | 'trim', analysis: MistakeAnalysis }
  | { decision: 'block', analysis: null }
)

type SubmissionEvidence = Pick<StoredSubmission, 'id' | 'studentId' | 'moduleId' | 'exerciseId' | 'outcome' | 'results'>

export type DiagnosticActivity = {
  id: string
  studentId: string
  courseId: string
  moduleId: string
} & (
  | { source: 'run', exerciseId: string, outcome: 'error' | 'failed' }
  | { source: 'quiz_answer', questionId: string, choice: number, correct: false }
  | { source: 'snapshot', exerciseId: string }
)

export interface DiagnosticMessage {
  source: 'student_message'
  id: string
  studentId: string
  courseId: string
  moduleId: string
  exerciseId: string
}

export function checkMistakeAnalysis(output: unknown, scope: {
  studentId: string
  courseId?: string
  moduleId: string
  exerciseId: string
  questionId?: string
  evidence: SubmissionEvidence | DiagnosticActivity | DiagnosticMessage
  referenceSolution: string
  quizAnswer?: { text: string, index: number }
}): MistakeAnalysisVerdict {
  const { evidence } = scope
  const checks: RuleCheck[] = []
  const block = (ruleId: string, reasonCode: string): MistakeAnalysisVerdict => {
    checks.push({ ruleId, passed: false, reasonCode })
    return { decision: 'block', analysis: null, checks }
  }
  if (!evidenceMatches(evidence, scope)) return block(analysisRuleIds.evidence, 'evidence_mismatch')
  checks.push({ ruleId: analysisRuleIds.evidence, passed: true, reasonCode: 'evidence_matches' })

  const parsed = mistakeAnalysisSchema.safeParse(output)
  if (!parsed.success) return block(analysisRuleIds.schema, 'schema_invalid')
  checks.push({ ruleId: analysisRuleIds.schema, passed: true, reasonCode: 'schema_valid' })

  const disclosesSolution = solutionScreen(scope.referenceSolution)
  const mistakes = parsed.data.mistakes.filter((mistake) => {
    const text = mistake.observation.normalize('NFKC').replace(/\p{Cf}/gu, '')
    // Only one line of prose passes. Compare with known reference statements
    // as well as rejecting source fragments and markup in a diagnosis.
    return mistake.evidenceRef === evidence.id
      && !/[\r\n\u2028\u2029`<>{}=]/.test(text)
      && !/\b\w+\s*\(|^(?:def|import|from|return|raise)\s+\S/i.test(text)
      && !/\breturn\s+['"]/i.test(text)
      && (scope.quizAnswer === undefined || !revealsQuizAnswer(text, scope.quizAnswer))
      && !disclosesSolution(text)
  })
  if (mistakes.length === 0) return block(analysisRuleIds.observations, 'no_observation_passed')
  if (mistakes.length < parsed.data.mistakes.length) {
    checks.push({ ruleId: analysisRuleIds.observations, passed: false, reasonCode: 'observations_trimmed' })
    return { decision: 'trim', analysis: { mistakes, pattern: null, suggestedFocus: 'none' }, checks }
  }
  checks.push({ ruleId: analysisRuleIds.observations, passed: true, reasonCode: 'all_observations_passed' })
  return { decision: 'allow', analysis: parsed.data, checks }
}

type AnalysisScope = Parameters<typeof checkMistakeAnalysis>[1]

// The evidence belongs to this student, module, course and target, and records a failure.
function evidenceMatches(evidence: AnalysisScope['evidence'], scope: AnalysisScope): boolean {
  if (evidence.studentId !== scope.studentId || evidence.moduleId !== scope.moduleId) return false
  if ('source' in evidence) {
    if (evidence.courseId !== scope.courseId) return false
    if (evidence.source === 'quiz_answer') return evidence.questionId === scope.questionId && evidence.correct === false
    return evidence.exerciseId === scope.exerciseId
      && (evidence.source !== 'run' || ['error', 'failed'].includes(evidence.outcome))
  }
  return evidence.exerciseId === scope.exerciseId && evidence.outcome === 'failed'
    && evidence.results.some(test => !test.passed)
}

function revealsQuizAnswer(text: string, answer: { text: string, index: number }): boolean {
  return namesQuizOption(text, answer) || /\b(?:correct|right) (?:answer|choice|option)\b/i.test(text)
}
