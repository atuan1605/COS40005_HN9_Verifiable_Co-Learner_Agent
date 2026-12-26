import { readFile, readdir } from 'node:fs/promises'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { InterviewStore } from '../../server/storage/interview-store'
import { createMemoryInterviewStore } from '../../server/storage/memory-interview-store'
import { createInterviewStoreOnRpc } from '../../server/storage/supabase-interview-store'
import { emptyDatabase } from '../support/database'
import { rpcOn, supabaseStubs } from './pglite'

const an = 'a11a11a1-1111-4111-8111-111111111111'
const binh = 'b22b22b2-2222-4222-8222-222222222222'
const nobody = '00000000-0000-4000-8000-000000000000'
const courseId = 'intro_python'

const soon = () => new Date(Date.now() + 15 * 60_000).toISOString()
const past = () => new Date(Date.now() - 1000).toISOString()
const question = { number: 1, question: 'What is a loop?', askedAt: '2026-12-26T10:00:00.000Z', moduleId: 'loops', notYetStudied: false }
const answer = { text: 'It repeats.', at: '2026-12-26T10:01:00.000Z', pasted: true }
const analysis = { summary: 'Explains loops.', topics: [], unclear: [], followUps: ['Why a while loop?'] }

interface Harness {
  store: () => InterviewStore
  // Makes the analysis claim of an Interview as old as this.
  ageClaim: (interviewId: string, minutes: number) => Promise<void>
}

function contract(harness: Harness) {
  let store: InterviewStore
  beforeEach(() => {
    store = harness.store()
  })

  async function started(student = an) {
    await store.unlock([student], soon())
    return (await store.start(student))!
  }

  it('asks 5 questions until the lecturer sets another number', async () => {
    expect(await store.questionCount()).toBe(5)
    await store.setQuestionCount(3)
    await store.setQuestionCount(8)
    expect(await store.questionCount()).toBe(8)
  })

  it('holds every student locked until unlocked, and locks them again', async () => {
    expect(await store.locks([an, binh])).toEqual([{ studentId: an, startBy: null }, { studentId: binh, startBy: null }])
    const startBy = soon()
    await store.unlock([an], startBy)
    expect(await store.locks([an, binh])).toEqual([{ studentId: an, startBy }, { studentId: binh, startBy: null }])
    await store.lock([an])
    expect(await store.locks([an])).toEqual([{ studentId: an, startBy: null }])
    expect(await store.start(an)).toBeNull()
  })

  it('starts no Interview for a locked student or one who missed the window', async () => {
    expect(await store.start(an)).toBeNull()
    await store.unlock([an], past())
    expect(await store.start(an)).toBeNull()
    expect(await store.forStudents([an])).toEqual([])
  })

  it('starts one Interview with the number of questions of that moment, and uses the unlock up', async () => {
    await store.setQuestionCount(4)
    const interview = await started()
    expect(interview).toMatchObject({ studentId: an, questionCount: 4, endedAt: null, endReason: null, turns: [], analysisStatus: 'none', analysis: null })
    expect(Math.abs(Date.parse(interview.startedAt) - Date.now())).toBeLessThan(60_000)
    expect(await store.locks([an])).toEqual([{ studentId: an, startBy: null }])
    await store.setQuestionCount(9)
    expect((await store.read(interview.id))!.questionCount).toBe(4)
  })

  it('gives two starts at once the same Interview', async () => {
    await store.unlock([an], soon())
    const [first, second] = await Promise.all([store.start(an), store.start(an)])
    expect(first!.id).toBe(second!.id)
    expect(await store.forStudents([an])).toHaveLength(1)
  })

  it('leaves a student with an Interview in progress out of an unlock', async () => {
    await started()
    const startBy = soon()
    await store.unlock([an, binh], startBy)
    expect(await store.locks([an, binh])).toEqual([{ studentId: an, startBy: null }, { studentId: binh, startBy }])
  })

  it('lists the Interviews of the students asked for, newest first', async () => {
    const first = await started()
    await store.end(first.id, 'completed', answer.at)
    await new Promise(done => setTimeout(done, 5))
    const second = await started()
    await started(binh)
    expect((await store.forStudents([an])).map(interview => interview.id)).toEqual([second.id, first.id])
    expect(await store.forStudents([an, binh])).toHaveLength(3)
    expect(await store.forStudents([])).toEqual([])
    expect(await store.read(nobody)).toBeNull()
  })

  it('keeps each question and the first answer to it', async () => {
    const { id } = await started()
    await store.addQuestion(id, question)
    await store.addQuestion(id, { ...question, question: 'Another first question?' })
    await store.answer(id, 1, answer)
    const after = await store.answer(id, 1, { text: 'Second try', at: '2026-12-26T10:02:00.000Z', pasted: false })
    expect(after.turns).toEqual([{ ...question, answer: 'It repeats.', answeredAt: answer.at, pasted: true }])
    expect((await store.answer(id, 2, answer)).turns).toHaveLength(1)
  })

  it('changes nothing on an ended Interview', async () => {
    const { id } = await started()
    await store.addQuestion(id, question)
    const ended = await store.end(id, 'ended_by_student', answer.at)
    expect(ended).toMatchObject({ endedAt: answer.at, endReason: 'ended_by_student', analysisStatus: 'none' })
    await store.addQuestion(id, { ...question, number: 2 })
    await store.answer(id, 1, answer)
    expect(await store.end(id, 'completed', '2026-12-26T11:00:00.000Z')).toEqual(ended)
  })

  async function endedWithAnswer() {
    const { id } = await started()
    await store.addQuestion(id, question)
    await store.answer(id, 1, answer)
    await store.end(id, 'completed', answer.at)
    return id
  }

  it('wants an analysis once a question was answered', async () => {
    const id = await endedWithAnswer()
    expect(await store.read(id)).toMatchObject({ analysisStatus: 'pending', analysis: null })
  })

  it('lets exactly one caller work on an analysis, and another take over after five minutes', async () => {
    const id = await endedWithAnswer()
    expect(await Promise.all([store.claimAnalysis(id), store.claimAnalysis(id)])).toEqual([true, false])
    expect((await store.read(id))!.analysisStatus).toBe('pending')
    await harness.ageClaim(id, 4)
    expect(await store.claimAnalysis(id)).toBe(false)
    await harness.ageClaim(id, 6)
    expect(await store.claimAnalysis(id)).toBe(true)
  })

  it('records a failure, lets it be claimed again, and keeps a ready analysis', async () => {
    const id = await endedWithAnswer()
    await store.claimAnalysis(id)
    await store.saveAnalysis(id, null)
    expect(await store.read(id)).toMatchObject({ analysisStatus: 'failed', analysis: null })
    expect(await store.claimAnalysis(id)).toBe(true)
    expect((await store.read(id))!.analysisStatus).toBe('pending')
    await store.saveAnalysis(id, analysis)
    await store.saveAnalysis(id, null)
    expect(await store.read(id)).toMatchObject({ analysisStatus: 'ready', analysis })
    expect(await store.claimAnalysis(id)).toBe(false)
  })

  it('tells when the open Interview last heard from the student', async () => {
    expect(await store.openSince(an)).toBeNull()
    const { id, startedAt } = await started()
    expect(await store.openSince(an)).toBe(startedAt)
    const at = new Date(Date.parse(startedAt) + 60_000).toISOString()
    await store.addQuestion(id, question)
    await store.answer(id, 1, { ...answer, at })
    expect(await store.openSince(an)).toBe(at)
    expect(await store.openSince(binh)).toBeNull()
    await store.end(id, 'completed', at)
    expect(await store.openSince(an)).toBeNull()
  })

  it('has nothing to claim or save where no analysis is wanted', async () => {
    const { id } = await started()
    expect(await store.claimAnalysis(id)).toBe(false)
    await store.saveAnalysis(id, analysis)
    expect(await store.read(id)).toMatchObject({ analysisStatus: 'none', analysis: null })
    await store.addUsage(id, { input: 10, output: null })
  })
}

