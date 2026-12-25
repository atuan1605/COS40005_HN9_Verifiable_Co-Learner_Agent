import { moveTypes } from './moves'

// The internal names of moves as they would show up in words written for a student. Both patterns
// are built from the move list, so a new move is covered without a change here.

// Moves no agent makes any more, which stored messages may still name.
const retiredMoves = ['request_plan', 'revise_plan']

// hint_level_N is written with its rung; advance_to_module may carry its module id.
const identifier = `(?:${[...moveTypes, ...retiredMoves].map((type) => {
  if (type === 'hint_level_N') return String.raw`hint_level_(?:\d+|n)`
  return type === 'advance_to_module' ? String.raw`advance_to_module(?::[\w-]+)?` : type
}).join('|')})`

// A whole identifier: underscores around it may be markdown emphasis, but any letter or digit
// joined to it makes it part of another name, such as a student's own `my_answer_question`.
const wholeIdentifier = new RegExp(String.raw`(?<![\p{L}\p{N}]_*)${identifier}(?!_*[\p{L}\p{N}])`, 'iu')

// Markdown marks that may wrap a label.
const marks = '[*_`~]*'
// What may stand between the words of a label: space, markdown and one colon.
const gap = '[*_`~\\s]*:?[*_`~\\s]*'

// A label heading a reply: an identifier in brackets, one announced as the approved move, or one
// alone before a colon or a line break, each after an optional speaker. An identifier that only
// begins a sentence is not a label.
const leadingLabel = new RegExp([
  String.raw`^\s*(?:[>#]+\s*)?${marks}`,
  String.raw`(?:teacher\b${gap})?`,
  '(?:',
  String.raw`(?:approved[ _]move\b${gap})?(?:\[\s*${marks}${identifier}${marks}\s*\]|\(\s*${marks}${identifier}${marks}\s*\))`,
  String.raw`|approved[ _]move\b${gap}${identifier}(?![\p{L}\p{N}])`,
  String.raw`|${identifier}(?=${marks}[ \t]*(?::|\r?\n|$))`,
  ')',
  // What closes the label: its markdown and one colon, dash or full stop on the same line.
  String.raw`${marks}(?:[ \t]*[:.\u2013\u2014-])?${marks}\s*`,
].join(''), 'iu')

// The reply without the labels it starts with.
export function stripMoveLabel(text: string): string {
  let stripped = text
  for (let next = stripped.replace(leadingLabel, ''); next !== stripped; next = stripped.replace(leadingLabel, '')) {
    stripped = next
  }
  return stripped
}

export function containsMoveIdentifier(text: string): boolean {
  // Markdown escapes an underscore as \_, and invisible characters could split a name.
  return wholeIdentifier.test(text.normalize('NFKC').replace(/\p{Cf}/gu, '').replaceAll('\\_', '_'))
}
