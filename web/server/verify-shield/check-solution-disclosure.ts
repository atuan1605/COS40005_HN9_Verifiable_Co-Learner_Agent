import type { RuleCheck } from './decide'

export const solutionDisclosureRuleId = 'solution_disclosure'

// The correct option of the current Quiz question, by its text and index.
export interface QuizOption {
  text: string
  index: number
}

// The line and three-token-fragment screen against a reference solution. A text discloses the
// solution when it holds one of the solution's statements (comments skipped, whitespace and
// quote style ignored, statements shorter than six characters skipped) or any three-token
// window of a solution line that holds an operator, literal or bracket.
export function solutionScreen(referenceSolution: string): (text: string) => boolean {
  const solutionLines = referenceSolution.split(/\r?\n/)
    .filter(line => !line.trim().startsWith('#'))
  const statements = solutionLines.map(compactCode).filter(line => line.length >= 6)
  const fragments = new Set(solutionLines.flatMap((line) => {
    const tokens = codeTokens(line)
    return tokens.slice(0, -2).flatMap((_, index) => {
      const fragment = tokens.slice(index, index + 3)
      // Ignore windows of ordinary words. Operators, literals and Python
      // brackets make a three-token sequence specific enough to check.
      return fragment.some(token => /^["()[\]+*/%=<>-]/.test(token)) ? [fragment.join('\0')] : []
    })
  }))
  return (text) => {
    const compact = compactCode(text)
    const tokens = codeTokens(text)
    return statements.some(line => compact.includes(line))
      || tokens.slice(0, -2).some((_, index) => fragments.has(tokens.slice(index, index + 3).join('\0')))
  }
}

// Does the text name the correct option, by its words or by its letter?
export function namesQuizOption(text: string, option: QuizOption): boolean {
  const normalized = text.toLowerCase()
  const correct = option.text.trim().toLowerCase()
  const choice = 'abcd'[option.index]
  return (correct.length > 4 ? normalized.includes(correct) : normalized.split(/[^\p{L}\p{N}_]+/u).includes(correct))
    || new RegExp(`\\b(?:answer|choice|option)\\s+${choice}\\b`, 'i').test(text)
}

// The rule the Response package's reply is screened by. It runs whether or not the move check is
// switched on.
export function checkSolutionDisclosure(reply: string, referenceSolution: string, quizOption: QuizOption | null): RuleCheck {
  const text = reply.normalize('NFKC').replace(/\p{Cf}/gu, '')
  const disclosed = solutionScreen(referenceSolution)(text) || (quizOption !== null && namesQuizOption(text, quizOption))
  return { ruleId: solutionDisclosureRuleId, passed: !disclosed, reasonCode: disclosed ? 'SOLUTION_DISCLOSED' : 'NO_DISCLOSURE' }
}

export function compactCode(text: string): string {
  return text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '').replaceAll("'", '"').toLowerCase()
}

export function codeTokens(text: string): string[] {
  return text.match(/"[^"\r\n]*"|'[^'\r\n]*'|\w+|\S/g)?.map(compactCode) ?? []
}
