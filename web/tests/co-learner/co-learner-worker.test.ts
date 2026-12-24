import { createClient } from '@supabase/supabase-js'
import { afterEach, expect, it, vi } from 'vitest'
import { createCoLearner, type LearningEvent } from '../../server/co-learner'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryEvidenceStore, createMemoryMasteryStore, masteryFromEvidence } from '../../server/student-model'
import { pythonCourse } from '../../server/course'
import { createMemoryTurnEnvironment } from '../../server/turn/memory-turn-environment'
import { createProductionTurn } from '../../server/turn/production-turn'
import { processLearningEvents } from '../../server/turn/process-learning-events'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const moduleId = 'getting_started'

afterEach(() => {
  vi.unstubAllGlobals()
})

// The worker used to hard-code the VerifyShield on, so its decisions misreported a switched-off shield.
it('reads the administrator\'s VerifyShield switch for the worker, as for the turn route', async () => {
  let enabled = false
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input)
    return Response.json(url.includes('verify_shield_settings') ? [{ enabled }] : [])
  }))
  const connection = { url: 'http://supabase.test', secretKey: 'secret' }
  const { modelFor } = createProductionTurn({
    connection,
    reader: createClient(connection.url, connection.secretKey),
    model: { provider: 'real', apiKey: 'key', baseUrl: 'https://api.deepseek.com', modelName: 'deepseek-flash' },
    production: true,
    verifyShield: undefined,
    sandbox: { functionName: '', region: '', image: '' },
    deferAfterReply() {},
  })

  expect((await modelFor(studentId)).verifyShieldOn).toBe(false)
  enabled = true
  expect((await modelFor(studentId)).verifyShieldOn).toBe(true)
})

it('records the switch and the stored mastery on the decision of a Learning event', async () => {
  const submissions = createMemorySubmissionStore()
  const failed = await submissions.record({
    studentId, moduleId, exerciseId: 'say_hello', code: 'print(name)', outcome: 'failed', message: null,
    results: [{ name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }],
  })
  const evidence = createMemoryEvidenceStore()
  await evidence.append({ studentId, moduleId, exerciseId: 'say_hello', testsPassed: 0, testsTotal: 1 })
  // The stored copy is what the student is shown, so it is set apart from what the ledger gives.
  const mastery = createMemoryMasteryStore()
  await mastery.save(studentId, masteryFromEvidence(pythonCourse, []).map(row => ({ ...row, mastery: 0.42 })))
  const decisions = createMemoryDecisionLogStore()
  const environment = createMemoryTurnEnvironment({
    conversations: createMemoryConversationStore({ [studentId]: 'An' }), submissions, evidence, mastery, decisions,
  })
  const coLearner = createCoLearner({
    analysisRuns: environment.analysisRuns,
    submissions,
    analyse: async ({ evidenceRef }) => ({
      output: { mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The greeting omits the opening words.', confidence: 'high' }], pattern: 'new', suggestedFocus: 'concept' },
      tokens: { input: 10, output: 5 },
    }),
  })
  const event: LearningEvent = {
    id: crypto.randomUUID(), kind: 'evidence', studentId, courseId: environment.courseId, moduleId, exerciseId: 'say_hello',
    evidenceRef: failed.id, turnId: crypto.randomUUID(), stateVersion: null, schemaVersion: 1, createdAt: new Date().toISOString(),
  }

  const result = await processLearningEvents([{ messageId: 'm1', body: event }], {
    environment, modelFor: async () => ({ agents: null, coLearner, verifyShieldOn: false }),
  })

  expect(result).toEqual({ failed: [] })
  const [decision] = await decisions.list()
  expect(decision).toMatchObject({ agent: 'co_learner', verifyShieldOn: false })
  expect(decision!.masteries.find(row => row.moduleId === moduleId)?.mastery).toBe(0.42)
})
