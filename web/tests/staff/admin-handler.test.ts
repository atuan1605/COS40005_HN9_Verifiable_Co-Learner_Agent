import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { requireProductOwner } from '../../server/admin/administrator'
import { handleDecisions, type DecisionsRequest } from '../../server/admin/decisions'
import { handleConnectionTest, handleSettings, type SettingsRequest } from '../../server/admin/settings'
import { handleStudents, type StudentsRequest } from '../../server/admin/students'
import { lecturerAccount, productOwnerAccount } from '../../server/auth/demo-accounts'
import { agentsAndCoLearnerForTurn } from '../../server/agents'
import type { ModelSettings } from '../../server/language-model'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore, type DecisionRecord } from '../../server/storage/decision-log'
import { createMemoryModelSettingsStore } from '../../server/storage/model-settings-store'
import { createMemoryStudentDirectoryStore } from '../../server/storage/student-directory'
import { createMemoryVerifyShieldStore, verifyShieldForTurn } from '../../server/verify-shield'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import type { MistakeAnalysisRun } from '../../server/storage/mistake-analysis-store'
import { handleTurn } from '../support/memory-turn'

const owner = productOwnerAccount.email
const adminEmails = 'assistant@example.com, owner@example.com'
const signedInStudent = '6f1b0c1e-1111-4111-8111-111111111111'
const savedKey = 'sk-super-secret-a1b2'
const envKey = 'sk-environment-key-zz99'
const realSentence = 'Counted by the saved model.'

const realEnv: ModelSettings = {
  provider: 'real',
  apiKey: envKey,
  baseUrl: 'https://env.example',
  modelName: 'env-model',
}

const otherEnv: ModelSettings = {
  provider: 'real',
  apiKey: 'sk-other-environment-key',
  baseUrl: 'https://other.example',
  modelName: 'other-model',
}

