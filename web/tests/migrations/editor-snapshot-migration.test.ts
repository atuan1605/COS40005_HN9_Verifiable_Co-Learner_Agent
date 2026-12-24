import { readFile, readdir } from 'node:fs/promises'
import type { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const student = 'c33c33c3-3333-4333-8333-333333333333'

async function migrated() {
  const db = emptyDatabase()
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
  return db
}

function insertSnapshot(db: PGlite, exerciseId = 'say_hello', hash = '9b2f7c41', payload: Record<string, unknown> = {}) {
  return db.query(
    `insert into public.activity_log (student_id, course_id, event_type, payload)
     values ($1, 'intro_python', 'editor_snapshot', $2::jsonb)`,
    [student, JSON.stringify({ moduleId: 'getting_started', exerciseId, hash, ...payload })],
  )
}

describe('the editor snapshot event', () => {
  it('accepts editor_snapshot and refuses the same hash for the same exercise', async () => {
    const db = await migrated()
    try {
      await insertSnapshot(db)
      await expect(insertSnapshot(db)).rejects.toMatchObject({ code: '23505' })
      await insertSnapshot(db, 'join_words')
      expect((await db.query('select count(*)::int as count from public.activity_log')).rows)
        .toEqual([{ count: 2 }])
    }
    finally {
      await db.close()
    }
  })

  it('keeps no snapshot code in any column and refuses a payload that carries code', async () => {
    const db = await migrated()
    try {
      const columns = (await db.query(
        `select column_name from information_schema.columns
         where table_schema = 'public' and table_name = 'activity_log'`,
      )).rows.map(row => row.column_name as string)
      expect(columns).not.toContain('code')
      expect(columns).not.toContain('draft')
      expect(columns).not.toContain('keystrokes')

      await expect(insertSnapshot(db, 'say_hello', 'abc12345', { code: 'def hello(name): pass' }))
        .rejects.toMatchObject({ code: '23514' })
    }
    finally {
      await db.close()
    }
  })
})
