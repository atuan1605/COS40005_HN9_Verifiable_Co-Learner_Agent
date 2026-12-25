import { createAgentTools, type TurnTools } from '../agent-tools'
import { defaultResearchConfig, moveKey, researchOperation, ResearchSearchFailed, roleTable, stripMoveLabel, type AdaptiveResearchOptions, type Agents, type Move, type TeacherContext } from '../agents'
import { readMastery } from '../co-learner'
import { redirectText } from '../course'
import { weakSpotFor } from '../learning-pattern'
import type { PlanStep } from '../learning-plan'
import type { TeacherRun } from '../storage/teacher-run-log'
import { defaultRuleSettings } from '../../shared/verify-shield-rules'
import { ruleResponsePackage, type Proposal, type ResponsePackageGate, type ResponsePackageVerdict, type RuleCheck, type TurnSnapshot, type Verdict } from '../verify-shield'
import { materialsText } from '../../shared/materials'
import type { TeacherRunOutcome } from '../../shared/teacher-run-log'
import { findNotFoundReply, findSearchFailedReply, teacherFallback, type ReadingSuggestion, type ResearchFindings, type RetrievalRecord, type TurnTrace } from '../../shared/turn'
import { failedTest, learningScope, nameOfModule, wrongQuizAnswer, type Placement, type SeenWork, type StudentPlace, type StudentTurn, type TeachingTurn } from './student-turn'
import { proposedScope, recordDecisions, recordRetrieval, type TurnResearch } from './turn-decisions'
import type { InnerEvent } from './turn-state'

// The Teacher's reply, start to finish. The Teacher proposes a move, the VerifyShield rules it, the
// Teacher writes the ruled move's words, and the VerifyShield rules the whole Response package
// before any of it is stored or shown (ADR 0023). The decision, the retrieval and what the run cost
// are recorded on every path. A caller says what the turn is about; it never sees an unruled word.
//
// A Find (`teacherFind`) proposes no move: the Extra Materials are searched at once, and the reply
// written from them is ruled as a Response package with its reading suggestion.

export interface ReplyRequest {
  turnId: string
  context: TeacherContext
  seen: SeenWork
  // What the student wrote, with any quote; blank when they wrote nothing.
  studentMessage: string
  // The first visit to a module: a move that teaches nothing is replaced by this one, ruled like any
  // other, and a model that fails leaves the module open without a message.
  introduction?: Move
  // The student's words may ask for a plan. Otherwise a proposal to plan counts as no move.
  mayRequestPlan?: boolean
  // Fixed words that stand in when the Teacher has no approved move.
  guidance?: string
  // The findings a revision was built beside, recorded with it.
  research?: ResearchFindings
  // Runs once the move is ruled and stands, before the Teacher writes.
  onMove?: (move: Move) => Promise<void>
  // Asked just before release. When it answers false nothing is released or stored.
  stillWanted?: () => Promise<boolean>
}

export interface TeacherReply {
  trace: TurnTrace
  // The Teacher's approved move asks for a plan for this module.
  planRequested: boolean
  // `stillWanted` answered false.
  dropped: boolean
}

