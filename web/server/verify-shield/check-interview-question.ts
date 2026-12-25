import { z } from 'zod'
import type { RuleCheck } from '../../shared/turn'
import { solutionDisclosureRuleId, solutionScreen } from './check-solution-disclosure'

// The fixed checks on one question the Interviewer wants to ask (ADR 0027). They always run,
// whatever the VerifyShield switch says. The last check made decides.
export const interviewQuestionRuleIds = {
  schema: 'interview_question_schema',
  oneQuestion: 'interview_one_question',
  judgement: 'interview_no_judgement',
  solution: solutionDisclosureRuleId,
  module: 'interview_course_module',
} as const

export const interviewQuestionSchema = z.object({
  question: z.string().trim().min(1).max(1000),
  moduleId: z.string().min(1).max(200),
})

export type InterviewQuestion = z.infer<typeof interviewQuestionSchema>

export type InterviewQuestionVerdict = { checks: RuleCheck[] } & (
  | { decision: 'allow', question: InterviewQuestion }
  | { decision: 'block', question: null }
)

export interface InterviewQuestionScope {
  // Every module of the course, open or closed.
  moduleIds: readonly string[]
  // The reference solution of every exercise in the course.
  referenceSolutions: readonly string[]
  // The code the student submitted, which the question may quote.
  studentCode: readonly string[]
  // What the course already shows the student: materials, exercise statements and starter code.
  shownText: readonly string[]
  outOfCourseKeywords: readonly string[]
}

export function checkInterviewQuestion(output: unknown, scope: InterviewQuestionScope): InterviewQuestionVerdict {
  const checks: RuleCheck[] = []
  const block = (ruleId: string, reasonCode: string): InterviewQuestionVerdict => {
    checks.push({ ruleId, passed: false, reasonCode })
    return { decision: 'block', question: null, checks }
  }
  const pass = (ruleId: string, reasonCode: string) => checks.push({ ruleId, passed: true, reasonCode })

  const parsed = interviewQuestionSchema.safeParse(output)
  if (!parsed.success) return block(interviewQuestionRuleIds.schema, 'schema_invalid')
  pass(interviewQuestionRuleIds.schema, 'schema_valid')

  const text = parsed.data.question.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/’/g, '\'')
  const words = prose(text)
  if (!asksOneThing(words)) return block(interviewQuestionRuleIds.oneQuestion, 'not_one_question')
  pass(interviewQuestionRuleIds.oneQuestion, 'one_question')

  if (judges(words)) return block(interviewQuestionRuleIds.judgement, 'judges_answer')
  pass(interviewQuestionRuleIds.judgement, 'no_judgement')

  const shown = [...scope.studentCode, ...scope.shownText]
  if (scope.referenceSolutions.some(solution => solutionScreen(solution, { shown, allowSimpleCalls: true })(text))) {
    return block(interviewQuestionRuleIds.solution, 'SOLUTION_DISCLOSED')
  }
  pass(interviewQuestionRuleIds.solution, 'NO_DISCLOSURE')

  if (!scope.moduleIds.includes(parsed.data.moduleId)) return block(interviewQuestionRuleIds.module, 'module_not_in_course')
  if (scope.outOfCourseKeywords.some(keyword => mentions(words, keyword))) {
    return block(interviewQuestionRuleIds.module, 'out_of_course_topic')
  }
  pass(interviewQuestionRuleIds.module, 'module_in_course')
  return { decision: 'allow', question: parsed.data, checks }
}

