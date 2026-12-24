import { describe, expect, it } from 'vitest'
import { messageBoxEnterKeyHint, messageBoxHeight, messageBoxKeyAction } from '../../app/workspace/message-box'

describe('messageBoxKeyAction', () => {
  const enter = { key: 'Enter', shiftKey: false, isComposing: false }

  it('sends on Enter with a fine pointer', () => {
    expect(messageBoxKeyAction(enter, 'fine')).toBe('send')
  })

  it('starts a new line on Shift+Enter with a fine pointer', () => {
    expect(messageBoxKeyAction({ ...enter, shiftKey: true }, 'fine')).toBe('newline')
  })

  it('starts a new line on return with a coarse pointer', () => {
    expect(messageBoxKeyAction(enter, 'coarse')).toBe('newline')
  })

  it('leaves Enter to the input method while composing', () => {
    expect(messageBoxKeyAction({ ...enter, isComposing: true }, 'fine')).toBe('newline')
  })

  it('ignores other keys', () => {
    expect(messageBoxKeyAction({ ...enter, key: 'a' }, 'fine')).toBe('none')
  })
})

describe('messageBoxEnterKeyHint', () => {
  it('shows send on a computer and enter on a phone', () => {
    expect(messageBoxEnterKeyHint('fine')).toBe('send')
    expect(messageBoxEnterKeyHint('coarse')).toBe('enter')
  })
})

describe('messageBoxHeight', () => {
  it('fits one line of text without scrolling', () => {
    expect(messageBoxHeight({ scrollHeight: 44, lineHeight: 24, paddingY: 20 })).toEqual({ height: 44, scrolls: false })
  })

  it('grows with the text up to five lines', () => {
    expect(messageBoxHeight({ scrollHeight: 92, lineHeight: 24, paddingY: 20 })).toEqual({ height: 92, scrolls: false })
  })

  it('stops at five lines and scrolls', () => {
    expect(messageBoxHeight({ scrollHeight: 300, lineHeight: 24, paddingY: 20 })).toEqual({ height: 140, scrolls: true })
  })
})
