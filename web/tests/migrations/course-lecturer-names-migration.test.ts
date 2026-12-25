import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261226050000_course_lecturer_names.sql'

it('names the lecturer of a course from their account, for the server only', async () => {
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
    for (const name of files.filter(name => name < migration)) await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    await db.exec(`
      insert into auth.users (id, email, raw_user_meta_data) values
        ('a11a11a1-1111-4111-8111-111111111111', 'an@example.com', '{"display_name": "An"}'),
        ('d44d44d4-4444-4444-8444-444444444444', 'lecturer@example.com', '{"display_name": "Lecturer"}');
    `)
    await db.exec(await readFile(new URL(migration, migrations), 'utf8'))
    await db.exec('set role service_role')
    expect((await db.query('select * from public.course_lecturers')).rows).toEqual([{ course_id: 'intro_python', name: 'Dr. Anthony' }])
    expect((await db.query("select display_name from public.students where id = 'a11a11a1-1111-4111-8111-111111111111'")).rows).toEqual([{ display_name: 'An' }])
    await db.exec('reset role; set role authenticated')
    await expect(db.query('select * from public.course_lecturers')).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
