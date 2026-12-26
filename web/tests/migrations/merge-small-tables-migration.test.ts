import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const mergeMigration = '20261226070000_merge_small_tables.sql'
const an = 'a11a11a1-1111-4111-8111-111111111111'
const binh = 'b22b22b2-2222-4222-8222-222222222222'

it('keeps the earlier changes and the question count, and goes on recording them', async () => {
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
    const files = (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()
    const run = async (names: string[]) => {
      for (const name of names) await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    await run(files.filter(name => name < mergeMigration))
    await db.exec(`
      insert into auth.users (id, email) values ('${an}', 'an@example.com'), ('${binh}', 'binh@example.com');
      insert into public.student_number_changes (student_id, old_number, new_number, actor_email, changed_at)
        values ('${an}', 'SWB0001', 'SWB9001', 'owner@example.com', '2026-12-01T10:00:00Z');
      insert into public.campus_changes (student_id, old_campus, new_campus, actor_email, changed_at)
        values ('${binh}', null, 'Hanoi', 'owner@example.com', '2026-11-30T10:00:00Z');
      select public.set_interview_question_count('intro_python', 9);
    `)

    await run(files.filter(name => name >= mergeMigration))

    const changes = async () => (await db.query(
      'select student_id, field, old_value, new_value, actor_email from public.student_changes order by id',
    )).rows
    const earlier = [
      { student_id: binh, field: 'campus', old_value: null, new_value: 'Hanoi', actor_email: 'owner@example.com' },
      { student_id: an, field: 'student_number', old_value: 'SWB0001', new_value: 'SWB9001', actor_email: 'owner@example.com' },
    ]
    expect(await changes()).toEqual(earlier)
    expect((await db.query("select changed_at = '2026-11-30T10:00:00Z' as kept from public.student_changes order by id limit 1")).rows)
      .toEqual([{ kept: true }])

    await db.exec('set role service_role')
    const count = async () => (await db.query("select public.interview_question_count('intro_python') as count")).rows
    expect(await count()).toEqual([{ count: 9 }])
    await db.exec("select public.set_interview_question_count('intro_python', 7)")
    expect(await count()).toEqual([{ count: 7 }])
    await expect(db.query("select public.set_interview_question_count('intro_python', 2)")).rejects.toMatchObject({ code: '23514' })

    expect((await db.query("select public.set_student_number('owner@example.com', $1, 'SWB9002') as result", [binh])).rows)
      .toEqual([{ result: 'changed' }])
    expect(await changes()).toEqual([
      ...earlier,
      { student_id: binh, field: 'student_number', old_value: 'SWB0002', new_value: 'SWB9002', actor_email: 'owner@example.com' },
    ])

    // Deleting a student removes their changes and nobody else's.
    expect((await db.query('select public.delete_student_records($1) as result', [binh])).rows).toEqual([{ result: 'deleted' }])
    expect(await changes()).toEqual([earlier[1]])

    await db.exec('reset role; set role authenticated')
    await expect(db.query('select * from public.student_changes')).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})

// `supabase db push` sends each statement on its own and Postgres then refuses a bare LOCK TABLE
// (SQLSTATE 25P01). PGlite's `exec` sends the whole file at once, so running it does not show that.
it('has no LOCK TABLE outside a DO block in any migration', async () => {
  for (const name of (await readdir(migrations)).filter(name => name.endsWith('.sql'))) {
    expect(await readFile(new URL(name, migrations), 'utf8'), name).not.toMatch(/^lock table/im)
  }
})

it('takes a lock from a DO block sent on its own', async () => {
  const db = emptyDatabase()
  try {
    await db.exec('create table held (id int)')
    await expect(db.query('lock table held in access exclusive mode')).rejects.toMatchObject({ code: '25P01' })
    await db.query('do $$ begin lock table held in access exclusive mode; end $$')
  }
  finally {
    await db.close()
  }
})
