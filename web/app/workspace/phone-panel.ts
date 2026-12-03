// Phone panel rules: on a phone (below 48rem) Study shows one panel at a time,
// the Working area or the Conversation. These rules decide what the phone shows
// after a workspace event, so the workspace page only applies the result.

/** The media query for a phone screen; the CSS uses the same 48rem breakpoint (Tailwind's md). */
export const phoneMediaQuery = '(width < 48rem)'

export type PhoneStudyPanel = 'working' | 'conversation'

export type PhonePanelEvent =
  | 'quote-asked'
  | 'teacher-replied'
  | 'submission-sent'
  | 'quiz-answered'
  | 'conversation-opened'

export interface PhonePanelState {
  isPhone: boolean
  panel: PhoneStudyPanel
  /** Whether the "Teacher replied" notice is raised. */
  noticeRaised: boolean
}

export interface PhonePanelOutcome {
  panel: PhoneStudyPanel
  noticeRaised: boolean
}

export function phonePanelAfter(state: PhonePanelState, event: PhonePanelEvent): PhonePanelOutcome {
  const { panel, noticeRaised } = state
  // Both panels are visible on a wider screen, so nothing switches or is raised.
  if (!state.isPhone) return { panel, noticeRaised: false }
  switch (event) {
    case 'quote-asked':
    case 'conversation-opened':
      return { panel: 'conversation', noticeRaised: false }
    case 'teacher-replied':
      return { panel, noticeRaised: panel !== 'conversation' }
    case 'submission-sent':
    case 'quiz-answered':
      return { panel, noticeRaised }
  }
}
