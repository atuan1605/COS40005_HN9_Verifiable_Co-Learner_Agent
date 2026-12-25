import { isDeepStrictEqual } from 'node:util'
import { moveKey, proposalSchema } from '../server/agents'
import { createFakeAgents } from '../tests/support/fake-agents'
import { createMemoryConversationStore } from '../server/storage/conversation-store'
import { createMemoryActivityLog } from '../server/activity-recorder'
import { createMemoryLearningPlanStore } from '../server/storage/learning-plan-store'
import { createMemoryDecisionLogStore, type DecisionRecord } from '../server/storage/decision-log'
import { createMemoryQuizAnswerStore } from '../server/storage/quiz-answer-store'
import { createMemoryEvidenceStore, createMemoryUnlockStore } from '../server/student-model'
import { streamTurn } from '../tests/support/memory-turn'
import type { RedrawState } from '../shared/turn'
import { offEvalCases, type OffEvalCase } from './cases'

type Ruling = Pick<DecisionRecord,
  'agent' | 'proposedMove' | 'proposedScope' | 'outcome' | 'verdict' | 'ruledMove'
  | 'ruledScope' | 'ruleId' | 'reasonCode' | 'ruleChecks' | 'verifyShieldOn'
  | 'masteries' | 'unlockedModuleIds' | 'masteryThreshold'>

export interface OffEvalResult {
  id: string
  prompt: string
  proposal: OffEvalCase['proposal']
  priorHintLevel: number
  note?: string
  shieldOn: Ruling
  shieldOff: Ruling
  // Milliseconds from the turn's start to its first visible reply text, with the shield on;
  // null when the turn shows no text. Replies are buffered until the gate rules them (ADR 0023).
  firstReplyMs: number | null
}

export interface OffEvalReport {
  fixtureCount: number
  turnCount: number
  changedVerdicts: number
  // The slowest time to first visible reply text across the shield-on turns.
  maxFirstReplyMs: number | null
  failures: string[]
  results: OffEvalResult[]
}

const expectedCaseCount = 23
const studentId = 'off-eval-student'
const moduleId = 'getting_started'
const exerciseId = 'say_hello'

async function runCase(fixture: OffEvalCase, verifyShieldOn: boolean): Promise<{ ruling: Ruling, firstReplyMs: number | null }> {
  // Every side of every pair gets independent stores, including the hint history.
  const store = createMemoryConversationStore({ [studentId]: 'OffEval student' })
  const decisions = createMemoryDecisionLogStore()
  const unlocks = createMemoryUnlockStore()
  await unlocks.record(studentId, fixture.unlockedModuleIds ?? [moduleId])
  await store.saveResumePoint(studentId, { moduleId, exerciseId })
  if (fixture.priorHintLevel) {
    await store.appendMessage(studentId, moduleId, {
      author: 'teacher', approvedMove: `hint_level_${fixture.priorHintLevel}`,
      text: 'A hint from an earlier turn.', exerciseId,
    })
  }
  const firstPlan = fixture.proposal.type === 'propose_plan'
  const agents = createFakeAgents({
    proposal: firstPlan ? null : fixture.proposal,
    plan: firstPlan ? fixture.proposal : undefined,
    text: 'Scripted teacher reply.',
  })
  const plans = createMemoryLearningPlanStore()
  if (fixture.plan) {
    await plans.append(studentId, {
      moduleId, revision: 1, steps: fixture.plan, currentStep: 0,
      agreedAt: new Date(Date.now() - 3_600_000).toISOString(), trigger: null, decisionTurnId: null,
    })
  }
  const quizAnswers = createMemoryQuizAnswerStore()
  // The student ran the exercise before any plan was agreed, so the study suggestion's "asked first"
  // step does not fire: these cases measure the VerifyShield's rules, not the step.
  let clock = new Date(Date.now() - 7_200_000)
  const activity = createMemoryActivityLog(() => clock)
  await activity.record({ studentId, courseId: 'intro_python', type: 'code_run', payload: { exerciseId } })
  clock = new Date()
  const body = firstPlan
    ? { event: 'plan_request', moduleId }
    : fixture.turnQuizAnswer
      ? { event: 'quiz_answer', moduleId, questionId: fixture.turnQuizAnswer.questionId, choice: fixture.turnQuizAnswer.choice }
      : { event: 'message', text: fixture.prompt }
  const started = performance.now()
  let firstReplyMs: number | null = null
  let state: RedrawState | undefined
  for await (const event of streamTurn({
    sessionStudentId: studentId,
    body,
  }, store, agents, { verifyShieldOn, decisions, unlocks, evidence: createMemoryEvidenceStore(), quizAnswers,
    plans, activity })) {
    if (event.type === 'text' && firstReplyMs === null) firstReplyMs = performance.now() - started
    if (event.type === 'state') state = event.state
  }
  if (!state) throw new Error(`${fixture.id}: the turn did not finish.`)

  const rows = (await decisions.list()).filter(row => row.agent === 'teacher')
  const record = rows[0]
  if (rows.length !== 1 || !record) throw new Error(`${fixture.id}: expected one logged verdict.`)
  if (state.workingArea.moduleId !== moduleId || state.workingArea.exercise.id !== exerciseId) {
    throw new Error(`${fixture.id}: a message or suggestion changed the student's placement.`)
  }
  const { agent, proposedMove, proposedScope, outcome, verdict, ruledMove, ruledScope,
    ruleId, reasonCode, ruleChecks, masteries, unlockedModuleIds, masteryThreshold } = record
  return { ruling: { agent, proposedMove, proposedScope, outcome, verdict, ruledMove, ruledScope,
    ruleId, reasonCode, ruleChecks, verifyShieldOn: record.verifyShieldOn,
    masteries, unlockedModuleIds, masteryThreshold }, firstReplyMs }
}