export async function* teacherReply(turn: TeachingTurn, request: ReplyRequest): AsyncGenerator<InnerEvent, TeacherReply> {
  const { placement, model: { agents } } = turn
  const { turnId, context, seen } = request
  const tools = teacherTools(turn)
  const recordRun = startTeacherRun(turn, turnId, 'turn')
  const proposed = await settleCall(agents.teacher.propose(context, tools))
  if (proposed.status === 'rejected') logModelFailure('teacher propose', proposed.reason)
  const move = proposed.status === 'fulfilled' ? askedMove(proposed.value, request.mayRequestPlan ?? false) : null
  const snapshot = turnSnapshot(turn, request.studentMessage, context, seen)
  const gate = responseGateFor(turn, snapshot, context, await openQuizQuestion(turn, seen))
  const ruled = move ? ruleMove(turn, move, gate) : []
  if (request.introduction && proposed.status === 'fulfilled' && !(move && isTeachingMove(move))) {
    ruled.push(...ruleMove(turn, request.introduction, gate))
  }
  // The ruling to act on: the introduction's when it replaced the proposal.
  const deciding = ruled.at(-1)
  const verdict = deciding?.verdict
  const approved = verdict && verdict.decision !== 'block' ? verdict.move : null
  const recordRulings = () => recordDecisions(turn, {
    turnId, ruled, snapshot, teacherTools: tools, research: request.research,
    learningPattern: context.learning.learningPattern, stateVersion: context.learning.stateVersion,
  })
  // A move with words to write is recorded once its Response package is ruled, so its rule checks
  // hold the package's checks too.
  const writes = approved !== null && approved.type !== 'redirect_to_module' && approved.type !== 'request_plan'
  if (!writes) await recordRulings()
  if (approved) await request.onMove?.(approved)

  let outcome: TeacherRunOutcome = 'quiet'
  let dropped = false
  const planRequested = approved?.type === 'request_plan' && approved.scope === placement.module.id
  if (!approved && request.guidance) {
    yield { type: 'text', author: 'teacher', delta: request.guidance }
    await storeReply(turn, request.guidance, null)
  }
  else if (proposed.status === 'rejected') {
    if (!request.introduction) await storeReply(turn, teacherFallback, null)
  }
  else if (gateFailed(verdict)) {
    outcome = 'blocked'
    await storeReply(turn, teacherFallback, null)
    yield { type: 'text', author: 'teacher', delta: teacherFallback }
  }
  else if (approved?.type === 'redirect_to_module') {
    // A redirect is fixed text, released without the gate.
    const text = verdict?.reasonCode === 'PLAN_REQUEST_OTHER_MODULE' && snapshot.unlockedModuleIds.includes(approved.scope)
      ? `Open ${nameOfModule(placement.course, approved.scope)} and ask for a learning plan there.`
      : redirectText(placement.course, approved.scope, snapshot.moduleId)
    yield { type: 'text', author: 'teacher', delta: text }
    await storeReply(turn, text, approved)
    outcome = 'ok'
  }
  // A downgrade whose move is not a redirect (the hint ladder lowering a rung)
  // is still spoken by the Teacher, as the ruled move.
  else if (writes && deciding) {
    yield { type: 'progress', stage: 'checking' }
    const text = await renderText(agents.teacher.render(context, approved), 'teacher render')
    if (!text) {
      outcome = 'failed'
      const hint = courseHint(turn, approved, gate)
      if (hint && request.stillWanted && !(await request.stillWanted())) dropped = true
      else if (hint) {
        await storeReply(turn, hint, approved)
        yield { type: 'text', author: 'teacher', delta: hint }
      }
      else if (!request.introduction) await storeReply(turn, teacherFallback, null)
    }
    else {
      const ruling = ruleReply(turn, text, null, gate)
      deciding.verdict = packageVerdict(deciding.verdict, ruling)
      if (request.stillWanted && !(await request.stillWanted())) dropped = true
      else if (ruling?.decision === 'allow') {
        await storeReply(turn, text, approved)
        yield { type: 'text', author: 'teacher', delta: text }
        outcome = 'ok'
      }
      else {
        // The refused words are discarded: never stored, recorded or written again. A hint is still
        // given, in the course's words, and the decision then stands as a downgrade to that hint.
        const hint = courseHint(turn, approved, gate)
        if (hint) deciding.verdict = { ...deciding.verdict, decision: 'downgrade', move: approved }
        await storeReply(turn, hint ?? teacherFallback, hint ? approved : null)
        yield { type: 'text', author: 'teacher', delta: hint ?? teacherFallback }
        outcome = 'blocked'
      }
    }
    await recordRulings()
  }

  if (proposed.status === 'rejected') outcome = 'failed'
  else if (tools.ended === 'step_cap' && (outcome === 'ok' || outcome === 'quiet')) outcome = 'step_cap'
  else if (planRequested) outcome = 'ok'
  await recordRun(outcome, outcome === 'blocked' ? 'block' : verdict?.decision ?? null)

  // The trace shows the Teacher's own proposal, with the verdict as it was recorded.
  return { trace: verifyShieldTrace(move, move ? ruled[0]?.verdict : undefined, snapshot), planRequested, dropped }
}

