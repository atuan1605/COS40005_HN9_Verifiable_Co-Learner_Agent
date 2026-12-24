import { expect, it } from 'vitest'
import { splitPassages } from '../../server/passage-search'

const section = (text: string) => ({ text, section: 'Loops', page: 4 })
const words = Array.from({ length: 600 }, (_, index) => 'word' + index).join(' ')

it('leaves a short section whole, keeping its indentation', () => {
  const short = section('for x in range(3):\n    print(x)\n')
  expect(splitPassages(short)).toEqual([{ ...short, text: 'for x in range(3):\n    print(x)' }])
  expect(splitPassages(section('  \n '))).toEqual([])
})

it('cuts a long section into overlapping passages of at most 1200 characters, between words', () => {
  const passages = splitPassages(section(words))
  expect(passages.length).toBeGreaterThan(3)
  const whole = new Set(words.split(' '))
  for (const passage of passages) {
    expect(passage).toMatchObject({ section: 'Loops', page: 4 })
    expect(passage.text.length).toBeLessThanOrEqual(1200)
    expect(passage.text.split(' ').every(word => whole.has(word))).toBe(true)
  }
  expect(new Set(passages.flatMap(passage => passage.text.split(' ')))).toEqual(whole)
  for (const [index, next] of passages.slice(1).entries()) {
    const overlap = passages[index]!.text.length - passages[index]!.text.lastIndexOf(next.text.split(' ')[0]! + ' ')
    expect(overlap).toBeGreaterThan(100)
    expect(overlap).toBeLessThanOrEqual(150)
  }
})

it('cuts text with no spaces, without splitting a character', () => {
  const passages = splitPassages(section('😀'.repeat(3000)))
  expect(passages.every(passage => [...passage.text].every(character => character === '😀'))).toBe(true)
  expect(passages.every(passage => Array.from(passage.text).length <= 1200)).toBe(true)
  expect(passages.length).toBeGreaterThanOrEqual(3)
})
