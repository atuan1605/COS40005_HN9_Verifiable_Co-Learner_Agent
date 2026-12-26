import { existsSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTurnClient, emptyTurnView, moduleChangeBlocked, turnUrl, type TurnHooks } from '../../app/turn/turn-client'
import type { RedrawState, TurnEvent, TurnRequestEvent } from '../../shared/turn'
import { teacherPausedReason } from '../../shared/interview'

const moduleIds = ['getting_started', 'variables', 'loops']

function state(moduleId: string, exerciseId = `${moduleId}_first`, extra: object = {}): RedrawState {
  return {
    courseRoadmap: moduleIds.map(id => ({ id, name: `Module ${id}`, state: 'open', current: id === moduleId })),
    workingArea: { moduleId, exercise: { id: exerciseId }, quiz: [{ id: 'q1', result: null, canPractise: false }] },
    weakSpotCards: [],
    studySuggestion: null,
    ...extra,
  } as unknown as RedrawState
}

const streamed = (...events: TurnEvent[]) => new Response(events.map(event => `${JSON.stringify(event)}\n`).join(''))
const failed = () => new Response('', { status: 500 })

interface Sent {
  url: string
  body: TurnRequestEvent & Record<string, unknown>
  answer: (response: Response | Error) => void
}

// A client whose requests wait until the test answers them, in whatever order it likes.
function client(opened = state('getting_started'), hooks: TurnHooks = {}) {
  const sent: Sent[] = []
  const view = emptyTurnView()
  const turns = createTurnClient(view, hooks, (url, init) => new Promise((resolve, reject) => {
    sent.push({
      url: String(url),
      body: JSON.parse(String(init?.body)),
      answer: response => response instanceof Error ? reject(response) : resolve(response),
    })
  }))
  turns.show(opened)
  const next = async (count: number) => {
    await vi.waitFor(() => expect(sent).toHaveLength(count))
    return sent[count - 1]!
  }
  return { sent, view, turns, next }
}

const work = () => ({ draft: 'print(1)', run: null })

