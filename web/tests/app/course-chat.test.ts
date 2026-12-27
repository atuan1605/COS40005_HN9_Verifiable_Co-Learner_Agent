import { describe, expect, it } from 'vitest'
import { effectScope, reactive, ref } from 'vue'
import { useCourseChat, type ChatCard } from '../../app/lecturer/course-chat'
import { assistantMessageLimit, assistantMessagesSent, type AssistantModule, type AssistantReply, type AssistantRequest, type SuggestedEdit } from '../../shared/assistant'

const module = (id: string): AssistantModule => ({ id, part: 'P', name: id, summary: 'Old', keywords: [] })
const summary = (before: string, after: string, name = 'one'): SuggestedEdit =>
  ({ action: 'replace', kind: 'details', before: { name, summary: before, keywords: [] }, after: { name, summary: after, keywords: [] } })

function editor() {
  const course = reactive({ modules: [module('one'), module('two')] })
  const open = ref('one')
  const sent: Extract<AssistantRequest, { action: 'chat' }>[] = []
  let answer: (reply: AssistantReply) => void = () => {}
  let refuse: (error: unknown) => void = () => {}
  const chat = effectScope().run(() => useCourseChat({
    courseId: 'course',
    modules: () => course.modules,
    openId: () => open.value,
    send: (request) => {
      sent.push(request as any)
      return new Promise((resolve, reject) => { answer = resolve; refuse = reject })
    },
    checkSolution: async () => 'passed',
  }))!
  const ask = async (text: string, edits: SuggestedEdit[] = []) => {
    chat.input.value = text
    const done = chat.send()
    answer({ answer: 'Sure.', edits, leftOut: 0 })
    await done
  }
  const cards = () => chat.entries.value.flatMap((entry): ChatCard[] => entry.role === 'assistant' ? entry.cards : [])
  return { course, open, sent, chat, ask, cards, answer: (reply: AssistantReply) => answer(reply), refuse: (error: unknown) => refuse(error) }
}

describe('course chat', () => {
  it('sends the open module as it is on screen, and clears the box once answered', async () => {
    const { course, sent, ask, chat } = editor()
    course.modules[0]!.summary = 'Typed, not saved'
    await ask(' Improve it ')
    expect(sent[0]!.module).toMatchObject({ id: 'one', summary: 'Typed, not saved' })
    expect(sent[0]!.outline.map(entry => entry.id)).toEqual(['one', 'two'])
    expect(sent[0]!.messages).toEqual([{ role: 'lecturer', text: 'Improve it' }])
    expect(chat.input.value).toBe('')
  })

  it('applies an edit to the module it was made for, with another one open', async () => {
    const { course, open, ask, cards, chat } = editor()
    await ask('Improve it', [summary('Old', 'New')])
    open.value = 'two'
    chat.apply(cards()[0]!)
    expect(course.modules.map(item => item.summary)).toEqual(['New', 'Old'])
    expect(chat.state(cards()[0]!)).toBe('applied')
    chat.undo(cards()[0]!)
    expect(course.modules[0]!.summary).toBe('Old')
    chat.dismiss(cards()[0]!)
    expect(chat.state(cards()[0]!)).toBe('dismissed')
  })

  it('does not apply an answer to a draft that replaced the one it read, or to a removed module', async () => {
    const { course, chat, cards, answer } = editor()
    chat.input.value = 'Improve it'
    let done = chat.send()
    chat.newDraft()
    answer({ answer: 'Sure.', edits: [summary('Old', 'New')], leftOut: 0 })
    await done
    expect(chat.state(cards()[0]!)).toBe('stale')
    chat.apply(cards()[0]!)
    expect(course.modules[0]!.summary).toBe('Old')

    chat.input.value = 'Again'
    done = chat.send()
    course.modules.splice(0, 1)
    answer({ answer: 'Sure.', edits: [summary('Old', 'New')], leftOut: 0 })
    await done
    expect(chat.state(cards()[1]!)).toBe('gone')
  })

  it('shows the server message on a failure, keeps the text and lets it be sent again', async () => {
    const { chat, refuse, answer, sent } = editor()
    chat.input.value = 'Improve it'
    let done = chat.send()
    refuse({ data: { statusMessage: 'The draft may be too large.' } })
    await done
    expect(chat.failure.value?.message).toBe('The draft may be too large.')
    expect(chat.input.value).toBe('Improve it')
    expect(chat.entries.value).toEqual([])
    done = chat.retry()
    answer({ answer: 'Sure.', edits: [], leftOut: 0 })
    await done
    expect(sent).toHaveLength(2)
    expect(chat.failure.value).toBeNull()
  })

  it('reminds the Assistant of the edits it proposed, and whether they were applied', async () => {
    const { ask, sent, chat, cards } = editor()
    await ask('Improve it', [summary('Old', 'New')])
    await ask('Shorter')
    expect(sent.at(-1)!.messages[1]!.text).toContain('not applied: {"action":"replace","kind":"details","after":{"name":"one","summary":"New"')
    chat.apply(cards()[0]!)
    await ask('Thanks')
    expect(sent.at(-1)!.messages[1]!.text).toContain('\napplied: ')
  })

  it('sends only the newest messages, none over the limit, ending with the lecturer\'s', async () => {
    const { ask, sent } = editor()
    for (let turn = 0; turn < 8; turn++) await ask(`Question ${turn} ${'x'.repeat(assistantMessageLimit)}`)
    const { messages } = sent.at(-1)!
    expect(messages).toHaveLength(assistantMessagesSent)
    expect(messages.at(-1)!.role).toBe('lecturer')
    expect(Math.max(...messages.map(message => message.text.length))).toBe(assistantMessageLimit)
  })
})
