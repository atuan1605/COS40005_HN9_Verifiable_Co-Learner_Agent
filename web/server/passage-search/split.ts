import type { PassageContent } from './types'

// gte-small reads at most 512 tokens and no tokenizer runs here, so passages are cut by
// characters: small enough that code-heavy text stays under the limit.
const maximum = 1200
const overlap = 150

export function splitPassages(section: PassageContent): PassageContent[] {
  // By code point, so a character is never cut in half.
  const text = Array.from(section.text.trimEnd())
  const space = (at: number) => /\s/.test(text[at] ?? '')
  const passages: PassageContent[] = []
  let start = 0
  while (start < text.length) {
    let end = Math.min(text.length, start + maximum)
    if (end < text.length) {
      let boundary = end
      while (boundary > start && !space(boundary)) boundary--
      if (boundary > start) end = boundary
    }
    const passage = text.slice(start, end).join('').trimEnd()
    if (passage.trim()) passages.push({ ...section, text: passage })
    if (end === text.length) break
    // The next passage repeats the end of this one, starting at a word or at a line, whose
    // indentation it then keeps.
    let next = Math.max(start + 1, end - overlap)
    while (next < end && !(space(next - 1) && (text[next - 1] === '\n' || !space(next)))) next++
    start = next
  }
  return passages
}