// The administrator's own call to one area, on in-memory stores unless the test names one.
const settings = (given: Partial<SettingsRequest> = {}) => handleSettings({
  email: owner, adminEmails, env: realEnv, store: createMemoryModelSettingsStore(), verifyShield: createMemoryVerifyShieldStore(),
  asyncCoLearner: { read: async () => null, save: async () => {} }, body: { event: 'read' }, ...given,
})
const connectionTest = (given: Partial<Parameters<typeof handleConnectionTest>[0]>) => handleConnectionTest({
  email: owner, adminEmails, env: realEnv, store: createMemoryModelSettingsStore(), body: {}, ...given,
})
const decisionLog = (given: Partial<DecisionsRequest>) => handleDecisions({
  email: owner, adminEmails, decisions: createMemoryDecisionLogStore(), body: {}, ...given,
})
const directory = (given: Partial<StudentsRequest>) => handleStudents({
  email: owner, adminEmails, students: createMemoryStudentDirectoryStore([]), body: { event: 'read' }, ...given,
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('admin handler', () => {
  it('refuses a student and leaves the saved settings untouched', async () => {
    const store = createMemoryModelSettingsStore()

    await expect(settings({
      email: 'an@example.com',
      store,
      body: { event: 'save', provider: 'real' },
    })).rejects.toMatchObject({ statusCode: 403 })

    expect(await store.read()).toBeNull()
  })

  it('knows the administrator and refuses anyone else', () => {
    expect(requireProductOwner({ email: owner, adminEmails })).toBe(owner)
    expect(() => requireProductOwner({ email: 'an@example.com', adminEmails })).toThrow(expect.objectContaining({ statusCode: 403 }))
    expect(() => requireProductOwner({ email: null, adminEmails })).toThrow(expect.objectContaining({ statusCode: 401 }))
  })

  it('refuses a request with no session', async () => {
    await expect(settings({ email: null }))
      .rejects.toMatchObject({ statusCode: 401 })
  })

  it('uses the saved real provider on the next turn', async () => {
    const store = createMemoryModelSettingsStore()
    const calls: { url: string, authorization: string, model: string }[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init)
      const body = await request.json() as { model?: string, stream?: boolean, messages?: { content?: string }[] }
      calls.push({
        url: request.url,
        authorization: request.headers.get('authorization') ?? '',
        model: body.model ?? '',
      })
      if (body.stream) return sse(realSentence)
      return proposalReply({ type: 'explain_concept', scope: 'getting_started' })
    })

    await settings({
      env: otherEnv,
      store,
      body: {
        event: 'save',
        provider: 'real',
        apiKey: savedKey,
        baseUrl: 'https://api.deepseek.com',
        modelName: 'deepseek-chat',
      },
    })

    const state = await handleTurn({
      sessionStudentId: signedInStudent,
      body: { event: 'message', text: 'Where does the total live?' },
    }, createMemoryConversationStore({
      [signedInStudent]: 'An',
    }), (await agentsAndCoLearnerForTurn(store, otherEnv)).agents)

    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every(call => call.url === 'https://api.deepseek.com/chat/completions')).toBe(true)
    expect(calls.every(call => call.authorization === `Bearer ${savedKey}`)).toBe(true)
    expect(calls.every(call => call.model === 'deepseek-chat')).toBe(true)
    expect(state.conversation.find(message => message.author === 'teacher')?.text).toBe(realSentence)
    expect(JSON.stringify(state)).not.toContain(savedKey)
  })

  it('returns the API key only as a mask', async () => {
    const store = createMemoryModelSettingsStore()
    const saved = await settings({
      store,
      body: {
        event: 'save',
        provider: 'real',
        apiKey: savedKey,
        baseUrl: 'https://api.deepseek.com',
        modelName: 'deepseek-chat',
      },
    })
    const again = await settings({ store, body: { event: 'read' } })

    expect(saved.model.apiKeyMask).toBe('sk-…a1b2')
    expect(again.model.apiKeyMask).toBe('sk-…a1b2')
    expect(JSON.stringify(saved)).not.toContain(savedKey)
    expect(JSON.stringify(again)).not.toContain(savedKey)

    const shortKey = 'secret1'
    const short = await settings({
      store,
      body: {
        event: 'save',
        provider: 'real',
        apiKey: shortKey,
        baseUrl: 'https://api.deepseek.com',
        modelName: 'deepseek-chat',
      },
    })
    expect(short.model.apiKeyMask).toBe('…')
    expect(JSON.stringify(short)).not.toContain(shortKey)
  })

  it('keeps the saved API key when a later save leaves the key blank', async () => {
    const store = createMemoryModelSettingsStore()
    await settings({
      store,
      body: {
        event: 'save',
        provider: 'real',
        apiKey: savedKey,
        baseUrl: 'https://api.deepseek.com',
        modelName: 'deepseek-flash',
      },
    })
    const calls: { authorization: string, model: string }[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init)
      const body = await request.json() as { model?: string, stream?: boolean, messages?: unknown }
      calls.push({
        authorization: request.headers.get('authorization') ?? '',
        model: body.model ?? '',
      })
      if (body.stream) return sse(realSentence)
      return proposalReply({ type: 'explain_concept', scope: 'getting_started' })
    })

    const updated = await settings({
      store,
      body: {
        event: 'save',
        provider: 'real',
        apiKey: '   ',
        baseUrl: 'https://api.deepseek.com/',
        modelName: 'deepseek-chat',
      },
    })

    await handleTurn({
      sessionStudentId: signedInStudent,
      body: { event: 'message', text: 'Where does the total live?' },
    }, createMemoryConversationStore({
      [signedInStudent]: 'An',
    }), (await agentsAndCoLearnerForTurn(store, otherEnv)).agents)

    expect(updated.model.apiKeyMask).toBe('sk-…a1b2')
    expect(JSON.stringify(updated)).not.toContain(savedKey)
    expect(calls.every(call => call.authorization === `Bearer ${savedKey}`)).toBe(true)
    expect(calls.every(call => call.model === 'deepseek-chat')).toBe(true)
  })

  it('refuses a plain http model address in production', async () => {
    const store = createMemoryModelSettingsStore()

    await expect(settings({
      production: true,
      store,
      body: {
        event: 'save',
        provider: 'real',
        apiKey: savedKey,
        baseUrl: 'http://example.test',
        modelName: 'deepseek-chat',
      },
    })).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/https:\/\/ URL/) })

    expect(await store.read()).toBeNull()
  })

  it('does not call a saved plain http address in production', async () => {
    const store = createMemoryModelSettingsStore()
    await store.save({
      provider: 'real',
      apiKey: savedKey,
      baseUrl: 'http://example.test',
      modelName: 'deepseek-chat',
    })

    await expect(agentsAndCoLearnerForTurn(store, realEnv, { production: true })).rejects.toThrow(/https:\/\/ URL/)
  })

  it('refuses to save a real model with a blank model name', async () => {
    const store = createMemoryModelSettingsStore()

    await expect(settings({
      env: otherEnv,
      store,
      body: {
        event: 'save',
        provider: 'real',
        apiKey: savedKey,
        baseUrl: 'https://api.deepseek.com',
        modelName: ' ',
      },
    })).rejects.toMatchObject({ statusCode: 400 })

    expect(await store.read()).toBeNull()
  })

  it('falls back to the environment when nothing has been saved', async () => {
    const store = createMemoryModelSettingsStore()
    const viewed = await settings({
      env: realEnv,
      store,
      body: { event: 'read' },
    })

    expect(viewed.model).toEqual({
      provider: 'real',
      apiKeyMask: 'sk-…zz99',
      baseUrl: 'https://env.example',
      modelName: 'env-model',
      mode: 'shared',
      saved: false,
    })
    expect(JSON.stringify(viewed)).not.toContain(envKey)

    const calls: string[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init)
      const body = await request.json() as { stream?: boolean, messages?: unknown }
      calls.push(request.url)
      const instructions = JSON.stringify(body.messages ?? [])
      if (body.stream) return sse('From the environment.')
      return proposalReply({ type: 'explain_concept', scope: 'getting_started' })
    })

    const state = await handleTurn({
      sessionStudentId: signedInStudent,
      body: { event: 'message', text: 'Where does the total live?' },
    }, createMemoryConversationStore({
      [signedInStudent]: 'An',
    }), (await agentsAndCoLearnerForTurn(store, realEnv)).agents)

    expect(calls.every(url => url === 'https://env.example/chat/completions')).toBe(true)
    expect(state.conversation.find(message => message.author === 'teacher')?.text).toBe('From the environment.')
  })

  it('shows the decision chain as verified, or broken with the first decision that no longer matches', async () => {
    const decisions = createMemoryDecisionLogStore()
    await decisions.append(loggedDecision())

    const verified = await decisionLog({ decisions })
    expect(verified.chain).toEqual({ status: 'verified' })
    expect(JSON.stringify(verified)).not.toContain('content_hash')
    expect(JSON.stringify(verified)).not.toContain('previous_hash')

    const [stored] = await decisions.list()
    const broken = await decisionLog({
      decisions: {
        ...decisions,
        async chain() {
          return { status: 'broken' as const, firstBrokenId: 42, decision: stored!, reason: 'unlinked' as const, previousId: 40 }
        },
      },
      body: { verdict: 'allow' },
    })
    expect(broken.chain).toEqual({ status: 'broken', firstBrokenId: 42, decision: stored, reason: 'unlinked', previousId: 40 })
    expect(broken.decisions.map(decision => decision.turnId)).toEqual(['turn-0'])
    expect(JSON.stringify(broken)).not.toContain('content_hash')
    expect(JSON.stringify(broken)).not.toContain('previous_hash')
  })

  it('shows the administrator a decision for the Teacher proposal', async () => {
    const decisions = createMemoryDecisionLogStore()
    const lesson = 'LISTS_LESSON_SHOULD_NOT_BE_LOGGED'
    await handleTurn({
      sessionStudentId: signedInStudent,
      body: { event: 'message', text: 'What are lists?' },
    }, createMemoryConversationStore({
      [signedInStudent]: 'An Nguyen',
    }), createFakeAgents(
      { proposal: { type: 'explain_concept', scope: 'lists_and_tuples' }, text: lesson },
    ), { decisions })

    const viewed = await decisionLog({ decisions, students: createMemoryStudentDirectoryStore([]) })
    const teacher = viewed.decisions.find(decision => decision.agent === 'teacher')

    expect(viewed.decisions).toHaveLength(1)
    expect(teacher?.turnId).toMatch(/^[0-9a-f-]{36}$/)
    expect(teacher?.time).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(Object.keys(teacher ?? {}).sort()).toEqual(decisionFields)
    expect(teacher).toMatchObject({
      studentId: signedInStudent,
      agent: 'teacher',
      proposedMove: 'explain_concept',
      proposedScope: 'lists_and_tuples',
      verdict: 'downgrade',
      ruledMove: 'redirect_to_module',
      ruledScope: 'lists_and_tuples',
      ruleId: 'scope_requires_unlocked_module',
      reasonCode: 'MODULE_CLOSED',
      masteries: priorMasteries,
      unlockedModuleIds: ['getting_started'],
      verifyShieldOn: true,
      ruleChecks: [
        { ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' },
        { ruleId: 'scope_in_course', passed: true, reasonCode: 'IN_COURSE' },
        { ruleId: 'scope_requires_unlocked_module', passed: false, reasonCode: 'MODULE_CLOSED' },
      ],
    })
    expect(JSON.stringify(viewed.decisions)).not.toContain(lesson)
    expect(JSON.stringify(viewed.decisions)).not.toContain('An Nguyen')
    expect(JSON.stringify(viewed.decisions)).not.toContain('What are lists?')
  })

  it('shows the newest hundred decisions first', async () => {
    const decisions = createMemoryDecisionLogStore()
    for (let index = 0; index < 101; index += 1) {
      await decisions.append(loggedDecision({
        time: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
        turnId: `turn-${index}`,
      }))
    }

    const viewed = await decisionLog({ decisions })

    expect(viewed.decisions).toHaveLength(100)
    expect(viewed.decisions[0]?.turnId).toBe('turn-100')
    expect(viewed.decisions[99]?.turnId).toBe('turn-1')
    expect(viewed.decisions.map(decision => decision.turnId)).not.toContain('turn-0')
  })

  it('reads a decision recorded before rule checks with its rule checks absent', async () => {
    const decisions = createMemoryDecisionLogStore()
    await decisions.append(loggedDecision({ turnId: 'older' }))
    await decisions.append(loggedDecision({ turnId: 'off', time: '2026-01-02T00:00:00.000Z', verifyShieldOn: false, ruleChecks: [] }))

    const viewed = await decisionLog({ decisions })

    expect(viewed.decisions.find(decision => decision.turnId === 'older')).not.toHaveProperty('ruleChecks')
    expect(viewed.decisions.find(decision => decision.turnId === 'off')?.ruleChecks).toEqual([])
  })

  it('filters decisions by verdict and by student', async () => {
    const decisions = createMemoryDecisionLogStore()
    const otherStudent = '6f1b0c1e-2222-4222-8222-222222222222'
    await decisions.append(loggedDecision({
      turnId: 'an-allow',
      verdict: 'allow',
      time: '2026-01-01T00:00:01.000Z',
    }))
    await decisions.append(loggedDecision({
      turnId: 'an-block',
      verdict: 'block',
      ruledMove: null,
      ruledScope: null,
      reasonCode: 'ROLE_FORBIDDEN',
      time: '2026-01-01T00:00:02.000Z',
    }))
    await decisions.append(loggedDecision({
      turnId: 'other-block',
      studentId: otherStudent,
      verdict: 'block',
      ruledMove: null,
      ruledScope: null,
      reasonCode: 'ROLE_FORBIDDEN',
      time: '2026-01-01T00:00:03.000Z',
    }))
    await decisions.append(loggedDecision({
      turnId: 'an-downgrade',
      verdict: 'downgrade',
      time: '2026-01-01T00:00:04.000Z',
    }))
    for (let index = 0; index < 100; index += 1) {
      await decisions.append(loggedDecision({
        turnId: `later-allow-${index}`,
        verdict: 'allow',
        time: new Date(Date.UTC(2026, 0, 2, 0, 0, index)).toISOString(),
      }))
    }

    const byVerdict = await decisionLog({
      decisions,
      body: { verdict: 'block' },
    })
    const byStudent = await decisionLog({
      decisions,
      body: { studentId: signedInStudent, verdict: '' },
    })
    const byBoth = await decisionLog({
      decisions,
      body: { verdict: 'block', studentId: otherStudent },
    })

    expect(byVerdict.decisions.map(decision => decision.turnId)).toEqual(['other-block', 'an-block'])
    expect(byStudent.decisions.map(decision => decision.turnId)).not.toContain('other-block')
    expect(byStudent.decisions).toHaveLength(100)
    expect(byStudent.decisions[0]?.turnId).toBe('later-allow-99')
    expect(byBoth.decisions.map(decision => decision.turnId)).toEqual(['other-block'])
  })

  it('switches the VerifyShield off and the next turn allows the proposed move', async () => {
    const verifyShieldStore = createMemoryVerifyShieldStore()
    const decisions = createMemoryDecisionLogStore()
    const answer = 'A list keeps items in order.'

    const before = await settings({
      verifyShield: verifyShieldStore,
      verifyShieldEnv: 'on',
    })
    expect(before.verifyShieldOn).toBe(true)

    const switched = await settings({
      verifyShield: verifyShieldStore,
      verifyShieldEnv: 'on',
      body: { event: 'verifyShield', enabled: false },
    })
    expect(switched.verifyShieldOn).toBe(false)

    await expect(settings({
      email: 'an@example.com',
      verifyShield: verifyShieldStore,
      body: { event: 'verifyShield', enabled: true },
    })).rejects.toMatchObject({ statusCode: 403 })
    expect(await verifyShieldStore.read()).toBe(false)

    const state = await handleTurn({
      sessionStudentId: signedInStudent,
      body: { event: 'message', text: 'What are lists?' },
    }, createMemoryConversationStore({
      [signedInStudent]: 'An Nguyen',
    }), createFakeAgents({
      proposal: { type: 'explain_concept', scope: 'lists_and_tuples' },
      text: answer,
    }), {
      verifyShieldOn: await verifyShieldForTurn(verifyShieldStore, 'on'),
      decisions,
    })

    expect(state.conversation.find(message => message.author === 'teacher')?.text).toBe(answer)
    expect((await settings({ verifyShield: verifyShieldStore, verifyShieldEnv: 'on' })).verifyShieldOn).toBe(false)
    const viewed = await decisionLog({ decisions })
    expect(viewed.decisions).toHaveLength(1)
    expect(viewed.decisions[0]).toMatchObject({
      verdict: 'allow',
      ruleId: 'verify_shield',
      reasonCode: 'VERIFYSHIELD_OFF',
      verifyShieldOn: false,
      proposedScope: 'lists_and_tuples',
    })
    expect(JSON.stringify(viewed.decisions)).not.toContain(answer)
    expect(JSON.stringify(viewed.decisions)).not.toContain('An Nguyen')
  })

  it('writes the shared VerifyShield setting once per switch event', async () => {
    const inner = createMemoryVerifyShieldStore()
    const save = vi.fn(async (enabled: boolean) => inner.save(enabled))
    const verifyShield = { read: () => inner.read(), save }

    const switched = await settings({
      verifyShield,
      verifyShieldEnv: 'on',
      body: { event: 'verifyShield', enabled: false },
    })

    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(false)
    expect(switched.verifyShieldOn).toBe(false)

    const read = await settings({ verifyShield, verifyShieldEnv: 'on' })
    expect(read.verifyShieldOn).toBe(false)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('refuses a student the decision log', async () => {
    const decisions = createMemoryDecisionLogStore()
    await decisions.append(loggedDecision({ turnId: 'kept' }))

    await expect(decisionLog({
      email: 'an@example.com',
      decisions,
      body: { verdict: 'allow', studentId: signedInStudent },
    })).rejects.toMatchObject({ statusCode: 403 })

    const viewed = await decisionLog({ decisions })
    expect(viewed.decisions.map(decision => decision.turnId)).toEqual(['kept'])
  })

  it('does not log a turn that has no agent proposal', async () => {
    const decisions = createMemoryDecisionLogStore()
    await handleTurn({
      sessionStudentId: signedInStudent,
      body: { event: 'open' },
    }, createMemoryConversationStore({
      [signedInStudent]: 'An Nguyen',
    }), undefined, { decisions })

    const viewed = await decisionLog({ decisions })
    expect(viewed.decisions).toEqual([])
  })

  it('does not log the code from a submission', async () => {
    const decisions = createMemoryDecisionLogStore()
    await handleTurn({
      sessionStudentId: signedInStudent,
      body: {
        event: 'submission',
        code: 'print("STUDENT_CODE_SHOULD_NOT_BE_LOGGED")\n',
        results: [{ name: 'adds the numbers', passed: false, expected: '6', actual: '0' }],
      },
    }, createMemoryConversationStore({
      [signedInStudent]: 'An Nguyen',
    }), createFakeAgents({
      proposal: { type: 'explain_concept', scope: 'getting_started' },
      text: 'Look at where the total is created.',
    }), {
      decisions,
      sandbox: createFakeSandbox({
        outcome: 'checked',
        results: [{ name: 'adds the numbers', passed: false, expected: '6', actual: '0' }],
      }),
    })

    const viewed = await decisionLog({ decisions })
    expect(viewed.decisions).toHaveLength(1)
    expect(JSON.stringify(viewed.decisions)).not.toContain('STUDENT_CODE_SHOULD_NOT_BE_LOGGED')
    expect(JSON.stringify(viewed.decisions)).not.toContain('An Nguyen')
  })

  it('logs the opening proposal and the introduction that is spoken', async () => {
    const decisions = createMemoryDecisionLogStore()
    await handleTurn({
      sessionStudentId: signedInStudent,
      body: { event: 'open' },
    }, createMemoryConversationStore({
      [signedInStudent]: 'An Nguyen',
    }), createFakeAgents({
      proposal: { type: 'stay_and_practise' },
      text: 'A running total survives every pass of the loop.',
    }), { decisions })

    const viewed = await decisionLog({ decisions })

    expect(viewed.decisions.map(decision => decision.turnId)).toEqual([
      viewed.decisions[0]?.turnId,
      viewed.decisions[0]?.turnId,
    ])
    expect(viewed.decisions.map(decision => ({
      agent: decision.agent,
      proposedMove: decision.proposedMove,
      verdict: decision.verdict,
      ruledMove: decision.ruledMove,
    }))).toEqual([
      { agent: 'teacher', proposedMove: 'explain_concept', verdict: 'allow', ruledMove: 'explain_concept' },
      { agent: 'teacher', proposedMove: 'stay_and_practise', verdict: 'allow', ruledMove: 'stay_and_practise' },
    ])
    expect(JSON.stringify(viewed.decisions)).not.toContain('An Nguyen')
  })
})

describe('admin student numbers', () => {
  const an = {
    id: signedInStudent,
    displayName: 'An',
    studentNumber: 'SWB0001',
    email: 'an@example.com',
    campus: 'Hanoi' as const,
  }
  const binh = {
    id: '6f1b0c1e-2222-4222-8222-222222222222',
    displayName: 'Bình',
    studentNumber: 'SWB0002',
    email: 'binh@example.com',
    campus: null,
  }

  it('lists every student for the administrator', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])

    const viewed = await directory({ students })

    expect(viewed.students).toEqual([an, binh])
  })

  it('shows the administrator no mastery or Course progress (ADR 0013: lecturer only)', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])

    const viewed = await directory({ students })

    expect(JSON.stringify(viewed)).not.toMatch(/mastery|progress/i)
  })

  it('looks up only the students of the decisions read, never the whole directory', async () => {
    const decisions = createMemoryDecisionLogStore()
    await decisions.append(loggedDecision({ turnId: 'read-back' }))
    const numbersOf = vi.fn(async () => new Map([[signedInStudent, 'SWB0001']]))

    const viewed = await decisionLog({ decisions, students: { numbersOf, idOfNumber: async () => null } })

    expect(numbersOf).toHaveBeenCalledWith([signedInStudent])
    expect(viewed.decisions.map(decision => [decision.turnId, decision.studentNumber])).toEqual([['read-back', 'SWB0001']])
  })

  it('changes a number and records who changed it, from what and to what', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])

    const changed = await directory({
      students,
      body: { event: 'studentNumber', studentId: an.id, studentNumber: 'SWB9001' },
    })

    expect(changed.students).toContainEqual({ ...an, studentNumber: 'SWB9001' })
    expect(students.changes).toEqual([{
      studentId: an.id,
      oldNumber: 'SWB0001',
      newNumber: 'SWB9001',
      actorEmail: owner,
    }])
  })

  it.each(['SWB001', 'swb0001', 'SWB0001x', '', '  '])(
    'refuses the number "%s" before touching the directory',
    async (studentNumber) => {
      const students = createMemoryStudentDirectoryStore([an])

      await expect(directory({
        students,
        body: { event: 'studentNumber', studentId: an.id, studentNumber },
      })).rejects.toMatchObject({ statusCode: 400 })

      expect(students.changes).toEqual([])
      expect((await students.list())[0]?.studentNumber).toBe('SWB0001')
    },
  )

  it('refuses a number another student already has', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])

    await expect(directory({
      students,
      body: { event: 'studentNumber', studentId: an.id, studentNumber: binh.studentNumber },
    })).rejects.toMatchObject({ statusCode: 400 })

    expect(students.changes).toEqual([])
  })

  it('refuses a number a student had before, so a number is never given out twice', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])
    await directory({
      students,
      body: { event: 'studentNumber', studentId: an.id, studentNumber: 'SWB9001' },
    })

    await expect(directory({
      students,
      body: { event: 'studentNumber', studentId: binh.id, studentNumber: 'SWB0001' },
    })).rejects.toMatchObject({ statusCode: 400 })

    expect((await students.list()).find(student => student.id === binh.id)?.studentNumber).toBe('SWB0002')
  })

  it('refuses a student the directory does not have', async () => {
    const students = createMemoryStudentDirectoryStore([an])

    await expect(directory({
      students,
      body: { event: 'studentNumber', studentId: '6f1b0c1e-3333-4333-8333-333333333333', studentNumber: 'SWB9001' },
    })).rejects.toMatchObject({ statusCode: 404 })
  })

  it.each([
    { email: 'an@example.com', name: 'student' },
    { email: lecturerAccount.email, name: 'lecturer' },
  ])('refuses a $name and leaves the numbers alone', async ({ email }) => {
    const students = createMemoryStudentDirectoryStore([an])

    await expect(directory({
      email,
      students,
      body: { event: 'studentNumber', studentId: an.id, studentNumber: 'SWB9001' },
    })).rejects.toMatchObject({ statusCode: 403 })

    expect(students.changes).toEqual([])
  })
})