describe('the memory Interview store', () => {
  let store: ReturnType<typeof createMemoryInterviewStore>
  let ahead = 0
  contract({
    store: () => {
      ahead = 0
      store = createMemoryInterviewStore({ now: () => new Date(Date.now() + ahead) })
      return store
    },
    ageClaim: async (_, minutes) => {
      ahead = minutes * 60_000
    },
  })

  it('adds up the tokens of an Interview', async () => {
    await store.unlock([an], soon())
    const { id } = (await store.start(an))!
    await store.addUsage(id, { input: 10, output: null })
    await store.addUsage(id, { input: 5, output: 2 })
    expect(store.usage.get(id)).toEqual({ input: 15, output: 2 })
  })

  it('starts at the last instant of the window and not after it', async () => {
    let now = new Date('2026-12-26T10:00:00.000Z')
    const clocked = createMemoryInterviewStore({ now: () => now })
    await clocked.unlock([an, binh], '2026-12-26T10:15:00.000Z')
    now = new Date('2026-12-26T10:15:00.000Z')
    expect(await clocked.start(an)).not.toBeNull()
    now = new Date('2026-12-26T10:15:00.001Z')
    expect(await clocked.start(binh)).toBeNull()
  })
})

describe('the Supabase Interview store, on its SQL', () => {
  const migrations = new URL('../../../supabase/migrations/', import.meta.url)
  let db: PGlite

  beforeAll(async () => {
    db = emptyDatabase()
    await db.exec(supabaseStubs)
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql'))) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    await db.exec(`insert into auth.users (id, email) values ('${an}', 'an@example.com'), ('${binh}', 'binh@example.com'); set role service_role`)
  })
  beforeEach(async () => {
    await db.exec('delete from public.interviews; delete from public.interview_locks; update public.courses set interview_question_count = 5')
  })
  afterAll(() => db.close())

  contract({
    store: () => createInterviewStoreOnRpc(rpcOn(db), courseId),
    ageClaim: async (id, minutes) => {
      await db.query(`update public.interviews set analysis_claimed_at = now() - make_interval(mins => $2) where id = $1`, [id, minutes])
    },
  })

  it('adds up the tokens of an Interview', async () => {
    const store = createInterviewStoreOnRpc(rpcOn(db), courseId)
    await store.unlock([an], soon())
    const { id } = (await store.start(an))!
    await store.addUsage(id, { input: 10, output: null })
    await store.addUsage(id, { input: 5, output: 2 })
    const rows = await db.query('select input_tokens, output_tokens from public.interviews where id = $1', [id])
    expect(rows.rows).toEqual([{ input_tokens: 15, output_tokens: 2 }])
  })

  it('keeps one course from reading another\'s Interview', async () => {
    const store = createInterviewStoreOnRpc(rpcOn(db), courseId)
    await store.unlock([an], soon())
    const { id } = (await store.start(an))!
    const other = createInterviewStoreOnRpc(rpcOn(db), 'another_course')
    expect(await other.read(id)).toBeNull()
    expect(await other.forStudents([an])).toEqual([])
    expect(await store.read('not-an-id')).toBeNull()
  })
})
