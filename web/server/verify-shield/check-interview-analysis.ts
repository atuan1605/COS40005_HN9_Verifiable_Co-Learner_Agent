import { z } from 'zod'
import type { InterviewAnalysis, InterviewQuote } from '../../shared/interview'
import type { RuleCheck } from '../../shared/turn'

// The fixed checks on the Interviewer's analysis (ADR 0027). They always run, whatever the
// VerifyShield switch says. A statement that fails is trimmed; with no quoted statement left the
// analysis is blocked. The last check made decides.
export const interviewAnalysisRuleIds = {
  schema: 'interview_analysis_schema',
  quotes: 'interview_analysis_quotes',
  judgement: 'interview_analysis_no_grade',
  statements: 'interview_analysis_statements',
} as const

const text = z.string().trim().max(2000)
const quotes = z.array(z.object({ number: z.number().int(), text })).max(20)

export const interviewAnalysisSchema = z.object({
  summary: text,
  topics: z.array(z.object({ moduleId: z.string().max(200), explained: text, quotes })).max(20),
  unclear: z.array(z.object({ point: text, quotes })).max(20),
  followUps: z.array(text).max(20),
})

export type InterviewAnalysisVerdict = { checks: RuleCheck[] } & (
  | { decision: 'allow' | 'trim', analysis: InterviewAnalysis }
  | { decision: 'block', analysis: null }
)

export interface InterviewAnalysisScope {
  modules: readonly { id: string, name: string }[]
  turns: readonly { number: number, moduleId: string, notYetStudied: boolean, answer: string | null }[]
}

export function checkInterviewAnalysis(output: unknown, scope: InterviewAnalysisScope): InterviewAnalysisVerdict {
  const checks: RuleCheck[] = []
  const block = (ruleId: string, reasonCode: string): InterviewAnalysisVerdict => {
    checks.push({ ruleId, passed: false, reasonCode })
    return { decision: 'block', analysis: null, checks }
  }
  const parsed = interviewAnalysisSchema.safeParse(output)
  if (!parsed.success) return block(interviewAnalysisRuleIds.schema, 'schema_invalid')
  checks.push({ ruleId: interviewAnalysisRuleIds.schema, passed: true, reasonCode: 'schema_valid' })

  let misquoted = false
  let graded = false
  const quoted = (items: readonly InterviewQuote[]) => {
    const found = items.length > 0 && items.every(item => holds(scope, item))
    if (!found) misquoted = true
    return found
  }
  const ungraded = (statement: string) => {
    const clean = !grades(statement)
    if (!clean) graded = true
    return clean
  }

  const topics = parsed.data.topics.flatMap((topic) => {
    const module = scope.modules.find(item => item.id === topic.moduleId)
    const asked = scope.turns.filter(turn => turn.moduleId === topic.moduleId)
    if (!module || asked.length === 0) {
      misquoted = true
      return []
    }
    if (!quoted(topic.quotes) || !ungraded(topic.explained)) return []
    return [{ ...topic, moduleName: module.name, notYetStudied: asked.some(turn => turn.notYetStudied) }]
  })
  const unclear = parsed.data.unclear.filter(item => quoted(item.quotes) && ungraded(item.point))
  const followUps = parsed.data.followUps.filter(ungraded)
  // The summary is trimmed by the sentence, so one remark does not take the rest with it.
  const sentences = parsed.data.summary.split(/(?<=[.!?])\s+/)
  const kept = sentences.filter(ungraded)
  const summary = kept.length === sentences.length ? parsed.data.summary : kept.join(' ')

  checks.push({ ruleId: interviewAnalysisRuleIds.quotes, passed: !misquoted, reasonCode: misquoted ? 'statements_trimmed' : 'quotes_found' })
  checks.push({ ruleId: interviewAnalysisRuleIds.judgement, passed: !graded, reasonCode: graded ? 'grade_trimmed' : 'no_grade' })
  if (topics.length === 0 && unclear.length === 0) return block(interviewAnalysisRuleIds.statements, 'no_statement_passed')

  const trimmed = misquoted || graded
  checks.push({ ruleId: interviewAnalysisRuleIds.statements, passed: !trimmed, reasonCode: trimmed ? 'statements_trimmed' : 'all_statements_passed' })
  return { decision: trimmed ? 'trim' : 'allow', analysis: { summary, topics, unclear, followUps }, checks }
}