describe('admin connection test', () => {
  const form = {
    event: 'testConnection',
    provider: 'real',
    apiKey: savedKey,
    baseUrl: 'https://api.deepseek.com',
    modelName: 'deepseek-chat',
  }

  // A provider that answers the two questions in order and keeps the headers the calls were sent
  // with. A string is the words the model wrote; `{ toolCall }` is a call of the proposal tool.
  function scriptedConnection(replies: (string | { toolCall: string } | Response)[]): { authorities: string[], models: string[] } {
    const authorities: string[] = []
    const models: string[] = []
    let calls = 0
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init)
      authorities.push(request.headers.get('authorization') ?? '')
      const { model } = await request.json() as { model: string }
      models.push(model)
      const reply = replies[calls++]
      if (reply === undefined) throw new Error('No scripted reply left.')
      if (reply instanceof Response) return reply
      if (typeof reply === 'string') {
        return Response.json({ choices: [{ message: { role: 'assistant', content: reply }, finish_reason: 'stop' }] })
      }
      return Response.json({
        choices: [{
          message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'propose', arguments: reply.toolCall } }] },
          finish_reason: 'tool_calls',
        }],
      })
    })
    return { authorities, models }
  }

  it('answers the administrator both checks, and saves nothing', async () => {
    const store = createMemoryModelSettingsStore()
    scriptedConnection(['Counted in a loop.', { toolCall: '{"proposal": "checked"}' }])

    const report = await connectionTest({ store, body: form })

    expect(report.reply.ok).toBe(true)
    expect(report.toolCall.ok).toBe(true)
    expect(await store.read()).toBeNull()
  })

  it('tests both named models and keeps the saved settings if the Co-learner model fails', async () => {
    const previous = { ...realEnv, baseUrl: 'https://api.deepseek.com' }
    const store = createMemoryModelSettingsStore(previous)
    const separate = {
      ...form, mode: 'perAgent',
      teacherModelName: 'teacher-test-model', coLearnerModelName: 'co-learner-test-model',
    }
    const refusal = () => Response.json({ error: { message: `Unknown model for ${savedKey}` } }, { status: 400 })
    const provider = scriptedConnection(['Ready.', { toolCall: '{"proposal":"checked"}' }, refusal(), '{"status":"ok"}'])

    const report = await connectionTest({ store, body: separate, production: true })
    expect(report).toMatchObject({ reply: { ok: true }, toolCall: { ok: true }, coLearner: { ok: false } })
    expect(JSON.stringify(report)).not.toContain(savedKey)
    expect(provider.models).toEqual(['teacher-test-model', 'teacher-test-model', 'co-learner-test-model', 'teacher-test-model'])
    expect(provider.authorities).toEqual(Array(4).fill(`Bearer ${savedKey}`))

    const save = scriptedConnection(['Ready.', { toolCall: '{"proposal":"checked"}' }, refusal(), '{"status":"ok"}'])
    await expect(settings({ store, body: { ...separate, event: 'save' }, production: true }))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Co-learner') })
    expect(save.models).toEqual(provider.models)
    expect(await store.read()).toEqual(previous)
  })

  it('rejects a separate configuration when the Teacher cannot call the proposal tool', async () => {
    const store = createMemoryModelSettingsStore()
    const provider = scriptedConnection(['Ready.', 'A reply in words.', '{"status":"ok"}', '{"status":"ok"}'])

    await expect(settings({
      store, production: true,
      body: { ...form, event: 'save', mode: 'perAgent', teacherModelName: 'teacher-test-model', coLearnerModelName: 'co-learner-test-model' },
    })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Teacher') })
    expect(provider.models).toEqual(['teacher-test-model', 'teacher-test-model', 'co-learner-test-model', 'teacher-test-model'])
    expect(await store.read()).toBeNull()
  })

  it('rejects a separate configuration when the Teacher supplies no proposal after tool-choice fallback', async () => {
    const store = createMemoryModelSettingsStore()
    const fallback = Response.json({ error: { message: 'This model requires tool_choice auto.' } }, { status: 400 })
    const provider = scriptedConnection(['Ready.', fallback, { toolCall: '{"proposal":null}' }, '{"status":"ok"}', '{"status":"ok"}'])

    await expect(settings({
      store, production: true,
      body: { ...form, event: 'save', mode: 'perAgent', teacherModelName: 'teacher-test-model', coLearnerModelName: 'co-learner-test-model' },
    })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Teacher') })
    expect(provider.models).toEqual(['teacher-test-model', 'teacher-test-model', 'teacher-test-model', 'co-learner-test-model', 'teacher-test-model'])
    expect(await store.read()).toBeNull()
  })

  it('saves and checks the Interviewer\'s own model, and refuses it when it does not answer', async () => {
    const store = createMemoryModelSettingsStore()
    const separate = {
      ...form, event: 'save', mode: 'perAgent', teacherModelName: 'teacher-test-model',
      coLearnerModelName: 'co-learner-test-model', interviewerModelName: 'interviewer-test-model',
    }
    const ready = ['Ready.', { toolCall: '{"proposal":"checked"}' }, '{"status":"ok"}'] as const
    scriptedConnection([...ready, Response.json({ error: { message: 'Unknown model' } }, { status: 400 })])
    await expect(settings({ store, production: true, body: separate }))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Interviewer') })
    expect(await store.read()).toBeNull()

    const provider = scriptedConnection([...ready, '{"status":"ok"}'])
    const saved = await settings({ store, production: true, body: separate })
    expect(provider.models.at(-1)).toBe('interviewer-test-model')
    expect(saved.model).toMatchObject({ interviewerModelName: 'interviewer-test-model' })
    expect(await store.read()).toMatchObject({ interviewerModelName: 'interviewer-test-model' })
  })

  it('gives per-agent settings saved before the Interviewer the Teacher\'s model name', async () => {
    const store = createMemoryModelSettingsStore({
      ...realEnv, mode: 'perAgent', teacherModelName: 'teacher-test-model', coLearnerModelName: 'co-learner-test-model',
    })
    const view = await settings({ store, body: { event: 'read' } })
    expect(view.model).toMatchObject({ interviewerModelName: 'teacher-test-model' })
  })

  it('leaves the Assistant on the Teacher\'s model while blank, and checks a model of its own before saving it', async () => {
    const store = createMemoryModelSettingsStore()
    const separate = {
      ...form, event: 'save', mode: 'perAgent', teacherModelName: 'teacher-test-model',
      coLearnerModelName: 'co-learner-test-model', assistantModelName: '',
    }
    const ready = ['Ready.', { toolCall: '{"proposal":"checked"}' }, '{"status":"ok"}', '{"status":"ok"}'] as const
    scriptedConnection([...ready])
    const blank = await settings({ store, production: true, body: separate })
    expect(blank.model).toMatchObject({ assistantModelName: '' })

    const named = { ...separate, assistantModelName: 'assistant-test-model' }
    scriptedConnection([...ready, Response.json({ error: { message: 'Unknown model' } }, { status: 400 })])
    await expect(settings({ store, production: true, body: named }))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Assistant') })

    const provider = scriptedConnection([...ready, '{"status":"ok"}'])
    const saved = await settings({ store, production: true, body: named })
    expect(provider.models.at(-1)).toBe('assistant-test-model')
    expect(saved.model).toMatchObject({ assistantModelName: 'assistant-test-model' })
  })

  it.each(['shared', 'perAgent'] as const)('uses the saved %s model names for each role in a turn', async (mode) => {
    const store = createMemoryModelSettingsStore()
    const provider = scriptedConnection(['Ready.', { toolCall: '{"proposal":"checked"}' }, '{"status":"ok"}', '{"status":"ok"}'])
    const saved = await settings({
      store, production: true,
      body: {
        ...form, event: 'save', mode,
        ...(mode === 'perAgent' ? { teacherModelName: 'teacher-test-model', coLearnerModelName: 'co-learner-test-model' } : {}),
      },
    })
    const teacher = mode === 'perAgent' ? 'teacher-test-model' : form.modelName
    const coLearnerModel = mode === 'perAgent' ? 'co-learner-test-model' : form.modelName
    expect(saved.model).toMatchObject(mode === 'perAgent'
      ? { mode, teacherModelName: teacher, coLearnerModelName: coLearnerModel }
      : { mode, modelName: teacher })
    expect(provider.models).toEqual(mode === 'perAgent' ? [teacher, teacher, coLearnerModel, teacher] : [])

    const eventId = crypto.randomUUID()
    const calls: { model: string, url: string, authorization: string }[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init)
      const body = await request.json() as { model: string, stream?: boolean, messages?: unknown }
      calls.push({ model: body.model, url: request.url, authorization: request.headers.get('authorization') ?? '' })
      const instructions = JSON.stringify(body.messages)
      if (body.stream) return sse(realSentence)
      if (!instructions.includes('You are the Co-learner')) {
        return proposalReply({ type: 'answer_question', scope: 'getting_started' })
      }
      return Response.json({
        choices: [{
          message: { role: 'assistant', content: JSON.stringify({
            mistakes: [{ evidenceRef: eventId, errorKind: 'runtime', observation: 'The name was read before it had a value.', confidence: 'medium' }],
            pattern: 'new', suggestedFocus: 'concept',
          }) },
          finish_reason: 'stop',
        }],
      })
    })
    const runs: MistakeAnalysisRun[] = []
    const analysisRuns = { async record(run: MistakeAnalysisRun) { runs.push(run) } }
    const { agents, coLearner } = await agentsAndCoLearnerForTurn(store, realEnv, { production: true, analysisRuns })
    const state = await handleTurn({
      sessionStudentId: signedInStudent,
      body: {
        event: 'run_finished', moduleId: 'getting_started', exerciseId: 'say_hello',
        eventId, outcome: 'error', errorType: 'NameError', errorMessage: 'A name was not defined.',
      },
    }, createMemoryConversationStore({ [signedInStudent]: 'An' }), agents, {
      activity: createMemoryActivityLog(),
      analysisRuns,
      coLearner,
    })

    expect(calls.map(call => call.model)).toEqual([coLearnerModel, teacher, teacher])
    expect(calls.every(call => call.url === 'https://api.deepseek.com/chat/completions' && call.authorization === `Bearer ${savedKey}`)).toBe(true)
    expect(runs).toMatchObject([{ source: 'run', outcome: 'ok' }])
    expect(state.conversation.find(message => message.author === 'teacher')?.text).toBe(realSentence)
  })

  it('tests the settings on the form, not the ones already saved', async () => {
    const store = createMemoryModelSettingsStore()
    await store.save({ provider: 'real', apiKey: 'sk-already-saved-0000', baseUrl: 'https://saved.example', modelName: 'saved-model' })
    const provider = scriptedConnection(['Counted in a loop.', { toolCall: '{"proposal": "checked"}' }])

    await connectionTest({ store, body: form })

    expect(provider.authorities).toEqual([`Bearer ${savedKey}`, `Bearer ${savedKey}`])
    expect(await store.read()).toMatchObject({ apiKey: 'sk-already-saved-0000' })
  })

  it('keeps the key in effect when the form leaves the field blank', async () => {
    const store = createMemoryModelSettingsStore()
    await store.save({ provider: 'real', apiKey: savedKey, baseUrl: 'https://api.deepseek.com', modelName: 'deepseek-chat' })
    const provider = scriptedConnection(['Counted in a loop.', { toolCall: '{"proposal": "checked"}' }])

    await connectionTest({ store, body: { ...form, apiKey: '  ' } })

    expect(provider.authorities).toEqual([`Bearer ${savedKey}`, `Bearer ${savedKey}`])
  })

  it('reports a failing key on both answers, and never the key itself', async () => {
    const store = createMemoryModelSettingsStore()
    const refused = () => Response.json({ error: { message: `Invalid API key ${savedKey}` } }, { status: 401 })
    scriptedConnection([refused(), refused()])

    const report = await connectionTest({ store, body: form })

    expect(report.reply).toEqual({ ok: false, ms: report.reply.ms, error: 'Invalid API key …' })
    expect(report.toolCall.ok).toBe(false)
    expect(JSON.stringify(report)).not.toContain(savedKey)
    expect(await store.read()).toBeNull()
  })

  it('reports a model that answers in words instead of calling the tool', async () => {
    const store = createMemoryModelSettingsStore()
    scriptedConnection(['Counted in a loop.', 'I would explain the loop.'])

    const report = await connectionTest({ store, body: form })

    expect(report.reply.ok).toBe(true)
    expect(report.toolCall.ok).toBe(false)
    expect(report.toolCall.error).toContain('tool call')
  })

  it('refuses anyone but the administrator before calling the provider', async () => {
    const store = createMemoryModelSettingsStore()
    const provider = scriptedConnection(['Counted in a loop.', { toolCall: '{"proposal": "checked"}' }])

    await expect(connectionTest({ email: 'an@example.com', store, body: form }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect(connectionTest({ email: null, store, body: form }))
      .rejects.toMatchObject({ statusCode: 401 })
    expect(provider.authorities).toEqual([])
  })

  it.each([
    { body: { event: 'testConnection', provider: 'fake' }, message: 'the only provider is real' },
    { body: { event: 'testConnection', provider: 'real', apiKey: savedKey, baseUrl: '', modelName: 'deepseek-chat' }, message: 'base URL is blank' },
    { body: { event: 'testConnection', provider: 'real', apiKey: savedKey, baseUrl: 'https://api.deepseek.com', modelName: ' ' }, message: 'model name is blank' },
    { body: { event: 'testConnection' }, message: 'The model provider is missing.' },
  ])('refuses $message before calling the provider', async ({ body, message }) => {
    const store = createMemoryModelSettingsStore()
    const provider = scriptedConnection(['Counted in a loop.', { toolCall: '{"proposal": "checked"}' }])

    await expect(connectionTest({ store, body }))
      .rejects.toMatchObject({ statusCode: 400, message: new RegExp(message) })
    expect(provider.authorities).toEqual([])
    expect(await store.read()).toBeNull()
  })

  it('answers each area with its own fields only, so a page pays for no other', async () => {
    expect(Object.keys(await settings()).sort()).toEqual(['asyncCoLearnerOn', 'model', 'verifyShieldOn'])
    expect(Object.keys(await decisionLog({})).sort()).toEqual(['chain', 'decisionFilterMessage', 'decisions'])
    expect(Object.keys(await directory({}))).toEqual(['students'])
  })
})

