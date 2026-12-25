import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261226060000_daily_plans.sql'

it('keeps one Daily plan per student, course and day, for the server only, and drops it with the student', async () => {
  const db = emptyDatabase()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.students (id uuid primary key);
      create table public.courses (id text primary key);
      insert into public.students values ('00000000-0000-4000-8000-000000000002');
      insert into public.courses values ('intro_python');
    `)
    expect((await readdir(migrations))).toContain(migration)
    await db.exec(await readFile(new URL(migration, migrations), 'utf8'))
    const insert = (day: string, steps = '[{"moduleId":"loops","kind":"materials","ref":""}]', source = 'teacher') => db.exec(`
      insert into public.daily_plans (student_id, course_id, day, steps, source)
      values ('00000000-0000-4000-8000-000000000002', 'intro_python', '${day}', '${steps}', '${source}');
    `)
    const rows = async () => (await db.query('select day from public.daily_plans')).rows

    await insert('2027-03-01')
    await insert('2027-03-02')
    await expect(insert('2027-03-01')).rejects.toThrow('daily_plans_student_course_day')
    await expect(insert('2027-03-03', '[]')).rejects.toThrow('daily_plans_steps')
    await expect(insert('2027-03-03', '{}')).rejects.toThrow('daily_plans_steps')
    await expect(insert('2027-03-03', '[1,2,3,4]')).rejects.toThrow('daily_plans_steps')
    await expect(insert('2027-03-03', '[1]', 'student')).rejects.toThrow('daily_plans_source')
    expect(await rows()).toHaveLength(2)

    const privileges = await db.query<{ acl: string }>(`
      select unnest(relacl)::text as acl from pg_class where relname = 'daily_plans'
    `)
    const granted = privileges.rows.map(row => row.acl.split('/')[0]!)
    expect(granted).toContain('service_role=ar')
    expect(granted.some(grant => grant.startsWith('anon=') || grant.startsWith('authenticated='))).toBe(false)

    await db.exec('delete from public.students')
    expect(await rows()).toEqual([])
  }
  finally {
    await db.close()
  }
})