export interface FindRequest {
  turnId: string
  context: TeacherContext
  seen: SeenWork
  // The message as the student wrote it, with any quote.
  studentMessage: string
  // What is searched for: the message without the command.
  query: string
}

// The reply to a Find. No move is proposed or ruled, so a question about a module the student has
// not unlocked is searched like any other: Extra Materials are open to the whole course.
export async function* teacherFind(
  turn: TeachingTurn,
  { turnId, context, seen, studentMessage, query }: FindRequest,
): AsyncGenerator<InnerEvent, { trace: TurnTrace, retrieved: boolean }> {
  const { model: { agents } } = turn
  const recordRun = startTeacherRun(turn, turnId, 'turn')
  const snapshot = turnSnapshot(turn, studentMessage, context, seen)
  const retrieval = await researchExtraMaterials(turn, context, query)
  const retrieved = retrieval.passages.length > 0
  let outcome: TeacherRunOutcome = 'ok'
  let verdict: TeacherRun['verdict'] = null
  let reading: RetrievalRecord['suggestion'] = null
  let checks: readonly RuleCheck[] | undefined

  if (!retrieved) {
    const text = retrieval.searchFailed ? findSearchFailedReply : findNotFoundReply
    if (retrieval.searchFailed) outcome = 'failed'
    await storeReply(turn, text, null)
    yield { type: 'text', author: 'teacher', delta: text }
  }
  else {
    context.passages = retrieval.passages.map(({ id, documentTitle, section, page, text }) => ({ id, documentTitle, section, page, text }))
    if (retrieval.adaptive) context.research = {
      route: retrieval.adaptive.route, coverage: retrieval.adaptive.coverage,
      stopReason: retrieval.adaptive.stopReason, moduleContents: retrieval.moduleContents ?? [],
    }
    yield { type: 'progress', stage: 'checking' }
    const text = await renderText(agents.teacher.answerFind(context), 'teacher find')
    if (!text) {
      outcome = 'failed'
      await storeReply(turn, teacherFallback, null)
    }
    else {
      // The reading suggestion is chosen before release and ruled in the same package.
      const passage = await readingFor(agents, context, retrieval.passages, text)
      const gate = responseGateFor(turn, snapshot, context, await openQuizQuestion(turn, seen))
      const ruling = ruleReply(turn, text, { passageId: passage.id }, { ...gate, handed: retrieval.passages.map(item => item.id) })
      checks = ruling?.ruleChecks ?? [gateFailedCheck]
      const check = ruling?.readingSuggestion
      reading = { passageId: passage.id, verdict: check?.decision ?? 'block', reasonCode: check?.reasonCode ?? gateFailedCheck.reasonCode }
      if (ruling?.decision === 'allow') {
        verdict = 'allow'
        await storeReply(turn, text, null, {
          passageId: passage.id, url: passage.documentId, documentTitle: passage.documentTitle, section: passage.section, page: passage.page,
        })
        yield { type: 'text', author: 'teacher', delta: text }
      }
      else {
        verdict = 'block'
        outcome = 'blocked'
        await storeReply(turn, teacherFallback, null)
        yield { type: 'text', author: 'teacher', delta: teacherFallback }
      }
    }
  }

  await recordRetrieval(turn, turnId, context.learning.learningPattern, retrieval, reading, context.learning.stateVersion, checks)
  await recordRun(outcome, verdict)
  return { trace: verifyShieldTrace(null, undefined, snapshot), retrieved }
}