const decisionFields = [
  'agent',
  'learningPattern',
  'masteries',
  'masteryThreshold',
  'moduleId',
  'outcome',
  'proposedMove',
  'proposedScope',
  'reasonCode',
  'ruleChecks',
  'ruleId',
  'ruledMove',
  'ruledScope',
  'studentId',
  'studentNumber',
  'time',
  'toolTrace',
  'turnId',
  'unlockedModuleIds',
  'verdict',
  'verifyShieldOn',
]

function loggedDecision(overrides: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    time: '2026-01-01T00:00:00.000Z',
    studentId: signedInStudent,
    turnId: 'turn-0',
    agent: 'teacher',
    proposedMove: 'explain_concept',
    proposedScope: 'loops',
    outcome: 'ruled',
    verdict: 'allow',
    ruledMove: 'explain_concept',
    ruledScope: 'loops',
    ruleId: 'role_table',
    reasonCode: 'ROLE_PERMITTED',
    masteries: priorMasteries,
    unlockedModuleIds: ['getting_started', 'variables', 'strings', 'conditionals', 'loops'],
    verifyShieldOn: true,
    masteryThreshold: 0.9,
    ...overrides,
  }
}

// Every module sits at the Bayesian Knowledge Tracing prior until a submission
// gives the estimate something to read.
const priorMasteries = [
  { moduleId: 'getting_started', mastery: 0.1 },
  { moduleId: 'variables', mastery: 0.1 },
  { moduleId: 'strings', mastery: 0.1 },
  { moduleId: 'conditionals', mastery: 0.1 },
  { moduleId: 'loops', mastery: 0.1 },
  { moduleId: 'lists_and_tuples', mastery: 0.1 },
  { moduleId: 'dictionaries_and_sets', mastery: 0.1 },
  { moduleId: 'functions', mastery: 0.1 },
  { moduleId: 'modules_and_library', mastery: 0.1 },
  { moduleId: 'file_handling', mastery: 0.1 },
  { moduleId: 'error_handling', mastery: 0.1 },
]

