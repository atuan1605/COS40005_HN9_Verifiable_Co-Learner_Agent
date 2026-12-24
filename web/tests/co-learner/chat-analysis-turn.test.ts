import { expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { createCoLearner, type AnalysisModel } from '../../server/co-learner'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import type { MistakeAnalysisRun, MistakeAnalysisStore } from '../../server/storage/mistake-analysis-store'
import { streamTurn } from '../support/memory-turn'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const moduleId = 'getting_started'
const code = 'Here is my code:\n```python\nprint(Hello)\n```'
const observation = 'The name is used where literal text is expected.'
const secondObservation = 'The expression also uses an undefined name.'

function setup() {
  const conversation = createMemoryConversationStore({ [studentId]: 'An' })
  const runs: MistakeAnalysisRun[] = []
  const afterReply: (() => Promise<void>)[] = []
  const take = vi.fn(async () => true)
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, observation, errorKind: 'concept', confidence: 'medium' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 20, output: 12 },
  }))
  const fake = createFakeAgents({ proposal: { type: 'answer_question', scope: moduleId }, text: 'Think about how Python reads the input.' })
  const analysisRuns: MistakeAnalysisStore = {
    async record(run) { runs.push(run) },
    async checkedChat(student, course) {
      return runs.flatMap((run, index) => run.source === 'student_message' && run.analysis && student === run.studentId && course === run.courseId
        ? [{
            evidenceRef: run.evidenceRef, moduleId: run.moduleId, exerciseId: run.exerciseId,
            time: run.evidenceAt, checkedAt: new Date(1_800_000_000_000 + index).toISOString(), analysis: run.analysis,
          }]
        : [])
    },
  }
  const coLearner = createCoLearner({ analyse, analysisRuns })
  const activity = createMemoryActivityLog()
  const send = (text: string, clientMessageId = crypto.randomUUID(), fields?: Record<string, unknown>) => Array.fromAsync(streamTurn({
    sessionStudentId: studentId, body: { event: 'message', text, clientMessageId, ...fields },
  }, conversation, fake, { activity, analysisRuns, coLearner, deferAfterReply: work => { afterReply.push(work) }, dailyTurns: { take } }))
  const lastProposal = () => fake.exchanges.findLast(exchange => exchange.phase === 'propose')?.context
  return { conversation, afterReply, analyse, runs, take, send, lastProposal, activity }
}

it('finishes the reply before analysis and exposes the completed observation on a later turn', async () => {
  const turn = setup()
  let complete!: () => void
  const waiting = new Promise<void>(resolve => { complete = resolve })
  const original = turn.analyse.getMockImplementation()!
  turn.analyse.mockImplementationOnce(async (...input) => {
    await waiting
    return original(...input)
  })

  const events = await turn.send(code)
  const message = (await turn.conversation.messages(studentId, moduleId)).find(row => row.author === 'student')
  expect(events.at(-1)?.type).toBe('state')
  expect(events.some(event => event.type === 'text' && event.author === 'teacher')).toBe(true)
  expect(turn.analyse).not.toHaveBeenCalled()
  expect(turn.afterReply).toHaveLength(1)

  const background = turn.afterReply[0]!()
  await turn.send('Could you say that again?')
  expect(turn.lastProposal()?.learning.earlierMessageAnalyses).toEqual([])

  complete()
  await background
  expect(turn.runs).toMatchObject([{ source: 'student_message', evidenceRef: message?.id, outcome: 'ok' }])
  await turn.send('What should I try next?')
  expect(turn.lastProposal()).toMatchObject({ learning: { earlierMessageAnalyses: [{ mistakes: [{ evidenceRef: message?.id, observation }] }] } })
  expect(turn.afterReply).toHaveLength(1)
  expect(turn.take).toHaveBeenCalledTimes(3)
})

