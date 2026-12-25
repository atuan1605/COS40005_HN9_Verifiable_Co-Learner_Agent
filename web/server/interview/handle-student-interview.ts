import { z } from 'zod'
import { interviewAnswerLimit, type StudentInterviewView } from '../../shared/interview'
import { RequestError, SignInRequiredError } from '../request-error'
import type { InterviewStore, StoredInterview } from '../storage/interview-store'
import { startAnalysis, startPendingAnalyses, type InterviewAnalysisWork } from './analysis'
import { interviewLog } from './interview-log'
import type { QuestionAsker } from './interviewer-work'
import { interviewState } from './lock-state'
import { settledInterviews } from './settle'

export class InterviewRequestError extends RequestError {
  constructor(readonly statusCode: 400 | 404 | 409, message: string) {
    super(message)
    this.name = 'InterviewRequestError'
  }
}

// A read leaves a missing question alone this long after the last answer, so it never starts a
// second model call beside one still on its way. Longer than two timed-out attempts.
const askAgainAfterMs = 35_000

const interviewId = z.string().max(100)
const answerText = z.string().trim()
  .min(1, 'Write an answer first.')
  .max(interviewAnswerLimit, `An answer is at most ${interviewAnswerLimit} characters.`)

const requestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('read') }),
  z.object({ action: z.literal('start') }),
  z.object({ action: z.literal('answer'), interviewId, number: z.number().int().min(1), answer: answerText, pasted: z.boolean() }),
  z.object({ action: z.literal('end'), interviewId }),
], { error: 'Unknown action.' })

export interface StudentInterviewRequest {
  sessionStudentId: string | null
  // The posted `InterviewRequest`, unchecked.
  body: unknown
  interviews: InterviewStore
  ask: QuestionAsker
  analysis?: InterviewAnalysisWork
  now?: () => Date
}

// The student's own Interview: read it, start it, answer it and end it. Every action answers with
// the whole view, which never says that an analysis exists.
export async function handleStudentInterview(request: StudentInterviewRequest): Promise<StudentInterviewView> {
  const studentId = request.sessionStudentId
  if (!studentId) throw new SignInRequiredError()
  const parsed = requestSchema.safeParse(request.body)
  if (!parsed.success) throw new InterviewRequestError(400, parsed.error.issues[0]!.message)
  const action = parsed.data

  const { interviews: store } = request
  const clock = () => request.now?.() ?? new Date()
  const settled = await settledInterviews(store, [studentId], clock())
  const open = settled.find(interview => interview.endedAt === null)

  // Another student's Interview is refused like one that does not exist.
  function own(id: string): StoredInterview {
    const interview = settled.find(candidate => candidate.id === id)
    if (!interview) throw new InterviewRequestError(404, 'Interview not found')
    return interview
  }

  // Ends an Interview whose questions are all answered, else asks the next one. A failed question
  // leaves the answer stored; a later read asks again.
  async function advance(interview: StoredInterview) {
    if (interview.endedAt !== null) return
    const last = interview.turns.at(-1)
    if (last && last.answer === null) return
    if (last && last.number >= interview.questionCount) {
      await finish(interview.id, 'completed')
      return
    }
    try {
      await request.ask(interview, (last?.number ?? 0) + 1)
    }
    catch (error) {
      console.error('The next Interview question was not asked', interview.id, error)
    }
  }

  async function finish(id: string, reason: 'completed' | 'ended_by_student') {
    const ended = await store.end(id, reason, clock().toISOString())
    if (request.analysis && ended.analysisStatus === 'pending') await startAnalysis(store, ended, request.analysis)
  }

  // As a read finds it: the next question is asked only once nobody can still be asking it.
  async function resume(interview: StoredInterview) {
    const last = interview.turns.at(-1)
    const since = Date.parse(last?.answeredAt ?? interview.startedAt)
    const answeredAll = last?.answer != null && last.number >= interview.questionCount
    if (answeredAll || clock().getTime() - since >= askAgainAfterMs) await advance(interview)
  }

  if (action.action === 'read') {
    if (open) await resume(open)
  }
  else if (action.action === 'start') {
    if (open) await resume(open)
    else {
      const started = await store.start(studentId)
      if (started) await advance(started)
    }
  }
  else if (action.action === 'end') {
    if (own(action.interviewId).endedAt === null) await finish(action.interviewId, 'ended_by_student')
  }
  else {
    const interview = own(action.interviewId)
    const turn = interview.turns.find(candidate => candidate.number === action.number)
    // A repeat of an answered question, or an answer to an ended Interview, changes nothing.
    if (interview.endedAt === null && (!turn || turn.answer === null)) {
      if (!turn || turn !== interview.turns.at(-1) || action.number > interview.questionCount) {
        throw new InterviewRequestError(409, 'That is not the current question.')
      }
      await advance(await store.answer(interview.id, action.number, {
        text: action.answer,
        at: clock().toISOString(),
        pasted: action.pasted,
      }))
    }
  }

  return view(studentId, request, clock())
}

async function view(studentId: string, request: StudentInterviewRequest, now: Date): Promise<StudentInterviewView> {
  const { interviews: store } = request
  const interviews = await settledInterviews(store, [studentId], now)
  await startPendingAnalyses(store, interviews, request.analysis)
  const [[lock], questionCount] = await Promise.all([store.locks([studentId]), store.questionCount()])
  const current = interviews.find(interview => interview.endedAt === null)
  const startBy = lock?.startBy ?? null
  const state = interviewState({ startBy, open: current !== undefined }, now)
  return {
    state,
    now: now.toISOString(),
    startBy: state === 'unlocked' ? startBy : null,
    questionCount,
    current: current ? interviewLog(current) : null,
    past: interviews.filter(interview => interview.endedAt !== null).map(interviewLog),
  }
}