// The Teacher's plan for the module, ruled, recorded and costed like a reply. It has no words to
// rule: its steps are the proposal. Null when the Teacher gave no plan or the VerifyShield blocked it.
export async function proposePlan(
  turn: TeachingTurn,
  { turnId, context, seen }: Pick<ReplyRequest, 'turnId' | 'context' | 'seen'>,
): Promise<readonly PlanStep[] | null> {
  const snapshot = turnSnapshot(turn, '', context, seen)
  const recordRun = startTeacherRun(turn, turnId, 'plan')
  const proposed = await settleCall(turn.model.agents.teacher.plan(context))
  if (proposed.status === 'rejected') {
    logModelFailure('teacher plan', proposed.reason)
    await recordRun('failed', null)
    return null
  }
  if (!proposed.value) {
    await recordRun('quiet', null)
    return null
  }
  const ruled = ruleMove(turn, proposed.value, responseGateFor(turn, snapshot, context, null))
  const verdict = ruled[0]?.verdict
  await recordRun(verdict && verdict.decision !== 'block' ? 'ok' : 'quiet', verdict?.decision ?? null)
  await recordDecisions(turn, {
    turnId, ruled, snapshot, research: context.researchFindings,
    learningPattern: context.learning.learningPattern, stateVersion: context.learning.stateVersion,
  })
  return verdict && verdict.decision !== 'block' && verdict.move?.type === 'propose_plan' ? verdict.move.steps : null
}

// The proposal as this turn may use it: a plan is only ever proposed by `proposePlan`, and asked for
// only in answer to the student's words.
function askedMove(move: Move | null, mayRequestPlan: boolean): Move | null {
  return move?.type === 'propose_plan' || (move?.type === 'request_plan' && !mayRequestPlan) ? null : move
}

function isTeachingMove(move: Move): boolean {
  return move.type === 'explain_concept' || move.type === 'answer_question'
}

// Starts the clock and the token count of one Teacher run; the returned call writes its row. A run
// that cannot be stored is lost from the log, not from the turn.
function startTeacherRun(turn: TeachingTurn, turnId: string, phase: TeacherRun['phase']) {
  const { studentId, placement, environment, model: { agents: { teacher } } } = turn
  teacher.takeUsage?.()
  const started = Date.now()
  return async (outcome: TeacherRunOutcome, verdict: TeacherRun['verdict']): Promise<void> => {
    try {
      await environment.teacherRuns.record({
        turnId, studentId, courseId: placement.course.id, moduleId: placement.module.id, phase,
        startedAt: new Date(started).toISOString(), modelMs: Date.now() - started,
        tokens: teacher.takeUsage?.() ?? { input: null, output: null },
        outcome, verdict,
      })
    }
    catch {
      console.error('Could not store the Teacher run.')
    }
  }
}

async function storeReply(turn: StudentTurn, text: string, move: Move | null, card?: ReadingSuggestion | null): Promise<void> {
  const { studentId, placement, environment } = turn
  await environment.conversations.appendMessage(studentId, placement.module.id, {
    author: 'teacher',
    approvedMove: move && moveKey(move),
    text,
    exerciseId: placement.exercise.id,
    ...(card ? { readingSuggestion: card } : {}),
  })
}

// The check recorded when the gate itself throws: the package is blocked.
const gateFailedCheck: RuleCheck = { ruleId: 'response_package', passed: false, reasonCode: 'GATE_FAILED' }

function logGateFailure(cause: unknown): void {
  console.error(`The VerifyShield could not rule the Response package: ${cause instanceof Error ? cause.message : String(cause)}`)
}