// Word for word in the answer it names, whitespace aside: a run of spaces or line breaks counts
// as one, and a quote does not begin or end inside a word.
function holds(scope: InterviewAnalysisScope, quote: InterviewQuote): boolean {
  const spaced = (value: string) => value.replace(/\s+/g, ' ').trim()
  const needle = spaced(quote.text)
  const answer = scope.turns.find(turn => turn.number === quote.number)?.answer
  if (!needle || !answer) return false
  const haystack = spaced(answer)
  const wordy = /[\p{L}\p{N}_]/u
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
    const end = at + needle.length
    const insideStart = wordy.test(needle.charAt(0)) && wordy.test(haystack.charAt(at - 1))
    const insideEnd = wordy.test(needle.charAt(needle.length - 1)) && wordy.test(haystack.charAt(end))
    if (!insideStart && !insideEnd) return true
  }
  return false
}

// A score, level, pass or recommendation. Each pattern names the person or the grade, since
// "pass", "score" and "level" are ordinary words about code.
const person = '(?:the student|this student|they|he|she)'
const standing = '(?:beginner|novice|intermediate|advanced|expert|proficient|competent|excellent|average|poor)'
const gradePatterns = [
  /\b\d+(?:\.\d+)?\s*(?:\/\s*(?:5|10|20|100)\b|out of \d+\b)/i,
  /\d%|\bpercent\b/i,
  /\b(?:score|grade|mark|rating|level)\s*(?::|=)\s*\S/i,
  /\b(?:overall|final) (?:score|grade|mark|rating)\b/i,
  /\b(?:score|grade|mark|rating) of\s+\S/i,
  /\b(?:give|gives|award|awards|assign|assigns)\b[^.]*\b(?:score|grade|mark|rating)\b/i,
  /\bhigh distinction\b|\b(?:distinction|credit|merit)[- ](?:level|grade|standard|quality|work)\b/i,
  new RegExp(`\\b${person}\\s+(?:scores?|scored|rates?|rated|grades?|graded)\\b`, 'i'),
  new RegExp(`\\b${standing}[- ]level\\b|\\bat (?:a|an) ${standing}\\b`, 'i'),
  new RegExp(`\\b${standing} (?:student|learner|programmer|level)\\b`, 'i'),
  /\blevel of (?:understanding|proficiency|mastery|knowledge|competence)\b/i,
  // "passed the list to the function" is about code; "passed." and "passed the interview" are not.
  new RegExp(`\\b${person}\\s+(?:(?:has|have|should|would|will|clearly|did)\\s+)?(?:not\\s+)?(?:pass(?:es|ed)?|fail(?:s|ed)?)(?=\\s*(?:[.,;!]|$))`, 'i'),
  /\b(?:pass(?:es|ed)?|fail(?:s|ed)?) (?:the |this )?(?:interview|course|unit|module|assessment)\b/i,
  /\bpass\s*(?:\/|or)\s*fail\b|\b(?:a|clear) (?:pass|fail)\b/i,
  /\brecommend(?:s|ed|ing|ation|ations)?\b|\bI (?:would )?(?:suggest|advise)\b/i,
  /\b(?:should|must|needs? to|ought to)\s+(?:be\s+)?(?:pass|fail|retake|repeat|redo|revisit|study|review|revise|practi[cs]|move on|progress|advance|allowed|given)\w*/i,
  /\bready (?:to (?:move|progress|advance|continue)|for the next)\b/i,
]

function grades(statement: string): boolean {
  // Code and quoted words are the student's, not a grade.
  const words = statement.replace(/`[^`\n]*`|"[^"\n]*"/g, ' code ')
  return gradePatterns.some(pattern => pattern.test(words))
}
