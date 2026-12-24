import type { TeacherContext } from '../agents'
import { learningEventSchemaVersion, type ChatAnalysis, type EvidenceAnalysis, type LearningEvent } from '../co-learner'
import type { StoredSubmission } from '../storage/submission-store'
import type { DiagnosticActivity } from '../verify-shield'
import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import { hanoiCalendarDay, learningScope, noSeenWork, teacherContext, turnClock, type SeenWork, type StudentTurn } from './student-turn'
import { coLearnerDecisionRecorder } from './turn-decisions'

// When a turn asks the Co-learner to analyse what the student did: before the Teacher answers,
// after the reply, or on the worker through the Learning event queue (ADR 0025).

// This turn's analysis for the Teacher, before it proposes. The context carries the
// checked analysis, or says it is unavailable when there was something to analyse and none came back.
export async function* analyseForReply(
  turn: StudentTurn,
  seen: SeenWork,
  context: TeacherContext,
  turnId: string,
): AsyncGenerator<{ type: 'progress', stage: 'analysing' | 'answering' }, void> {
  const { coLearner } = turn.model
  const wrongAnswer = seen.quizAnswer?.correct === false
  if (!coLearner || !(seen.submission || seen.activityAnalysis || wrongAnswer)) return
  const evidence = evidenceForAnalysis(seen)
  let unavailable = wrongAnswer && !evidence
  if (evidence && !(await coLearnerCallAllowed(turn))) unavailable = true
  else if (evidence && await queuedLearningEvent(turn, 'evidence', evidence, turnId, context.learning.stateVersion)) {
    // The worker analyses it. The turn waits at most 3 s for the run, then answers from the
    // Learning context as it stands.
    const evidenceRef = 'source' in evidence ? evidence.evidenceRef : null
    const analysis = evidenceRef ? await awaitQueuedAnalysis(turn, evidenceRef) : null
    if (analysis) context.learning.mistakeAnalysis = analysis
  }
  else if (evidence) {
    yield { type: 'progress', stage: 'analysing' }
    const analysis = await coLearner.analyseEvidence(learningScope(turn), evidence, coLearnerRequest(turn, turnId, context))
    if (analysis) context.learning.mistakeAnalysis = analysis
    else unavailable = true
  }
  context.learning.analysisUnavailable = unavailable
  yield { type: 'progress', stage: 'answering' }
}

// A Co-learner model call is allowed when no allowance is in use, or when this student still has
// one of the day's calls. The reservation is separate from the Teacher's proposing turns.
async function coLearnerCallAllowed(turn: StudentTurn): Promise<boolean> {
  const { studentId, environment } = turn
  try {
    return await environment.coLearnerAllowance.take(studentId, hanoiCalendarDay(turnClock(environment)))
  }
  catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    console.error(`Could not reserve a Co-learner call: ${message}`)
    return false
  }
}

// The failed Submission, failed Run or wrong Quiz answer this turn can analyse, or nothing.
function evidenceForAnalysis(seen: SeenWork): EvidenceAnalysis | null {
  if (seen.activityAnalysis) return seen.activityAnalysis
  if (seen.submissionEvidenceRef) {
    return { source: 'submission', evidenceRef: seen.submissionEvidenceRef }
  }
  return null
}

// The Teacher's day is full, so the notice returns at once and the analysis runs afterwards.
export function scheduleAnalysisAfterNotice(turn: StudentTurn, seen: SeenWork): void {
  const { environment, model } = turn
  const coLearner = model.coLearner
  if (!coLearner) return
  const evidence = evidenceForAnalysis(seen)
  const chat = seen.chatAnalysis
  if (!evidence && !chat) return
  const turnId = crypto.randomUUID()
  // The reservation and the model call both happen after the notice, so a slow or failed
  // allowance read cannot hold the notice back.
  environment.deferAfterReply(async () => {
    const context = await teacherContext(turn, seen)
    const scope = learningScope(turn)
    if (evidence && await coLearnerCallAllowed(turn)
      && !(await queuedLearningEvent(turn, 'evidence', evidence, turnId, context.learning.stateVersion))) {
      await coLearner.analyseEvidence(scope, evidence, coLearnerRequest(turn, turnId, context))
    }
    if (chat && await coLearnerCallAllowed(turn)) {
      const chatTurnId = evidence ? crypto.randomUUID() : turnId
      if (!(await queuedLearningEvent(turn, 'message', chat, chatTurnId, context.learning.stateVersion))) {
        await coLearner.analyseMessage(scope, chat, coLearnerRequest(turn, chatTurnId, context))
      }
    }
  })
}

// An accepted snapshot is recorded first, then its draft is analysed after the response under the
// Co-learner's own allowance. The draft lives only in this call and is never stored (ADR 0022).
export function scheduleSnapshotAnalysis(turn: StudentTurn, code: string, proof: Extract<DiagnosticActivity, { source: 'snapshot' }>): void {
  const { environment, model } = turn
  environment.deferAfterReply(async () => {
    if (!(await coLearnerCallAllowed(turn))) return
    const context = await teacherContext(turn, noSeenWork())
    await model.coLearner?.analyseEvidence(
      learningScope(turn),
      { proof, code },
      coLearnerRequest(turn, crypto.randomUUID(), context),
    )
  })
}