// The Teacher's move ruled as a Response package that holds only the move: the move is
// ruled before the Teacher renders it. It fails closed: a gate that throws blocks the move
// with GATE_FAILED, and the turn speaks the could-not-answer message.
function ruleMove(turn: StudentTurn, move: Move, gate: ResponsePackageGate): { proposal: Proposal, verdict: Verdict }[] {
  const proposal: Proposal = { agent: 'teacher', move }
  try {
    const verdict = (turn.environment.responseGate ?? ruleResponsePackage)({ move: proposal, reply: null, readingSuggestion: null }, gate).move
    return verdict ? [{ proposal, verdict }] : []
  }
  catch (cause) {
    logGateFailure(cause)
    return [{ proposal, verdict: { agent: 'teacher', decision: 'block', move: null, ruleId: gateFailedCheck.ruleId, reasonCode: gateFailedCheck.reasonCode, ruleChecks: [gateFailedCheck] } }]
  }
}

// The VerifyShield's ruling on the written reply and its reading suggestion. It fails
// closed: a gate that throws returns null, which withholds the reply.
function ruleReply(turn: StudentTurn, reply: string, readingSuggestion: { passageId: string } | null, gate: ResponsePackageGate): ResponsePackageVerdict | null {
  try {
    return (turn.environment.responseGate ?? ruleResponsePackage)({ move: null, reply, readingSuggestion }, gate)
  }
  catch (cause) {
    logGateFailure(cause)
    return null
  }
}

// The course's own words for an approved hint of the current module, when the Teacher's could not be
// used (ADR 0023). They are ruled like any reply, so a rung that holds the solution to the current
// exercise is withheld. Null for any other move.
function courseHint(turn: StudentTurn, move: Move, gate: ResponsePackageGate): string | null {
  const { module } = turn.placement
  if (move.type !== 'hint_level_N' || move.scope !== module.id) return null
  const rung = module.hintLadder[move.level - 1]?.trim()
  return rung && ruleReply(turn, rung, null, gate)?.decision === 'allow' ? rung : null
}

function gateFailed(verdict: Verdict | undefined): boolean {
  return verdict?.decision === 'block' && verdict.reasonCode === gateFailedCheck.reasonCode
}

// The Teacher's decision once its Response package is ruled: the package's checks join the
// move's, and a blocked package, or a gate that failed, blocks the decision.
function packageVerdict(verdict: Verdict, ruled: ResponsePackageVerdict | null): Verdict {
  const checks = ruled?.ruleChecks ?? [gateFailedCheck]
  const ruleChecks = [...verdict.ruleChecks, ...checks]
  if (ruled?.decision === 'allow') return { ...verdict, ruleChecks }
  const deciding = checks.find(check => !check.passed) ?? gateFailedCheck
  return { ...verdict, decision: 'block', move: null, ruleId: deciding.ruleId, reasonCode: deciding.reasonCode, ruleChecks }
}

type QuizQuestion = Placement['module']['quiz'][number]

// What the VerifyShield rules the Teacher's Response package against on this turn.
function responseGateFor({ placement }: StudentPlace, snapshot: TurnSnapshot, context: TeacherContext, openQuestion: QuizQuestion | null): ResponsePackageGate {
  return {
    snapshot,
    roleTable,
    course: placement.course.scope,
    handed: [],
    referenceSolution: placement.exercise.referenceSolution,
    shownText: [placement.exercise.statement, placement.exercise.starterCode],
    quizOption: openQuestion ? { text: openQuestion.choices[openQuestion.correctIndex]!, index: openQuestion.correctIndex } : null,
    submissionStanding: context.submissionStanding,
  }
}

