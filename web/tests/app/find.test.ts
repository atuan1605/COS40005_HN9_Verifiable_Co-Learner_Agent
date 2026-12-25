import { describe, expect, it } from 'vitest'
import { findHintChosenBy, isEmptyFind, offersFindHint, splitFind, suggestedFile } from '../../app/workspace/find'
import { findQuestion } from '../../server/turn/turn-request'

describe('offersFindHint', () => {
  it('offers /find while the message is still the start of the command', () => {
    for (const text of ['/', '/f', '/fi', '/fin', '/find']) expect(offersFindHint(text)).toBe(true)
  })

  it('offers nothing for an empty or ordinary message', () => {
    for (const text of ['', 'what is a loop', ' /', 'a /', '1/2']) expect(offersFindHint(text)).toBe(false)
  })

  it('offers nothing once the command is chosen or another one is typed', () => {
    for (const text of ['/find ', '/find for loops', '/help', '/findx', '/\n']) expect(offersFindHint(text)).toBe(false)
  })
})

describe('findHintChosenBy', () => {
  const key = { key: 'Enter', shiftKey: false, isComposing: false }

  it('is chosen with Enter on a computer', () => {
    expect(findHintChosenBy(key, 'fine')).toBe(true)
  })

  it('is chosen with Tab', () => {
    expect(findHintChosenBy({ ...key, key: 'Tab' }, 'fine')).toBe(true)
    expect(findHintChosenBy({ ...key, key: 'Tab' }, 'coarse')).toBe(true)
  })

  it('leaves Shift+Tab, a new line, composing and other keys alone', () => {
    expect(findHintChosenBy({ ...key, key: 'Tab', shiftKey: true }, 'fine')).toBe(false)
    expect(findHintChosenBy({ ...key, shiftKey: true }, 'fine')).toBe(false)
    expect(findHintChosenBy(key, 'coarse')).toBe(false)
    expect(findHintChosenBy({ ...key, isComposing: true }, 'fine')).toBe(false)
    expect(findHintChosenBy({ ...key, key: 'a' }, 'fine')).toBe(false)
  })
})

describe('isEmptyFind', () => {
  it('is a /find with no question', () => {
    for (const text of ['/find', '/find ', '  /find \n ']) expect(isEmptyFind(text)).toBe(true)
  })

  it('is not a /find with a question, or any other message', () => {
    for (const text of ['/find loops', '/', '/fin', 'find', 'how do I /find', '']) expect(isEmptyFind(text)).toBe(false)
  })
})

describe('suggestedFile', () => {
  const files = [{ title: 'Python loops guide', url: '/extra-materials/python-loops-guide.pdf' }]
  const suggestion = { passageId: 'p1', documentTitle: 'Python loops guide', section: 'for', page: 2 }

  it('is the listed file the card names, so the card can open it', () => {
    expect(suggestedFile({ ...suggestion, url: files[0]!.url }, files)).toEqual(files[0])
  })

  it('is none for a suggestion stored before files were named', () => {
    expect(suggestedFile(suggestion, files)).toBeNull()
  })

  it('is none when the file is no longer listed', () => {
    expect(suggestedFile({ ...suggestion, url: '/extra-materials/removed.pdf' }, files)).toBeNull()
  })
})

describe('splitFind', () => {
  it('splits a Find into the command and the rest, losing nothing', () => {
    for (const text of ['/find loops', '/find  for loops', '/find\nwhile']) {
      const find = splitFind(text)!
      expect(find.command).toBe('/find')
      expect(find.command + find.rest).toBe(text)
    }
  })

  it('is a Find exactly when the server reads one', () => {
    for (const text of ['/find loops', '/find\nloops', '/find', '/find ', '/finder x', '/findx', ' /find x', 'a /find x', '/FIND x', '']) {
      expect(splitFind(text) !== null, JSON.stringify(text)).toBe(findQuestion(text) !== null)
    }
  })

  it('counts the command before its question while the student types', () => {
    for (const text of ['/find', '/find ', '/find\n', '/find loops']) expect(splitFind(text, { typing: true })?.command).toBe('/find')
    for (const text of ['/fin', '/finder', ' /find x', 'how do I /find']) expect(splitFind(text, { typing: true })).toBeNull()
  })
})