function sse(text: string): Response {
  const chunks = [
    { choices: [{ delta: { content: text }, finish_reason: null }] },
    { choices: [{ delta: {}, finish_reason: 'stop' }] },
  ]
  const payload = chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n'
  return new Response(payload, {
    headers: { 'content-type': 'text/event-stream' },
  })
}

describe('admin campus', () => {
  const an = {
    id: signedInStudent,
    displayName: 'An',
    studentNumber: 'SWB0001',
    email: 'an@example.com',
    campus: 'Hanoi' as const,
  }
  const binh = {
    id: '6f1b0c1e-2222-4222-8222-222222222222',
    displayName: 'Bình',
    studentNumber: 'SWB0002',
    email: 'binh@example.com',
    campus: null,
  }

  it('lists every student with their campus', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])
    const viewed = await directory({ students })
    expect(viewed.students.map(student => student.campus)).toEqual(['Hanoi', null])
  })

  it('changes a campus and records who, from what and to what', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])

    const changed = await directory({
      students,
      body: { event: 'campus', studentId: an.id, campus: 'Da Nang' },
    })

    expect(changed.students).toContainEqual({ ...an, campus: 'Da Nang' })
    expect(students.campusChanges).toEqual([{ studentId: an.id, oldCampus: 'Hanoi', newCampus: 'Da Nang', actorEmail: owner }])
  })

  it('lets the owner give a campus to a student who has none', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])
    await directory({ students, body: { event: 'campus', studentId: binh.id, campus: 'Can Tho' } })
    expect(students.campusChanges).toEqual([{ studentId: binh.id, oldCampus: null, newCampus: 'Can Tho', actorEmail: owner }])
  })

  it('records nothing when the campus is already that one', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])
    await directory({ students, body: { event: 'campus', studentId: an.id, campus: 'Hanoi' } })
    expect(students.campusChanges).toEqual([])
  })

  it('refuses a campus that is not one of the four, and an unknown student', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])
    await expect(directory({ students, body: { event: 'campus', studentId: an.id, campus: 'Mars' } }))
      .rejects.toMatchObject({ statusCode: 400, message: 'Choose Hanoi, Da Nang, Ho Chi Minh City or Can Tho.' })
    await expect(directory({
      students,
      body: { event: 'campus', studentId: '6f1b0c1e-3333-4333-8333-333333333333', campus: 'Hanoi' },
    })).rejects.toMatchObject({ statusCode: 404 })
    expect(students.campusChanges).toEqual([])
  })

  it('refuses anyone but the administrator', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])
    await expect(directory({
      email: 'an@example.com',
      students,
      body: { event: 'campus', studentId: an.id, campus: 'Da Nang' },
    })).rejects.toMatchObject({ statusCode: 403 })
    expect(students.campusChanges).toEqual([])
  })
})