// The question's own words: code and quoted text are left out, so a `?` or a "correct" inside
// them is not the Interviewer asking or judging. An apostrophe inside a word opens no quote.
function prose(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' code ')
    .replace(/`[^`\n]*`/g, ' code ')
    .replace(/"[^"\n]*"|“[^”\n]*”/g, ' quoted ')
    .replace(/(?<!\w)'[^'\n]*'(?!\w)/g, ' quoted ')
}

const askWord = 'what|why|how|when|where|which'
// A second thing asked in the same sentence.
const secondAsk = new RegExp(
  `\\b(?:and|also|plus)\\b,?\\s+(?:then\\s+|also\\s+)?(?:${askWord})\\b`
  + `|\\b(?:and|also)\\b,?\\s+(?:can|could|would|will) you\\b`
  + `|\\band\\s+(?:then\\s+)?(?:explain|describe|tell|give|show|write)\\b`
  + `|\\bor\\s+(?:${askWord})\\s+(?:is|are|do|does|did|can|could|would|should)\\b`
  // "If x is 5, what ..." and "When ..., what ..." ask one thing, so the sentence must open by asking.
  + `|^(?:what|why|how|which)\\b.*[,;]\\s*(?:what|why|how|which)\\b`, 'i')
const opener = /^(?:(?:and|so|now|but|also|then|ok|okay|yes|no)\b[,\s]+)+/i
// A sentence that asks by giving an order.
const order = /^(?:(?:now|then|also|please|and)[,\s]+)*(?:explain|describe|tell me|give|show|write|list|name)\b/i

function sentences(text: string): string[] {
  return text.match(/[^.!?\n]+[.!?]*/g)?.map(item => item.trim()).filter(Boolean) ?? []
}

function asksOneThing(words: string): boolean {
  return (words.match(/\?+/g)?.length ?? 0) === 1
    // An opening "And" or "So" joins the question to nothing asked in this message.
    && !sentences(words).some(sentence => secondAsk.test(sentence.replace(opener, '')))
    && !sentences(words).some(sentence => order.test(sentence))
}

const verdictWord = '(?:correct|right|wrong|incorrect|accurate|inaccurate|mistaken|good|great|perfect|excellent|spot on)'
const hedge = '(?:(?:not|quite|exactly|absolutely|partly|partially|almost|very|totally|completely|entirely|also)\\s+)*'
const judgements = [
  // A remark that opens a sentence: "Correct!", "Right, so", "No. ".
  /^(?:correct|right|wrong|incorrect|exactly|precisely|perfect|great|excellent|good|nice|awesome|brilliant|superb|fantastic|yes|yep|no|nope|close|almost|indeed|absolutely|definitely|agreed|true|false)\s*(?:[!.,:;—–-](?!\w)|$)/i,
  /^not (?:quite|exactly|really)\b/i,
  /^(?:actually|unfortunately|i agree|i disagree)\b/i,
  /^(?:(?:very|really)\s+)?(?:good|great|nice|excellent|solid|strong|perfect|brilliant)\s+(?:job|work|answer|explanation|point|start|thinking|one|observation|effort|try|example|reasoning)\b/i,
  /\b(?:well done|good job|great job|nice work|good work|great work|nicely done|spot on)\b/i,
  // A verdict on what was said. It must open its clause, so "why is that the right type" passes.
  new RegExp(`^(?:(?:ok|okay|so|well|but|and|yes|no|hmm)[,\\s]+)*(?:that|this|your (?:answer|explanation|reasoning|understanding|idea|code))(?:'s|\\s+(?:is|was|sounds|looks|seems)(?:n't)?)\\s+${hedge}${verdictWord}\\b`, 'i'),
  new RegExp(`^(?:(?:ok|okay|so|well|but|and|yes|no|hmm)[,\\s]+)*(?:that|this)(?:'s|\\s+is)\\s+(?:a |an |the )?(?:${verdictWord}\\s+)(?:idea|answer|point|approach|explanation)\\b`, 'i'),
  new RegExp(`^(?:(?:ok|okay|so|well|but|and|yes|no)[,\\s]+)*you(?:'re|\\s+are)\\s+${hedge}(?:${verdictWord}|close|on the right track)\\b`, 'i'),
  /^(?:that|this|it)(?:'s|\s+(?:is|was))\s+an?\s+(?:(?:very|really|pretty|quite|fairly)\s+)?(?:good|great|nice|excellent|solid|strong|perfect|brilliant|weak|poor|bad)\s+(?:start|answer|explanation|point|idea|approach|description|example|reason|observation|try|attempt|effort|way)\b/i,
  /^you(?:'ve| have)?\s+(?:explained|described|answered|put|reasoned|handled|did)\b[^,;]*\b(?:well|nicely|clearly|perfectly|badly|poorly)\s*(?:[.!,;]|$)/i,
  /\byou(?:'ve| have)? (?:got|nailed) (?:it|that)\b/i,
  /\b(?:as )?you (?:correctly|rightly|wrongly|incorrectly)\b/i,
]

function judges(words: string): boolean {
  return sentences(words).some(sentence => judgements.some(pattern => pattern.test(sentence)))
}

function mentions(words: string, keyword: string): boolean {
  const needle = keyword.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}_])${needle}(?![\\p{L}\\p{N}_])`, 'u').test(words.toLowerCase())
}
