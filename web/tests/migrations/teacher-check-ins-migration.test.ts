import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)

const an = 'c33c33c3-3333-4333-8333-333333333333'
const binh = 'd44d44d4-4444-4444-8444-444444444444'

it('starts Teacher check-ins on and keeps the setting on the student profile', async () => {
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
    for (const name of files) await db.exec(await readFile(new URL(name, migrations), 'utf8'))

    await db.exec(`
      insert into auth.users (id, email, raw_user_meta_data) values
        ('${an}', 'an@example.com', '{"display_name": "An"}'),
        ('${binh}', 'binh@example.com', '{"display_name": "Binh"}');
    `)

    // On until the student chooses, for every new profile.
    expect((await db.query('select id, teacher_check_ins from public.students order by display_name')).rows)
      .toEqual([
        { id: an, teacher_check_ins: true },
        { id: binh, teacher_check_ins: true },
      ])

    await db.query('update public.students set teacher_check_ins = false where id = $1', [an])
    expect((await db.query('select id, teacher_check_ins from public.students order by display_name')).rows)
      .toEqual([
        { id: an, teacher_check_ins: false },
        { id: binh, teacher_check_ins: true },
      ])

    // The server key writes the setting; a student has no privilege on the table.
    await db.exec('set role authenticated')
    await expect(db.query('update public.students set teacher_check_ins = false where id = $1', [binh]))
      .rejects.toMatchObject({ code: '42501' })
    await expect(db.query('select teacher_check_ins from public.students')).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