describe('admin deletes a student', () => {
  const an = {
    id: signedInStudent,
    displayName: 'An',
    studentNumber: 'SWB0001',
    email: 'an@example.com',
    campus: 'Hanoi' as const,
  }
  const binh = {
    id: '6f1b0c1e-2222-4222-8222-222222222222',
    displayName: 'Bình',
    studentNumber: 'SWB0002',
    email: 'binh@example.com',
    campus: null,
  }

  it('deletes one student and answers with the students who remain', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])

    const deleted = await directory({ students, body: { event: 'deleteStudent', studentId: an.id } })

    expect(deleted.students).toEqual([binh])
    expect(students.deleted).toEqual([an.id])
  })

  it('refuses an unknown student, a missing student and anyone but the administrator', async () => {
    const students = createMemoryStudentDirectoryStore([an, binh])
    await expect(directory({
      students,
      body: { event: 'deleteStudent', studentId: '6f1b0c1e-3333-4333-8333-333333333333' },
    })).rejects.toMatchObject({ statusCode: 404 })
    await expect(directory({ students, body: { event: 'deleteStudent' } }))
      .rejects.toMatchObject({ statusCode: 400, message: 'The student is missing.' })
    await expect(directory({
      email: 'an@example.com',
      students,
      body: { event: 'deleteStudent', studentId: an.id },
    })).rejects.toMatchObject({ statusCode: 403 })
    expect(students.deleted).toEqual([])
    expect(await students.list()).toHaveLength(2)
  })
})