// The Quiz question the student is on: the one answered this turn, else the first of the
// module's questions not yet solved. Its correct option is screened on every gated reply.
export async function openQuizQuestion(turn: StudentPlace, seen: SeenWork): Promise<QuizQuestion | null> {
  const { studentId, placement, environment } = turn
  const quiz = placement.module.quiz
  const answered = seen.quizAnswer && quiz.find(item => item.id === seen.quizAnswer?.questionId)
  if (answered) return answered
  const rows = await environment.quizAnswers.forStudentModule(studentId, placement.module.id)
  const solved = new Set(rows.filter(row => row.correct || row.retry?.correct).map(row => row.questionId))
  return quiz.find(item => !solved.has(item.id)) ?? null
}

function turnSnapshot(
  { placement, standing, model }: StudentTurn,
  studentMessage: string,
  context: TeacherContext,
  seen: SeenWork,
): TurnSnapshot {
  return {
    moduleId: placement.module.id,
    exerciseId: placement.exercise.id,
    masteries: standing.masteries,
    unlockedModuleIds: standing.unlockedModuleIds,
    studentMessage,
    verifyShieldOn: model.verifyShieldOn,
    ruleSettings: model.ruleSettings ?? defaultRuleSettings,
    failedTest: failedTest(seen),
    wrongQuizAnswer: wrongQuizAnswer(seen),
    highestHintRung: highestHintRung(context.conversation),
    planTargets: {
      materials: placement.module.materials.length,
      exerciseIds: placement.module.exercises.map(exercise => exercise.id),
      questionIds: placement.module.quiz.map(question => question.id),
    },
    planInForce: context.plan !== null,
    supportSign: seen.supportSign !== undefined,
    planTriggers: context.plan?.triggers ?? [],
    moduleWeakSpot: weakSpotFor(context.learning.learningPattern, placement.module.id),
    approachAwaitingTry: context.plan?.approachAwaitingTry ?? false,
    studyStepModuleId: context.studySuggestion?.moduleId ?? null,
    briefFindings: context.learning.planningBrief?.findings.map(finding => ({ ...finding })) ?? [],
    briefRecords: [...(context.learning.planningBrief?.records ?? [])],
    researchFindings: context.researchFindings.findings.map(finding => ({ id: finding.id, record: finding.record, moduleId: finding.moduleId })),
  }
}

// The highest hint rung already approved in this module's conversation, 0 if
// none. The rung is read back from the move stored with each teacher message;
// only the teacher climbs the ladder, so other authors are not counted.
function highestHintRung(
  conversation: readonly { author: string, approvedMove: string | null }[],
): number {
  let highest = 0
  for (const message of conversation) {
    if (message.author !== 'teacher') continue
    const match = /^hint_level_(\d+)$/.exec(message.approvedMove ?? '')
    if (match) {
      const rung = Number(match[1])
      if (rung > highest) highest = rung
    }
  }
  return highest
}

function verifyShieldTrace(
  teacherMove: Move | null,
  verdict: Verdict | undefined,
  snapshot: TurnSnapshot,
): TurnTrace {
  return {
    active: false,
    verifyShieldOn: snapshot.verifyShieldOn,
    masteries: snapshot.masteries.map(item => ({ ...item })),
    unlockedModuleIds: [...snapshot.unlockedModuleIds],
    agents: [{
      agent: 'teacher',
      proposal: teacherMove ? moveKey(teacherMove) : null,
      scope: teacherMove ? proposedScope(teacherMove) : null,
      verdict: verdict ? {
        decision: verdict.decision,
        ruleId: verdict.ruleId,
        reasonCode: verdict.reasonCode,
      } : null,
    }],
  }
}

// The Teacher's tools for one turn, bound to this student's standing in this course: the model
// chooses only whether to call them, never whose mastery they read. The standing's masteries are
// the stored ones, read (and, for a module with no row yet, computed and saved) when the turn began.
function teacherTools(turn: StudentTurn): TurnTools {
  const { studentId, placement, standing, model } = turn
  const input = { studentId, course: placement.course, standing }
  const read = model.coLearner?.readMastery ?? readMastery
  return createAgentTools({
    masteryThreshold: placement.course.masteryThreshold,
    async readMastery() {
      return (await read(learningScope(turn), input)).modules
    },
  })
}

