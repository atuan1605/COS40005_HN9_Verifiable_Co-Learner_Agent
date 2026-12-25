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
//
// `shown` is text the student already has, such as the exercise's own statement and starter code:
// repeating it is no disclosure. `allowSimpleCalls` is for an Interview question (ADR 0027): there,
// naming a call with at most one simple argument, such as `range(5)`, is none either. The Teacher
// does not get it, since `int(text)` can be a whole solution.
export function solutionScreen(
  referenceSolution: string,
  { shown = [], allowSimpleCalls = false }: { shown?: readonly string[], allowSimpleCalls?: boolean } = {},
): (text: string) => boolean {
  const solutionLines = referenceSolution.split(/\r?\n/)
    .filter(line => !line.trim().startsWith('#'))
  const shownLines = shown.flatMap(item => item.split(/\r?\n/))
  const shownStatements = shownLines.map(compactCode)
  const shownFragments = new Set(shownLines.flatMap(windows))
  const statements = solutionLines.map(compactCode).filter(line => line.length >= 6
    && !(allowSimpleCalls && simpleCallLine.test(line))
    && !shownStatements.some(item => item.includes(line)))
  // Ignore windows of ordinary words. Operators, literals and Python
  // brackets make a three-token sequence specific enough to check.
  const fragments = new Set(solutionLines.flatMap(windows)
    .filter(fragment => !shownFragments.has(fragment) && fragment.split('\0').some(token => /^["()[\]+*/%=<>-]/.test(token))))
  return (text) => {
    const compact = compactCode(text)
    return statements.some(line => compact.includes(line))
      || windows(allowSimpleCalls ? text.replace(simpleCall, ' _ ') : text).some(fragment => fragments.has(fragment))
  }
}

const simpleCall = /(?<!\w)[A-Za-z_]\w*\(\s*(?:"[^"\n]*"|'[^'\n]*'|\w+)?\s*\)/g
// The same call as a whole line, compacted.
const simpleCallLine = /^[a-z_]\w*\((?:"[^"]*"|\w*)\)$/

// Every three tokens in a row.
function windows(line: string): string[] {
  const tokens = codeTokens(line)
  return tokens.slice(0, -2).map((_, index) => tokens.slice(index, index + 3).join('\0'))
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
// switched on. `shownText` is what the exercise itself shows the student.
export function checkSolutionDisclosure(
  reply: string,
  referenceSolution: string,
  quizOption: QuizOption | null,
  shownText: readonly string[],
): RuleCheck {
  const text = reply.normalize('NFKC').replace(/\p{Cf}/gu, '')
  const disclosed = solutionScreen(referenceSolution, { shown: shownText })(text) || (quizOption !== null && namesQuizOption(text, quizOption))
  return { ruleId: solutionDisclosureRuleId, passed: !disclosed, reasonCode: disclosed ? 'SOLUTION_DISCLOSED' : 'NO_DISCLOSURE' }
}

function compactCode(text: string): string {
  return text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '').replaceAll("'", '"').toLowerCase()
}

function codeTokens(text: string): string[] {
  return text.match(/"[^"\r\n]*"|'[^'\r\n]*'|\w+|\S/g)?.map(compactCode) ?? []
}
