import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261227020000_lecturer_department.sql'

const an = 'a11a11a1-1111-4111-8111-111111111111'
const lecturer = 'd44d44d4-4444-4444-8444-444444444444'

it('keeps department empty until chosen, holds it to the three and shows it to the server only', async () => {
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
        ('${an}', 'an@example.com', '{"display_name": "An"}'),
        ('${lecturer}', 'lecturer@example.com', '{"display_name": "Dr. Anthony"}');
    `)
    await db.exec(await readFile(new URL(migration, migrations), 'utf8'))

    expect((await db.query('select department from public.students')).rows).toEqual([{ department: null }, { department: null }])

    await db.exec('set role service_role')
    const view = () => db.query('select * from public.course_lecturers')
    expect((await view()).rows).toEqual([{ course_id: 'intro_python', name: 'Dr. Anthony', department: null }])

    const choose = (department: string) => db.query('update public.students set department = $1 where id = $2', [department, lecturer])
    for (const department of ['Computer Science', 'Business', 'Media']) {
      await choose(department)
      expect((await view()).rows).toEqual([{ course_id: 'intro_python', name: 'Dr. Anthony', department }])
    }
    for (const refused of ['Physics', '', 'media']) {
      await expect(choose(refused)).rejects.toMatchObject({ code: '23514' })
    }

    await db.exec('reset role; set role anon')
    await expect(view()).rejects.toMatchObject({ code: '42501' })

    await db.exec('reset role; set role authenticated')
    await expect(view()).rejects.toMatchObject({ code: '42501' })
    await expect(db.query("update public.students set department = 'Media' where id = $1", [an])).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
