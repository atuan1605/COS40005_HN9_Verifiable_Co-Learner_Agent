// The Conversation's message box: a text area that grows to five lines.
// A fine pointer (a computer) sends on Enter; a coarse pointer (a phone)
// keeps return for new lines and sends only with the Send button.

export type Pointer = 'fine' | 'coarse'

export interface MessageBoxKey {
  key: string
  shiftKey: boolean
  isComposing: boolean
}

export const messageBoxMaxLines = 5

export function messageBoxKeyAction(event: MessageBoxKey, pointer: Pointer): 'send' | 'newline' | 'none' {
  if (event.key !== 'Enter') return 'none'
  if (event.isComposing || event.shiftKey || pointer === 'coarse') return 'newline'
  return 'send'
}

export function messageBoxEnterKeyHint(pointer: Pointer): 'send' | 'enter' {
  return pointer === 'coarse' ? 'enter' : 'send'
}

export function messageBoxHeight(box: { scrollHeight: number, lineHeight: number, paddingY: number }): { height: number, scrolls: boolean } {
  const max = box.lineHeight * messageBoxMaxLines + box.paddingY
  return box.scrollHeight > max
    ? { height: max, scrolls: true }
    : { height: box.scrollHeight, scrolls: false }
}
