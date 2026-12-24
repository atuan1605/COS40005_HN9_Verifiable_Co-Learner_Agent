import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261203220000_co_learner_daily_allowance.sql'

const an = 'a11a11a1-1111-4111-8111-111111111111'
const binh = 'b22b22b2-2222-4222-8222-222222222222'

it('keeps the Teacher allowance and adds a separate Co-learner allowance kind', async () => {
  const db = emptyDatabase()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz not null default now());
    `)
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql') && name < migration)) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    await db.exec(`
      insert into auth.users (id, email) values
        ('${an}', 'an@example.com'),
        ('${binh}', 'binh@example.com');
    `)
    await db.exec('set role service_role')
    expect((await db.query<{ take_daily_proposing_turn: boolean }>(
      `select public.take_daily_proposing_turn('${an}', '2026-12-03')`,
    )).rows[0]!.take_daily_proposing_turn).toBe(true)

    await db.exec('reset role')
    await db.exec(await readFile(new URL(migration, migrations), 'utf8'))
    await db.exec('set role service_role')

    const teacher = async (student: string, day: string) => (await db.query<{ take_daily_proposing_turn: boolean }>(
      `select public.take_daily_proposing_turn('${student}', '${day}')`,
    )).rows[0]!.take_daily_proposing_turn
    const coLearner = async (student: string, day: string, limit: number) => (await db.query<{ take_daily_co_learner_call: boolean }>(
      `select public.take_daily_co_learner_call('${student}', '${day}', ${limit})`,
    )).rows[0]!.take_daily_co_learner_call
    const rows = async (student: string, day: string) => (await db.query<{ kind: string, taken: number }>(
      `select kind, taken from public.daily_turn_allowances where student_id = '${student}' and day = '${day}' order by kind`,
    )).rows

    expect(await rows(an, '2026-12-03')).toEqual([{ kind: 'teacher', taken: 1 }])

    for (let turn = 0; turn < 59; turn++) expect(await teacher(an, '2026-12-03')).toBe(true)
    expect(await teacher(an, '2026-12-03')).toBe(false)
    expect(await rows(an, '2026-12-03')).toEqual([{ kind: 'teacher', taken: 60 }])

    expect(await coLearner(an, '2026-12-03', 0)).toBe(false)
    expect(await rows(an, '2026-12-03')).toEqual([{ kind: 'teacher', taken: 60 }])

    for (let call = 0; call < 100; call++) expect(await coLearner(an, '2026-12-03', 100)).toBe(true)
    expect(await coLearner(an, '2026-12-03', 100)).toBe(false)
    expect(await coLearner(an, '2026-12-03', 150)).toBe(false)
    expect(await rows(an, '2026-12-03')).toEqual([
      { kind: 'co_learner', taken: 100 },
      { kind: 'teacher', taken: 60 },
    ])

    expect(await coLearner(an, '2026-12-04', 100)).toBe(true)
    expect(await rows(an, '2026-12-04')).toEqual([{ kind: 'co_learner', taken: 1 }])
    expect(await teacher(binh, '2026-12-03')).toBe(true)
    expect(await coLearner(binh, '2026-12-03', 1)).toBe(true)
    expect(await coLearner(binh, '2026-12-03', 1)).toBe(false)
    expect(await rows(binh, '2026-12-03')).toEqual([
      { kind: 'co_learner', taken: 1 },
      { kind: 'teacher', taken: 1 },
    ])

    await db.exec(`delete from public.students where id = '${an}'`)
    expect(await rows(an, '2026-12-03')).toEqual([])
    expect(await rows(binh, '2026-12-03')).toEqual([
      { kind: 'co_learner', taken: 1 },
      { kind: 'teacher', taken: 1 },
    ])

    await db.exec('reset role; set role authenticated')
    await expect(rows(binh, '2026-12-03')).rejects.toMatchObject({ code: '42501' })
    await expect(coLearner(binh, '2026-12-03', 100)).rejects.toMatchObject({ code: '42501' })
    await expect(teacher(binh, '2026-12-03')).rejects.toMatchObject({ code: '42501' })
    await db.exec('reset role; set role anon')
    await expect(rows(binh, '2026-12-03')).rejects.toMatchObject({ code: '42501' })
    await expect(coLearner(binh, '2026-12-03', 100)).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