// The Teacher's words, buffered whole: nothing reaches the student before the VerifyShield rules
// the Response package. A move label the model put before them is cut first, so a harmless label
// does not cost the student the answer. Null when no words are left.
async function renderText(deltas: AsyncIterable<string>, call: string): Promise<string | null> {
  let text = ''
  try {
    for await (const delta of deltas) text += delta
  }
  catch (cause) {
    logModelFailure(call, cause)
    return null
  }
  const words = stripMoveLabel(text)
  return words.trim().length > 0 ? words : null
}

// Searches the Extra Materials for a Find. Any passage above the threshold is answered from: the
// ones adaptive research's assessment supports, or else the best that cleared it. A search that cannot
// be made or finished is a failed search.
async function researchExtraMaterials(turn: TeachingTurn, context: TeacherContext, query: string): Promise<TurnResearch> {
  const { placement, environment, model: { agents } } = turn
  const failed: TurnResearch = { classification: 'needs_reading', rounds: [], passages: [], searchFailed: true }
  const search = environment.passageSearch
  if (!search) return failed
  const config = { ...defaultResearchConfig, ...environment.retrieval }
  const moduleIds = context.roadmap.filter(module => module.state !== 'closed').map(module => module.id)
  const adaptive: AdaptiveResearchOptions | undefined = environment.agenticResearch ? {
    moduleIds,
    modules: placement.course.studyModules.filter(module => moduleIds.includes(module.id)).map(module => ({
      id: module.id, title: nameOfModule(placement.course, module.id), text: materialsText(module.materials),
    })),
    learning: context.learning.learningPattern.weakSpots.map(spot => ({ moduleId: spot.moduleId, unresolved: spot.count })),
    assess: agents.assessResearch ?? (async () => null),
    limits: environment.agenticResearch.limits,
  } : undefined
  try {
    const result = await researchOperation(
      { courseId: placement.course.id, moduleName: nameOfModule(placement.course, placement.module.id) },
      query,
      context.conversation,
      search,
      config,
      agents.rewriteQuery,
      adaptive,
    )
    const { cleared = [], ...found } = result
    const stopped = found.adaptive?.stopReason
    if (stopped === 'failed' || stopped === 'timeout' || stopped === 'invalid') return { ...found, passages: [], moduleContents: [], searchFailed: true }
    return found.passages.length ? found : { ...found, passages: cleared }
  }
  catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause))
    return cause instanceof ResearchSearchFailed ? { ...failed, rounds: cause.rounds } : failed
  }
}

// The passage the reading suggestion names: the one the Teacher picks, or the highest-scoring one
// when it picks none or its choice cannot be used.
async function readingFor(agents: Agents, context: TeacherContext, passages: TurnResearch['passages'], reply: string): Promise<TurnResearch['passages'][number]> {
  const best = passages.reduce((top, passage) => passage.score > top.score ? passage : top)
  if (!agents.teacher.suggestReading) return best
  try {
    const picked = await agents.teacher.suggestReading(context, reply)
    return passages.find(passage => passage.id === picked?.passageId) ?? best
  }
  catch (cause) {
    logModelFailure('teacher reading suggestion', cause)
    return best
  }
}

function settleCall<T>(work: Promise<T>): Promise<PromiseSettledResult<T>> {
  return work.then(
    value => ({ status: 'fulfilled', value }),
    (reason: unknown) => ({ status: 'rejected', reason }),
  )
}

// A failed call to the provider used to be swallowed whole, so a wrong model
// name or an unsupported request shape reached the student as "could not
// answer" and left no trace anywhere. The student still sees only the
// fallback; the server log says why.
function logModelFailure(what: string, cause: unknown): void {
  const message = cause instanceof Error ? cause.message : String(cause)
  console.error(`Language model failed (${what}): ${message}`)
}