it('replays a chat request without a second message, analysis or daily charge', async () => {
  const turn = setup()
  const id = crypto.randomUUID()
  await Promise.all([turn.send(code, id), turn.send(code, id)])
  expect(turn.afterReply).toHaveLength(1)
  await turn.afterReply[0]!()
  await turn.send(code, id)
  const messages = await turn.conversation.messages(studentId, moduleId)
  expect(messages.map(message => message.author)).toEqual(['student', 'teacher'])
  expect(turn.afterReply).toHaveLength(1)
  expect(turn.runs).toHaveLength(1)
  expect(turn.take).toHaveBeenCalledTimes(1)
})

it('counts each original message once even when its diagnosis contains multiple observations', async () => {
  const turn = setup()
  turn.analyse.mockImplementationOnce(async ({ evidenceRef }) => ({
    output: {
      mistakes: [observation, secondObservation].map(text => ({ evidenceRef, observation: text, errorKind: 'concept', confidence: 'medium' })),
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 22, output: 15 },
  }))
  await turn.send(code)
  await turn.afterReply[0]!()
  await turn.send('My answer is that Python treats the name as plain text.')
  expect(turn.lastProposal()?.learning.learningPattern.weakSpots).toEqual([])
  await turn.afterReply[1]!()
  await turn.send('Could you explain the difference?')
  expect(turn.lastProposal()?.learning.learningPattern.weakSpots).toMatchObject([{ moduleId, count: 2 }])
  expect(turn.runs).toHaveLength(2)
  expect(turn.runs[0]?.evidenceRef).not.toBe(turn.runs[1]?.evidenceRef)
})

it('skips ordinary chat with editor code and prevents blocked output from reaching a later Teacher', async () => {
  const turn = setup()
  await turn.send('What does `print()` do?', undefined, {
    draft: code,
    quote: { source: 'agent', moduleId, text: code },
  })
  expect(turn.afterReply).toHaveLength(0)
  const rejected = 'A different message referred to this expression.'
  turn.analyse.mockResolvedValueOnce({
    output: {
      mistakes: [{ evidenceRef: crypto.randomUUID(), observation: rejected, errorKind: 'concept', confidence: 'medium' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 20, output: 12 },
  })
  await turn.send(code)
  await turn.afterReply[0]!()
  expect(turn.runs).toMatchObject([{ outcome: 'blocked', verdict: 'block', analysis: null }])
  // Only the raw output, kept for staff, holds what the VerifyShield blocked.
  const checked = turn.runs.map(({ rawOutput: _raw, ...run }) => run)
  expect(JSON.stringify(checked)).not.toContain(rejected)
  expect(JSON.stringify(turn.runs)).not.toContain('print(Hello)')
  expect(turn.runs[0]?.rawOutput).toContain(rejected)
  await turn.send('Thanks for the help.')
  expect(turn.lastProposal()?.learning.earlierMessageAnalyses).toEqual([])
  expect(turn.lastProposal()?.learning.learningPattern.weakSpots).toEqual([])
  expect(turn.afterReply).toHaveLength(1)
})

it('offers both results when two messages finish analysis out of order', async () => {
  const turn = setup()
  await turn.send('return total + n')
  await turn.send('I think it prints 3.')
  const messages = (await turn.conversation.messages(studentId, moduleId)).filter(message => message.author === 'student')
  await turn.afterReply[1]!()
  await turn.afterReply[0]!()
  await turn.send('What should I try next?')
  expect(turn.lastProposal()?.learning.earlierMessageAnalyses.map(analysis => analysis.mistakes[0]?.evidenceRef))
    .toEqual(messages.map(message => message.id))
})

it('replies and schedules once even if recording the message activity temporarily fails', async () => {
  const turn = setup()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    vi.spyOn(turn.activity, 'record').mockRejectedValueOnce(new Error('Activity unavailable'))
    const id = crypto.randomUUID()
    const response = await turn.send(code, id)
    expect(response.some(event => event.type === 'text' && event.author === 'teacher')).toBe(true)
    await turn.send(code, id)
    expect(turn.take).toHaveBeenCalledTimes(1)
    expect(turn.afterReply).toHaveLength(1)
  }
  finally {
    error.mockRestore()
  }
})