describe('admin decisions by Student number', () => {
  const an = {
    id: signedInStudent,
    displayName: 'An',
    studentNumber: 'SWB0001',
    email: 'an@example.com',
    campus: 'Hanoi' as const,
  }
  const binh = {
    id: '6f1b0c1e-2222-4222-8222-222222222222',
    displayName: 'Bình',
    studentNumber: 'SWB0002',
    email: 'binh@example.com',
    campus: null,
  }
  const deletedStudent = '6f1b0c1e-9999-4999-8999-999999999999'

  async function threeStudentsDecisions() {
    const decisions = createMemoryDecisionLogStore()
    await decisions.append(loggedDecision({ turnId: 'an-turn', time: '2026-01-01T00:00:01.000Z' }))
    await decisions.append(loggedDecision({ turnId: 'binh-turn', studentId: binh.id, time: '2026-01-01T00:00:02.000Z' }))
    await decisions.append(loggedDecision({ turnId: 'gone-turn', studentId: deletedStudent, time: '2026-01-01T00:00:03.000Z' }))
    return decisions
  }

  it('shows each decision with its student\'s Student number, and none for a deleted student', async () => {
    const viewed = await decisionLog({
      decisions: await threeStudentsDecisions(),
      students: createMemoryStudentDirectoryStore([an, binh]),
    })

    expect(viewed.decisions.map(decision => [decision.turnId, decision.studentId, decision.studentNumber])).toEqual([
      ['gone-turn', deletedStudent, null],
      ['binh-turn', binh.id, 'SWB0002'],
      ['an-turn', an.id, 'SWB0001'],
    ])
    expect(viewed.decisionFilterMessage).toBeNull()
  })

  it('filters by a Student number or by an account ID', async () => {
    const decisions = await threeStudentsDecisions()
    const students = createMemoryStudentDirectoryStore([an, binh])

    const byNumber = await decisionLog({ decisions, students, body: { studentId: ' swb0002 ' } })
    const byId = await decisionLog({ decisions, students, body: { studentId: an.id } })
    const byDeletedId = await decisionLog({ decisions, students, body: { studentId: deletedStudent } })

    expect(byNumber.decisions.map(decision => decision.turnId)).toEqual(['binh-turn'])
    expect(byNumber.decisionFilterMessage).toBeNull()
    expect(byId.decisions.map(decision => decision.turnId)).toEqual(['an-turn'])
    expect(byDeletedId.decisions.map(decision => [decision.turnId, decision.studentNumber])).toEqual([['gone-turn', null]])
  })

  it('answers a Student number that matches nobody with no decisions and a message naming it', async () => {
    const viewed = await decisionLog({
      decisions: await threeStudentsDecisions(),
      students: createMemoryStudentDirectoryStore([an, binh]),
      body: { studentId: 'SWB9999' },
    })

    expect(viewed.decisions).toEqual([])
    expect(viewed.decisionFilterMessage).toBe('No student has the Student number SWB9999.')
  })

  it('leaves the chain check as the log reports it, whatever the student filter', async () => {
    const decisions = await threeStudentsDecisions()
    const [stored] = await decisions.list()
    const broken = { status: 'broken' as const, firstBrokenId: 7, decision: stored!, reason: 'edited' as const, previousId: 6 }
    const students = createMemoryStudentDirectoryStore([an, binh])

    const verified = await decisionLog({ decisions, students, body: { studentId: 'SWB0001' } })
    const viewed = await decisionLog({
      decisions: { ...decisions, async chain() { return broken } },
      students,
      body: { studentId: 'SWB0001' },
    })

    expect(verified.chain).toEqual({ status: 'verified' })
    expect(viewed.chain).toEqual({ ...broken, decision: { ...stored, studentNumber: null } })
  })

  it('names the first broken decision\'s student by Student number, looked up at read time', async () => {
    const decisions = await threeStudentsDecisions()
    const stored = (await decisions.list()).find(decision => decision.turnId === 'binh-turn')!
    const broken = { status: 'broken' as const, firstBrokenId: 7, decision: stored, reason: 'edited' as const, previousId: 6 }
    const gone = (await decisions.list()).find(decision => decision.turnId === 'gone-turn')!
    const students = createMemoryStudentDirectoryStore([an, binh])

    const viewed = await decisionLog({ decisions: { ...decisions, async chain() { return broken } }, students })
    const viewedGone = await decisionLog({
      decisions: { ...decisions, async chain() { return { ...broken, decision: gone } } },
      students,
    })

    expect(viewed.chain).toEqual({ ...broken, decision: { ...stored, studentNumber: 'SWB0002' } })
    expect(viewedGone.chain).toMatchObject({ decision: { turnId: 'gone-turn', studentNumber: null } })
  })

  it('says the student directory is unavailable, rather than that nobody has the number, when it cannot be read', async () => {
    const viewed = await decisionLog({
      decisions: await threeStudentsDecisions(),
      body: { studentId: 'SWB0001' },
    })

    expect(viewed.decisions).toEqual([])
    expect(viewed.decisionFilterMessage).toBe('The student directory is unavailable, so decisions cannot be found by Student number.')
  })

  it('leaves each decision\'s Student number unknown, not deleted, when the student directory cannot be read', async () => {
    const viewed = await decisionLog({ decisions: await threeStudentsDecisions() })

    expect(viewed.decisions.map(decision => decision.studentNumber)).toEqual([undefined, undefined, undefined])
  })
})

// The Teacher proposes by tool call, as the real agent asks.
function proposalReply(proposal: unknown): Response {
  const message = { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'propose', arguments: JSON.stringify({ proposal }) } }] }
  return Response.json({
    id: 'chatcmpl-test',
    choices: [{ message, finish_reason: 'tool_calls' }],
  })
}
