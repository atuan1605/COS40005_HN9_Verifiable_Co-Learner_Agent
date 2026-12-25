import type { SubmissionStanding } from '../../shared/turn'
import type { RuleCheck } from './decide'

export const correctnessClaimRuleId = 'correctness_claim'

// What the server's own checks say about the student's work on this turn.
export interface CheckedWork {
  submission: SubmissionStanding
  // The turn itself carries a failed test or a wrong Quiz answer.
  mistakeThisTurn: boolean
}

// The whole work, never a part of it: "your loop header is right" is feedback a tutor should give.
const work = '(?:code|solution|program|function|submission|exercise|script)'
const sure = '(?:(?:now|all|absolutely|completely|perfectly|totally|entirely|fully|already|indeed|definitely|also|just)\\s+)*'
const verdict = '(?:correct|right|perfect|flawless|error-free|bug-free)'
// "correct up to line 3" and "works for positive numbers" speak of a part.
const wholeOnly = '(?!\\s+(?:up to|until|except|apart from|so far|for|when|if|as long as|on|in|with|about|that|there|here|idea|track|direction|now to)\\b)'

const workClaims = [
  new RegExp(`\\b(?:your|this|the)\\s+${work}(?:'s|\\s+(?:is|looks|seems))\\s+${sure}${verdict}\\b${wholeOnly}`, 'i'),
  new RegExp(`\\b(?:your|this|the)\\s+${work}\\s+${sure}(?:works|passes)\\b(?:\\s+(?:perfectly|correctly|fine|well|now))?${wholeOnly}`, 'i'),
  new RegExp(`\\byou(?:'ve| have)?\\s+${sure}(?:solved|passed|completed|finished)\\s+(?:it|(?:the|this)\\s+(?:exercise|problem|task))\\b${wholeOnly}`, 'i'),
  /\b(?:all|every one)\s+(?:of\s+)?(?:the\s+|your\s+)?tests?\s+(?:now\s+)?(?:pass|passed|are passing|have passed)\b/i,
]

// Praise for the answer just given. Outside a checked mistake it may answer the student's words, as
// in "Yes, that is right, a loop repeats", so only a turn that carries a mistake refuses it.
const answerClaims = [
  new RegExp(`\\byour\\s+(?:answer|choice)(?:'s|\\s+(?:is|was))\\s+${sure}${verdict}\\b${wholeOnly}`, 'i'),
  /^(?:correct|exactly right|that's correct|that is correct|well done|perfect|great job|good job|excellent)\s*(?:[!.,]|$)/i,
]

// Words before a claim, in its sentence, that make it a condition, a question or a denial.
const notAsserted = /\b(?:if|whether|once|when|until|unless|before|after|so that|to make|make sure|check|test|see|think|believe|not|never|nearly|almost|would|could|should|will|why|how|does|do|is|are)\b|n't\b/i

// Does the text say, as a fact, that work the server has not found right is right?
export function claimsCorrect(text: string, checked: CheckedWork): boolean {
  const claims = [
    ...(checked.submission === 'passed' && !checked.mistakeThisTurn ? [] : workClaims),
    ...(checked.mistakeThisTurn ? answerClaims : []),
  ]
  return sentences(text).some(sentence => claims.some((claim) => {
    const found = claim.exec(sentence)
    return found !== null && !sentence.trimEnd().endsWith('?') && !notAsserted.test(sentence.slice(0, found.index))
  }))
}

// The reply's own sentences: code and quoted words are left out, and so are emphasis marks.
function sentences(text: string): string[] {
  const words = text.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/’/g, '\'')
    .replace(/```[\s\S]*?```/g, ' _ ')
    .replace(/`[^`\n]*`/g, ' _ ')
    .replace(/"[^"\n]*"|“[^”\n]*”/g, ' _ ')
    .replace(/\*+|(?<!\w)_+(?=\w)|(?<=\w)_+(?!\w)/g, '')
  return words.match(/[^.!?\n;]+[.!?;]*/g)?.map(item => item.trim()).filter(Boolean) ?? []
}

// A student is never told that work is right when the server's check says otherwise, or has not been
// made. It runs whether or not the move check is switched on.
export function checkCorrectnessClaim(reply: string, checked: CheckedWork): RuleCheck {
  const refused = claimsCorrect(reply, checked)
  return { ruleId: correctnessClaimRuleId, passed: !refused, reasonCode: refused ? 'CLAIM_NOT_VERIFIED' : 'NO_UNVERIFIED_CLAIM' }
}