describe('the turn client', () => {
  it('sends an Editor snapshot to the turn route the server has, and hides a failure', async () => {
    const { turns, sent, view } = client()
    const done = turns.sendSnapshot({ moduleId: 'getting_started', exerciseId: 'say_hello', hash: '9b2f7c41' }, 'print(1)')
    expect(sent[0]).toMatchObject({
      url: '/turn',
      body: { event: 'editor_snapshot', moduleId: 'getting_started', exerciseId: 'say_hello', hash: '9b2f7c41', code: 'print(1)' },
    })
    expect(existsSync(new URL(`../../server/routes${turnUrl}.post.ts`, import.meta.url))).toBe(true)
    sent[0]!.answer(failed())
    await expect(done).resolves.toBeUndefined()
    expect(view.sendError).toBe('')
  })

  it('shows a streamed reply, then the state, and releases the lock', async () => {
    const seen: string[] = []
    const { turns, sent, view } = client(undefined, { painted: async () => { seen.push(view.streamingTeacher) }, onAnalysing: () => seen.push('analysing') })
    const done = turns.sendMessage('Why?', null, work)
    expect(view.sending).toBe(true)
    expect(sent[0]!.body).toMatchObject({ event: 'message', text: 'Why?', draft: 'print(1)', moduleId: 'getting_started' })
    sent[0]!.answer(streamed(
      { type: 'progress', stage: 'analysing' },
      { type: 'text', author: 'teacher', delta: 'Look ' },
      { type: 'text', author: 'teacher', delta: 'again.' },
      { type: 'state', state: state('getting_started', undefined, { notice: 'done' }) },
    ))
    await expect(done).resolves.toBe(true)
    expect(seen).toEqual(['analysing', 'Look ', 'Look again.'])
    expect(view).toMatchObject({ sending: false, streamingTeacher: '', submissionStage: null, sendError: '', workspace: { notice: 'done' } })
  })

  it('repeats the id of a message or submission that failed, and takes a new one once it went through', async () => {
    const { turns, sent, view } = client()
    const send = async (answer: Response | Error) => {
      const done = turns.sendMessage('Why?', null, work)
      sent.at(-1)!.answer(answer)
      await done
      return sent.at(-1)!.body.clientMessageId
    }
    const first = await send(new Error('offline'))
    expect(view.sendError).toBe('That message could not be sent.')
    expect(await send(streamed({ type: 'state', state: state('getting_started') }))).toBe(first)
    expect(await send(failed())).not.toBe(first)

    const submit = async (code: string) => {
      const done = turns.submitCode({ code, results: [] })
      expect(view.submissionStage).toBe('testing')
      sent.at(-1)!.answer(failed())
      await done
      return sent.at(-1)!.body.attemptId
    }
    const attempt = await submit('print(1)')
    expect(await submit('print(1)')).toBe(attempt)
    expect(await submit('print(2)')).not.toBe(attempt)
  })

  it('repeats a practice answer with its id, and drops the id when the module changes', async () => {
    const practice = state('getting_started')
    ;(practice.workingArea.quiz[0] as { canPractise: boolean }).canPractise = true
    const { turns, sent, view } = client(practice)
    const answer = async () => {
      const done = turns.answerQuiz({ questionId: 'q1', choice: 2, practice: true })
      expect(view).toMatchObject({ selecting: true, answering: { questionId: 'q1', choice: 2 } })
      sent.at(-1)!.answer(failed())
      await done
      return sent.at(-1)!.body.practiceEventId
    }
    const first = await answer()
    expect(view).toMatchObject({ selecting: false, answering: null, selectError: 'That answer could not be marked. Choose it again to retry.' })
    expect(await answer()).toBe(first)
    turns.show(state('variables'))
    turns.show(practice)
    expect(await answer()).not.toBe(first)
  })

  it('saves module choices one at a time and only the latest of those waiting', async () => {
    const { turns, view, next, sent } = client()
    turns.show(state('variables'))
    turns.show(state('loops'))
    turns.show(state('getting_started'))

    const first = turns.selectModule('variables')
    expect(view.workspace?.workingArea.moduleId).toBe('variables')
    expect(moduleChangeBlocked(view)).toBe(false)
    const variables = await next(1)
    const skipped = turns.selectModule('loops')
    const last = turns.selectModule('getting_started')
    // Another kind of turn waits for the choices to be confirmed.
    await turns.selectExercise('another')
    expect(sent).toHaveLength(1)

    variables.answer(Response.json(state('variables')))
    const third = await next(2)
    expect(third.body).toEqual({ event: 'select_module', moduleId: 'getting_started' })
    // The late answer to the first choice did not replace the module on screen.
    expect(view.workspace?.workingArea.moduleId).toBe('getting_started')
    third.answer(Response.json(state('getting_started')))
    await Promise.all([first, skipped, last])
    expect(view).toMatchObject({ selecting: false, moduleSyncing: 0 })
  })

  it('rolls a failed module choice back to the last state the server confirmed', async () => {
    const { turns, view, next } = client()
    view.workingMode = 'practice'
    const done = turns.selectModule('variables')
    expect(view).toMatchObject({ openingModule: true, pendingModuleName: 'Module variables' })
    expect(moduleChangeBlocked(view)).toBe(true)
    ;(await next(1)).answer(failed())
    await done
    expect(view).toMatchObject({
      openingModule: false, pendingModuleName: '', workingMode: 'practice', selectError: 'That module could not be opened.',
    })
    expect(view.workspace?.workingArea.moduleId).toBe('getting_started')
    expect(view.workspace?.courseRoadmap.find(module => module.current)?.id).toBe('getting_started')
  })

  it('reviews a failed Run after the open turn, and only reports one whose exercise has gone', async () => {
    const report = vi.fn()
    const { turns, sent, view, next } = client(undefined, { report })
    const run = { moduleId: 'getting_started', exerciseId: 'getting_started_first', outcome: 'error' as const, errorType: 'NameError', errorMessage: 'x is not defined' }
    const message = turns.sendMessage('Why?', null, work)
    turns.runFinished(run)
    turns.runFinished({ ...run, exerciseId: 'gone' })
    expect(sent).toHaveLength(1)
    sent[0]!.answer(streamed({ type: 'state', state: state('getting_started') }))
    await message
    const review = await next(2)
    expect(review.body).toMatchObject({ event: 'run_finished', errorMessage: 'x is not defined' })
    expect(report).not.toHaveBeenCalled()
    review.answer(failed())
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(2))
    expect(report.mock.calls.map(([body]) => body.exerciseId)).toEqual(['getting_started_first', 'gone'])
    expect(report.mock.calls[0]![0]).not.toHaveProperty('errorMessage')
    expect(view.sendError).toBe('The Teacher agent could not review that Run.')
  })

  it('keeps a study suggestion up when its dismissal is not saved', async () => {
    const { turns, sent, view } = client(state('getting_started', undefined, { studySuggestion: { key: 'k1' } }))
    const refused = turns.dismissSuggestion()
    sent[0]!.answer(failed())
    await expect(refused).resolves.toBe(false)
    expect(view.suggestionError).toBe('That could not be saved. Try again.')
    expect(view.workspace?.studySuggestion).not.toBeNull()
    const saved = turns.dismissSuggestion()
    sent[1]!.answer(Response.json(state('getting_started')))
    await expect(saved).resolves.toBe(true)
    expect(view.workspace?.studySuggestion).toBeNull()
  })

  describe('the Daily plan', () => {
    const missing = { dailyPlan: { status: 'missing' } }
    const ready = (done = false) => ({ dailyPlan: { status: 'ready', day: '2026-12-26', steps: [{ id: 's1', done }] } })
    const planned = (moduleId = 'getting_started', extra: object = ready()) => Response.json(state(moduleId, undefined, extra))

    it('asks for a plan once, without holding the student up, only when today has none', async () => {
      expect(client(state('getting_started', undefined, ready())).sent).toHaveLength(0)
      expect(client(state('getting_started', undefined, { dailyPlan: { status: 'unavailable' } })).sent).toHaveLength(0)

      const { turns, sent, view } = client(state('getting_started', undefined, missing))
      turns.show(state('getting_started', undefined, missing))
      expect(sent.map(request => request.body)).toEqual([{ event: 'daily_plan' }])
      expect(view).toMatchObject({ selecting: false, sending: false, dailyPlanFailed: false })
      sent[0]!.answer(planned())
      await vi.waitFor(() => expect(view.workspace?.dailyPlan?.status).toBe('ready'))
    })

    it('takes only the plan from the reply, leaving what the student did meanwhile', async () => {
      const { turns, sent, view } = client(state('getting_started', undefined, missing))
      turns.show(state('variables', undefined, missing))
      sent[0]!.answer(planned())
      await vi.waitFor(() => expect(view.workspace?.dailyPlan?.status).toBe('ready'))
      expect(view.workspace?.workingArea.moduleId).toBe('variables')
    })

    it('keeps the plan when an older state says there is none', async () => {
      const { turns, sent, view } = client(state('getting_started', undefined, missing))
      sent[0]!.answer(planned('getting_started', ready(true)))
      await vi.waitFor(() => expect(view.workspace?.dailyPlan?.status).toBe('ready'))
      turns.show(state('getting_started', undefined, missing))
      expect(view.workspace?.dailyPlan).toEqual(ready(true).dailyPlan)
      expect(sent).toHaveLength(1)
    })

    it('does not let a remembered module view bring an old plan back', async () => {
      const { turns, sent, view, next } = client(state('variables', undefined, ready(false)))
      turns.show(state('getting_started', undefined, ready(true)))
      const chosen = turns.selectModule('variables')
      expect(view.workspace?.dailyPlan).toEqual(ready(true).dailyPlan)
      ;(await next(1)).answer(failed())
      await chosen
      expect(view.workspace?.dailyPlan).toEqual(ready(true).dailyPlan)
      expect(sent).toHaveLength(1)
    })

    it.each([
      ['fails', () => failed()],
      ['is still missing', () => planned('getting_started', missing)],
    ])('offers a retry, and does not ask again by itself, when the answer %s', async (_case, answer) => {
      const { turns, sent, view } = client(state('getting_started', undefined, missing))
      sent[0]!.answer(answer())
      await vi.waitFor(() => expect(view.dailyPlanFailed).toBe(true))
      turns.show(state('getting_started', undefined, missing))
      expect(sent).toHaveLength(1)

      const retried = turns.askDailyPlan()
      expect(view.dailyPlanFailed).toBe(false)
      sent[1]!.answer(planned())
      await retried
      expect(view.workspace?.dailyPlan?.status).toBe('ready')
    })
  })

  describe('refreshing after a report', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    it('asks once for several reports, and drops the answer when the student has acted since', async () => {
      const { turns, sent, view } = client()
      turns.refreshSoon()
      turns.refreshSoon()
      await vi.advanceTimersByTimeAsync(400)
      expect(sent.map(request => request.body)).toEqual([{ event: 'open' }])
      turns.show(state('getting_started', 'second'))
      sent[0]!.answer(Response.json(state('getting_started', 'first')))
      await vi.advanceTimersByTimeAsync(0)
      expect(view.workspace?.workingArea.exercise.id).toBe('second')
    })
  })

  const refused = () => Response.json({ statusCode: 409, statusMessage: teacherPausedReason }, { status: 409 })

  it('says why the Teacher refused a message, and reports the pause', async () => {
    const paused = vi.fn()
    const { turns, sent, view } = client(undefined, { onTeacherPaused: paused })
    const message = turns.sendMessage('Why?', null, work)
    sent[0]!.answer(refused())
    await expect(message).resolves.toBe(false)
    expect(view.sendError).toBe(teacherPausedReason)

    expect(paused).toHaveBeenCalledTimes(1)
  })

  it('says why beside the work when a submission or a quiz answer got no reply, until the next one', async () => {
    const paused = vi.fn()
    const { turns, sent, view } = client(undefined, { onTeacherPaused: paused })
    const quiet = () => streamed({ type: 'state', state: state('getting_started', undefined, { notice: teacherPausedReason }) })

    const submission = turns.submitCode({ code: 'print(1)', results: [] })
    sent[0]!.answer(quiet())
    await submission
    expect(view).toMatchObject({ selectError: teacherPausedReason, sendError: '' })

    const next = turns.submitCode({ code: 'print(2)', results: [] })
    sent.at(-1)!.answer(streamed({ type: 'state', state: state('getting_started') }))
    await next
    expect(view.selectError).toBe('')

    const quiz = state('getting_started')
    turns.show(quiz)
    const answer = turns.answerQuiz({ questionId: 'q1', choice: 1 })
    sent.at(-1)!.answer(quiet())
    await answer
    expect(view.selectError).toBe(teacherPausedReason)
    expect(paused).toHaveBeenCalledTimes(2)
  })
})