// Chat analysis follows the reply whenever the Co-learner's allowance permits, including when the
// Teacher stayed quiet or the reply failed.
export function scheduleChatAnalysis(turn: StudentTurn, seen: SeenWork, context: TeacherContext, turnId: string): void {
  const { environment, model } = turn
  const coLearner = model.coLearner
  const chat = seen.chatAnalysis
  if (!coLearner || !chat) return
  environment.deferAfterReply(async () => {
    if (!(await coLearnerCallAllowed(turn))) return
    if (await queuedLearningEvent(turn, 'message', chat, turnId, context.learning.stateVersion)) return
    await coLearner.analyseMessage(
      learningScope(turn),
      chat,
      coLearnerRequest(turn, turnId, context),
    )
  })
}

// Sends a Learning event when the Asynchronous Co-learner is on. Only a failed Submission and a
// chat message are queued: both are named by an id the worker can read back. Run, Quiz answer and
// snapshot evidence carries what it analyses with it, so it stays in the turn. False when the
// switch is off, the evidence is not queueable, or the send failed, and the caller analyses here.
async function queuedLearningEvent(turn: StudentTurn, kind: LearningEvent['kind'], work: EvidenceAnalysis | ChatAnalysis, turnId: string, stateVersion: string | undefined): Promise<boolean> {
  const { studentId, placement, environment, model } = turn
  const queue = model.learningEvents
  if (!queue) return false
  const evidenceRef = 'message' in work ? work.message.id : 'source' in work ? work.evidenceRef : null
  if (!evidenceRef) return false
  try {
    await queue.send({
      id: crypto.randomUUID(),
      kind,
      studentId,
      courseId: placement.course.id,
      moduleId: placement.module.id,
      exerciseId: placement.exercise.id,
      evidenceRef,
      turnId,
      stateVersion: stateVersion ?? null,
      schemaVersion: learningEventSchemaVersion,
      createdAt: (turnClock(environment)).toISOString(),
    })
    return true
  }
  catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    console.error(`Could not send the Learning event, so it is analysed in the turn: ${message}`)
    return false
  }
}

// How long a turn waits for a queued Submission's analysis, how often it looks, and how recent a
// failed Submission must be to count as still queued. An older one was processed, is dead, or was
// never sent, and the turn does not wait for it.
const defaultPendingEvidenceWaitMs = 3_000

const pendingEvidencePollMs = 100

const pendingEvidenceWindowMs = 60_000

// The accepted analysis of a queued Submission once the worker stores its run, or null when it
// stores none within the wait, the analysis was blocked, or the run store cannot be polled.
async function awaitQueuedAnalysis(turn: StudentTurn, evidenceRef: string): Promise<MistakeAnalysis | null> {
  const { studentId, placement, environment, model } = turn
  const runFor = environment.analysisRuns.runFor
  if (!model.learningEvents || !runFor) return null
  const deadline = Date.now() + (environment.pendingEvidenceWaitMs ?? defaultPendingEvidenceWaitMs)
  while (Date.now() < deadline) {
    try {
      const run = await runFor(studentId, placement.course.id, 'submission', evidenceRef, AbortSignal.timeout(Math.max(1, deadline - Date.now())))
      if (run) return run.analysis
    }
    catch {
      return null
    }
    await new Promise(resolve => setTimeout(resolve, Math.min(pendingEvidencePollMs, Math.max(0, deadline - Date.now()))))
  }
  return null
}

// Waits for the student's latest failed Submission in this module when it is recent and has no
// run yet. Other modules and other students never delay the turn.
export async function awaitPendingSubmission(turn: StudentTurn): Promise<void> {
  const { studentId, placement, environment, model } = turn
  if (!model.learningEvents || !environment.analysisRuns.runFor) return
  const now = turnClock(environment).getTime()
  let latest: StoredSubmission | undefined
  try {
    latest = (await environment.submissions.forStudent(studentId))
      .filter(row => row.moduleId === placement.module.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  }
  catch {
    return
  }
  if (!latest || latest.outcome !== 'failed' || now - Date.parse(latest.createdAt) > pendingEvidenceWindowMs) return
  await awaitQueuedAnalysis(turn, latest.id)
}

export function coLearnerRequest(turn: StudentTurn, turnId: string, context: TeacherContext) {
  return {
    turnId,
    // The unresolved mistakes the learning pattern holds for this module, as the prompt reads them.
    weakSpotCount: context.learning.learningPattern.weakSpots.find(spot => spot.moduleId === context.moduleId)?.count ?? null,
    recordDecision: coLearnerDecisionRecorder(turn, turnId, context.learning.learningPattern),
  }
}
