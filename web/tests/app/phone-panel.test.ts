import { describe, expect, it } from 'vitest'
import { phonePanelAfter } from '../../app/workspace/phone-panel'

const onPhone = (panel: 'working' | 'conversation', noticeRaised = false) => ({ isPhone: true, panel, noticeRaised })

describe('phone panel rules', () => {
  it('asking about a Quote from Learn or Practice shows the Conversation', () => {
    expect(phonePanelAfter(onPhone('working'), 'quote-asked')).toEqual({ panel: 'conversation', noticeRaised: false })
  })

  it('asking about a Quote clears a raised notice, since the Conversation now shows', () => {
    expect(phonePanelAfter(onPhone('working', true), 'quote-asked')).toEqual({ panel: 'conversation', noticeRaised: false })
  })

  it('asking about a Quote from the Conversation stays there', () => {
    expect(phonePanelAfter(onPhone('conversation'), 'quote-asked')).toEqual({ panel: 'conversation', noticeRaised: false })
  })

  it('a Teacher reply on the Working area raises the notice without switching', () => {
    expect(phonePanelAfter(onPhone('working'), 'teacher-replied')).toEqual({ panel: 'working', noticeRaised: true })
  })

  it('a Teacher reply while the Conversation shows raises nothing', () => {
    expect(phonePanelAfter(onPhone('conversation'), 'teacher-replied')).toEqual({ panel: 'conversation', noticeRaised: false })
  })

  it('a Submission or a Quiz answer keeps the panel showing', () => {
    for (const event of ['submission-sent', 'quiz-answered'] as const) {
      expect(phonePanelAfter(onPhone('working'), event)).toEqual({ panel: 'working', noticeRaised: false })
      expect(phonePanelAfter(onPhone('conversation'), event)).toEqual({ panel: 'conversation', noticeRaised: false })
      expect(phonePanelAfter(onPhone('working', true), event)).toEqual({ panel: 'working', noticeRaised: true })
    }
  })

  it('opening the Conversation clears a raised notice', () => {
    expect(phonePanelAfter(onPhone('working', true), 'conversation-opened')).toEqual({ panel: 'conversation', noticeRaised: false })
    expect(phonePanelAfter(onPhone('conversation'), 'conversation-opened')).toEqual({ panel: 'conversation', noticeRaised: false })
  })

  it('on a wider screen nothing switches and nothing is raised', () => {
    for (const event of ['quote-asked', 'teacher-replied', 'submission-sent', 'quiz-answered', 'conversation-opened'] as const) {
      expect(phonePanelAfter({ isPhone: false, panel: 'working', noticeRaised: false }, event)).toEqual({ panel: 'working', noticeRaised: false })
    }
  })

  // Every event on each panel, with the notice down and raised.
  const expected = {
    'quote-asked': { working: ['conversation', false, 'conversation', false], conversation: ['conversation', false, 'conversation', false] },
    'teacher-replied': { working: ['working', true, 'working', true], conversation: ['conversation', false, 'conversation', false] },
    'submission-sent': { working: ['working', false, 'working', true], conversation: ['conversation', false, 'conversation', true] },
    'quiz-answered': { working: ['working', false, 'working', true], conversation: ['conversation', false, 'conversation', true] },
    'conversation-opened': { working: ['conversation', false, 'conversation', false], conversation: ['conversation', false, 'conversation', false] },
  } as const
  for (const [event, panels] of Object.entries(expected)) {
    for (const [panel, [quietPanel, quietNotice, raisedPanel, raisedNotice]] of Object.entries(panels)) {
      it(`${event} on the ${panel} panel`, () => {
        const from = panel as 'working' | 'conversation'
        const on = event as keyof typeof expected
        expect(phonePanelAfter(onPhone(from), on)).toEqual({ panel: quietPanel, noticeRaised: quietNotice })
        expect(phonePanelAfter(onPhone(from, true), on)).toEqual({ panel: raisedPanel, noticeRaised: raisedNotice })
      })
    }
  }
})
