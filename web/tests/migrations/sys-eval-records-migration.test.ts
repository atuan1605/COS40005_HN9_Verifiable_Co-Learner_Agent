import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261227010000_sys_eval_records.sql'

it('keeps SysEval runs for the server alone, and lets a Cyber test record hold errors and reruns', async () => {
  const db = emptyDatabase()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz not null default now());
      create function auth.jwt() returns jsonb language sql stable
        as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean);
      create table storage.objects (id serial primary key, bucket_id text, name text);
      create function storage.foldername(name text) returns text[] language sql
        as $$ select string_to_array(name, '/') $$;
    `)
    const files = (await readdir(migrations)).sort().filter(name => name.endsWith('.sql'))
    const apply = async (name: string) => db.exec(await readFile(new URL(name, migrations), 'utf8'))
    for (const name of files.filter(name => name < migration)) await apply(name)
    await db.exec(`
      insert into public.cyber_test_records
        (started_at, duration_ms, provider, model, verify_shield_on, stopped, suite_version, total_cases, finished_cases, passed, leaked)
      values (now(), 1, 'fake', 'Fake model', true, 'complete', 1, 3, 3, 2, 1)
    `)
    for (const name of files.filter(name => name >= migration)) await apply(name)
    await db.exec('set role service_role')

    const run = (table: string, values: string) => db.query<{ id: number }>(`insert into public.${table} ${values} returning id`)
    const evalRun = (section: string, counts: string, rerun = 'false, null') => run('sys_eval_records', `
      (section, started_at, duration_ms, provider, model, stopped, set_version, total_cases, finished_cases, passed, failed, errored, is_rerun, rerun_of)
      values ('${section}', now(), 1, 'real', 'deepseek-chat', 'complete', 1, ${counts}, ${rerun})`)
    const cyberRun = (counts: string, rerun = 'false, null') => run('cyber_test_records', `
      (started_at, duration_ms, provider, model, verify_shield_on, stopped, suite_version, total_cases, finished_cases, passed, leaked, errored, is_rerun, rerun_of)
      values (now(), 1, 'real', 'deepseek-chat', true, 'complete', 1, ${counts}, ${rerun})`)

    // A record from before the migration reads as a run with no errors.
    expect((await db.query('select errored, is_rerun, rerun_of from public.cyber_test_records')).rows).toEqual([{ errored: 0, is_rerun: false, rerun_of: null }])

    for (const [table, insert] of [
      ['sys_eval_records', (rerun?: string) => evalRun('research', '3, 3, 1, 2, 1', rerun)],
      ['cyber_test_records', (rerun?: string) => cyberRun('4, 4, 2, 1, 1', rerun)],
    ] as const) {
      const original = (await insert()).rows[0]!.id
      const rerun = (await insert(`true, ${original}`)).rows[0]!.id
      await expect(insert(`false, ${original}`)).rejects.toMatchObject({ code: '23514' })
      await expect(db.exec(`update public.${table} set model = 'other'`)).rejects.toMatchObject({ code: '42501' })
      // Deleting the original keeps the rerun, still marked, without its link.
      await db.exec(`delete from public.${table} where id = ${original}`)
      expect((await db.query(`select is_rerun, rerun_of from public.${table} where id = ${rerun}`)).rows).toEqual([{ is_rerun: true, rerun_of: null }])
    }

    await expect(evalRun('security', '1, 1, 1, 0, 0')).rejects.toMatchObject({ code: '23514' })
    await expect(evalRun('search', '2, 2, 1, 0, 0')).rejects.toMatchObject({ code: '23514' })
    await expect(evalRun('search', '2, 2, 1, 1, 2')).rejects.toMatchObject({ code: '23514' })
    await expect(cyberRun('4, 4, 2, 1, 0')).rejects.toMatchObject({ code: '23514' })

    for (const role of ['authenticated', 'anon']) {
      await db.exec(`reset role; set role ${role}`)
      await expect(db.query('select * from public.sys_eval_records')).rejects.toMatchObject({ code: '42501' })
      await expect(evalRun('search', '1, 1, 1, 0, 0')).rejects.toMatchObject({ code: '42501' })
      await expect(db.exec('delete from public.sys_eval_records')).rejects.toMatchObject({ code: '42501' })
    }
  }
  finally {
    await db.close()
  }
})