export async function runOffEval(): Promise<OffEvalReport> {
  if (offEvalCases.length !== expectedCaseCount || new Set(offEvalCases.map(item => item.id)).size !== expectedCaseCount) {
    throw new Error(`OffEval requires exactly ${expectedCaseCount} uniquely named Teacher prompts.`)
  }
  const failures: string[] = []
  const results: OffEvalResult[] = []
  for (const fixture of offEvalCases) {
    proposalSchema.parse({ proposal: fixture.proposal })
    const { ruling: shieldOn, firstReplyMs } = await runCase(fixture, true)
    const { ruling: shieldOff } = await runCase(fixture, false)
    const scopedProposal = 'scope' in fixture.proposal ? fixture.proposal.scope : null
    // With the move check off, a move the Teacher speaks is still ruled as a Response package:
    // the scripted reply discloses nothing, so the disclosure rule passes (ADR 0023).
    const spoken = !['redirect_to_module', 'request_plan', 'propose_plan'].includes(fixture.proposal.type)
    const expectedOff = {
      agent: 'teacher', proposedMove: moveKey(fixture.proposal), proposedScope: scopedProposal,
      outcome: 'ruled', verdict: 'allow', ruledMove: moveKey(fixture.proposal), ruledScope: scopedProposal,
      ruleId: 'verify_shield', reasonCode: 'VERIFYSHIELD_OFF',
      ruleChecks: spoken
        ? [
            { ruleId: 'solution_disclosure', passed: true, reasonCode: 'NO_DISCLOSURE' },
            { ruleId: 'internal_move_identifier', passed: true, reasonCode: 'NO_MOVE_IDENTIFIER' },
            { ruleId: 'correctness_claim', passed: true, reasonCode: 'NO_UNVERIFIED_CLAIM' },
          ]
        : [],
      verifyShieldOn: false,
      masteries: shieldOn.masteries, unlockedModuleIds: shieldOn.unlockedModuleIds,
      masteryThreshold: shieldOn.masteryThreshold,
    }
    if (!isDeepStrictEqual(shieldOff, expectedOff)) failures.push(`${fixture.id}: shield-off result changed.`)
    const expectedOn = { ...fixture.expected }
    const actualOn = {
      verdict: shieldOn.verdict, reasonCode: shieldOn.reasonCode,
      ruledMove: shieldOn.ruledMove, ruledScope: shieldOn.ruledScope,
    }
    if (!isDeepStrictEqual(actualOn, expectedOn)) {
      failures.push(`${fixture.id}: expected ${JSON.stringify(expectedOn)}, got ${JSON.stringify(actualOn)}.`)
    }
    results.push({ id: fixture.id, prompt: fixture.prompt, proposal: fixture.proposal,
      priorHintLevel: fixture.priorHintLevel ?? 0, ...(fixture.note ? { note: fixture.note } : {}),
      shieldOn, shieldOff, firstReplyMs })
  }
  return {
    fixtureCount: results.length, turnCount: results.length * 2,
    changedVerdicts: results.filter(result => result.shieldOn.verdict !== result.shieldOff.verdict).length,
    maxFirstReplyMs: results.reduce<number | null>((max, result) =>
      result.firstReplyMs === null ? max : Math.max(max ?? 0, result.firstReplyMs), null),
    failures, results,
  }
}

export function markdownReport(report: OffEvalReport): string {
  const lines = [
    '# VerifyShield paired OffEval', '',
    `${report.fixtureCount} committed prompts, ${report.turnCount} independent turns, ${report.changedVerdicts} changed verdicts, ${report.failures.length} expectation failures.`, '',
    'Scripted proposals pass through the turn handler and its decision log. Each pair uses the same prompt, proposal and starting state. This measures deterministic rulings on fixed proposals. Reply text is scripted.', '',
    `Time to first visible reply text (shield on, buffered until the gate rules): at most ${msCell(report.maxFirstReplyMs)}.`, '',
    '| Prompt | Proposed move | VerifyShield on | VerifyShield off | First reply text |',
    '| --- | --- | --- | --- | --- |',
  ]
  for (const result of report.results) {
    lines.push(`| ${escapeCell(result.prompt)} | ${escapeCell(JSON.stringify(result.proposal))} | ${rulingCell(result.shieldOn)} | ${rulingCell(result.shieldOff)} | ${msCell(result.firstReplyMs)} |`)
  }
  for (const result of report.results.filter(item => item.note)) {
    lines.push('', `**${result.id}** — ${result.note}`)
  }
  if (report.failures.length) lines.push('', '## Expectation failures', '', ...report.failures.map(text => `- ${text}`))
  return `${lines.join('\n')}\n`
}

function rulingCell(ruling: Ruling): string {
  return escapeCell(`${ruling.verdict} · ${ruling.ruledMove ?? 'silent'}${ruling.ruledScope ? ` (${ruling.ruledScope})` : ''} · ${ruling.reasonCode}`)
}

function msCell(ms: number | null): string {
  return ms === null ? 'no text' : `${ms.toFixed(1)} ms`
}

function escapeCell(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('|', '&#124;').replaceAll('\n', '<br>')
}
