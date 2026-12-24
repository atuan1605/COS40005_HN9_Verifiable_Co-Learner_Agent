// Find: the student types `/find` and a question to search the Extra Materials.
// These rules decide what the message box and the reading suggestion card do with it.

import type { ExtraMaterial, ReadingSuggestion } from '#shared/turn'
import { type MessageBoxKey, messageBoxKeyAction, type Pointer } from './message-box'

export const findCommand = '/find'

/** Whether to show the `/find` hint: the message so far is only the start of the command. */
export function offersFindHint(text: string): boolean {
  return text.startsWith('/') && findCommand.startsWith(text)
}

/** Whether a key press in the message box chooses the hint: Tab, or Enter where Enter sends. */
export function findHintChosenBy(event: MessageBoxKey, pointer: Pointer): boolean {
  if (event.key === 'Tab') return !event.shiftKey && !event.isComposing
  return messageBoxKeyAction(event, pointer) === 'send'
}

/** A `/find` with no question, which is not sent: it would use up a daily turn. */
export function isEmptyFind(text: string): boolean {
  return text.trim() === findCommand
}

/**
 * The listed file a reading suggestion's card can open, or null: an older suggestion
 * names no file, and a file may have been removed since.
 */
export function suggestedFile(suggestion: ReadingSuggestion, files: readonly ExtraMaterial[]): ExtraMaterial | null {
  return files.find(file => file.url === suggestion.url) ?? null
}
