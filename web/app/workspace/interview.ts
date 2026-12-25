// The student's Interview page: what it says, and its conversation with `POST /api/interview`.
// The page holds the state, so typed text survives the panel being closed.

import { interviewAnswerLimit, type InterviewEndReason, type InterviewRequest, type InterviewState, type InterviewTurn, type StudentInterviewView } from '#shared/interview'

export const interviewUrl = '/api/interview'

export const startNotice = 'An AI asks the questions. Your lecturer reads the whole log and an analysis written by AI. The time you take and whether you paste text are recorded. Nothing is graded.'

export const pausedReason = 'The Teacher is paused until your interview ends.'

export const endReasonTexts: Record<InterviewEndReason, string> = {
  completed: 'You answered every question.',
  ended_by_student: 'You ended it early.',
  locked_by_lecturer: 'Your lecturer locked it.',
  abandoned: 'It ended after a day with no answer.',
}

export function lockedTexts(state: InterviewState): string[] {
  const locked = 'This interview is locked. Any issues? Contact your lecturer.'
  return state === 'missed' ? [locked, 'The time to start has passed.'] : [locked]
}

// Whole minutes left to start, from the server's `now` and the time since it arrived.
export function minutesLeft(view: StudentInterviewView, elapsedMs: number): number {
  if (!view.startBy) return 0
  return Math.max(0, Math.ceil((Date.parse(view.startBy) - Date.parse(view.now) - elapsedMs) / 60_000))
}

// The question waiting for an answer: the last one of the Interview in progress.
export function openQuestion(view: StudentInterviewView | null): InterviewTurn | null {
  const last = view?.current?.turns.at(-1)
  return last && last.answer === null ? last : null
}

export function teacherPaused(view: StudentInterviewView | null): boolean {
  return view?.state === 'in_progress'
}

export interface InterviewPageState {
  view: StudentInterviewView | null
  // The browser's clock when `view` arrived.
  receivedAt: number
  // The student's action on its way; reading is not one.
  busy: '' | 'start' | 'answer' | 'end'
  error: string
  draft: string
  pasted: boolean
  // The question the draft answers.
  draftFor: { interviewId: string, number: number, question: string } | null
  // Text the server never stored, for a question that is no longer open.
  unsent: { question: string, answer: string } | null
}

export function emptyInterviewState(): InterviewPageState {
  return { view: null, receivedAt: 0, busy: '', error: '', draft: '', pasted: false, draftFor: null, unsent: null }
}

export function createInterviewClient(
  state: InterviewPageState,
  post: (body: InterviewRequest) => Promise<StudentInterviewView>,
) {
  let asked = 0
  let shown = 0

  function clearDraft() {
    state.draft = ''
    state.pasted = false
    state.draftFor = null
  }

  // A draft never follows the student to another question: it is cleared if the server stored
  // it, and otherwise shown apart so it can be copied.
  function settleDraft(view: StudentInterviewView) {
    const draftFor = state.draftFor
    if (!draftFor) return
    const open = openQuestion(view)
    if (open && view.current?.id === draftFor.interviewId && open.number === draftFor.number) return
    const log = [view.current, ...view.past].find(each => each?.id === draftFor.interviewId)
    const stored = log?.turns.find(turn => turn.number === draftFor.number)?.answer
    if (stored?.trim() !== state.draft.trim()) state.unsent = { question: draftFor.question, answer: state.draft }
    clearDraft()
  }

  // Answers may arrive out of order; an older one never replaces a newer one. True when this
  // reply is the one shown.
  async function exchange(body: InterviewRequest): Promise<boolean> {
    const order = ++asked
    try {
      const view = await post(body)
      if (order < shown) return false
      shown = order
      settleDraft(view)
      state.view = view
      state.receivedAt = Date.now()
      return true
    }
    catch {
      return false
    }
  }

  async function read() {
    if (await exchange({ action: 'read' })) {
      if (!state.busy) state.error = ''
    }
    else if (!state.view) state.error = 'The interview could not be opened.'
  }

  // A failed action reads again: the server may have done it and only the reply was lost, or a
  // read sent after it came back first with the view from before it.
  async function act(busy: 'start' | 'answer' | 'end', body: InterviewRequest, done: () => boolean, failure: string) {
    if (state.busy) return
    state.busy = busy
    state.error = ''
    if (!await exchange(body)) await exchange({ action: 'read' })
    if (!done()) state.error = failure
    state.busy = ''
  }

  return {
    read,
    start() {
      state.unsent = null
      return act('start', { action: 'start' }, () => state.view?.state === 'in_progress', 'The interview did not start. Try again.')
    },
    // What the answer box holds now, and how the browser says it got there.
    type(text: string, inputType: string) {
      const open = openQuestion(state.view)
      const interviewId = state.view?.current?.id
      if (!open || !interviewId) return
      state.draft = text
      if (!text) {
        clearDraft()
        return
      }
      state.draftFor = { interviewId, number: open.number, question: open.question }
      if (inputType === 'insertFromPaste' || inputType === 'insertFromDrop') state.pasted = true
    },
    async send() {
      const draftFor = state.draftFor
      const answer = state.draft
      if (!draftFor || !answer.trim() || answer.length > interviewAnswerLimit) return
      state.unsent = null
      await act(
        'answer',
        { action: 'answer', interviewId: draftFor.interviewId, number: draftFor.number, answer, pasted: state.pasted },
        // Still holding the draft means the question is still open and nothing was stored.
        () => state.draftFor?.number !== draftFor.number || state.draftFor.interviewId !== draftFor.interviewId,
        'Your answer was not sent. Your text is still here. Try again.',
      )
    },
    async end() {
      const interviewId = state.view?.current?.id
      if (!interviewId) return
      await act('end', { action: 'end', interviewId }, () => state.view?.current?.id !== interviewId, 'The interview did not end. Try again.')
    },
  }
}
