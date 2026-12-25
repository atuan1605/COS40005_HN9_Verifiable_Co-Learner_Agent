import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migration = (name: string) => readFile(new URL(`../../../supabase/migrations/${name}`, import.meta.url), 'utf8')

async function database() {
  const db = emptyDatabase()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table public.decisions (
      id bigint generated always as identity primary key,
      agent text not null,
      verdict text,
      constraint decisions_agent check (agent in ('teacher', 'co_learner')),
      constraint decisions_verdict check (verdict in ('allow', 'block', 'downgrade', 'trim')),
      constraint decisions_trim_is_co_learner check (verdict is distinct from 'trim' or agent = 'co_learner')
    );
  `)
  await db.exec(await migration('20261111034558_create_model_settings.sql'))
  await db.exec(await migration('20261201113200_configure_per_agent_model_names.sql'))
  // Settings saved before there was an Interviewer.
  await db.exec(`
    insert into public.model_settings (provider, api_key, base_url, model_name, model_mode, teacher_model_name, co_learner_model_name)
    values ('real', 'test-key', 'https://api.deepseek.com', 'shared-model', 'perAgent', 'teacher', 'co-learner');
  `)
  await db.exec(await migration('20261226020000_interviewer_agent.sql'))
  return db
}

it('lets the decision log name the Interviewer, whose analysis can be trimmed', async () => {
  const db = await database()
  try {
    await db.exec(`insert into public.decisions (agent, verdict) values ('interviewer', 'allow'), ('interviewer', 'block'), ('interviewer', 'trim'), ('co_learner', 'trim')`)
    await expect(db.exec(`insert into public.decisions (agent, verdict) values ('teacher', 'trim')`)).rejects.toThrow()
    await expect(db.exec(`insert into public.decisions (agent, verdict) values ('somebody', 'allow')`)).rejects.toThrow()
  }
  finally {
    await db.close()
  }
})

it('adds the Interviewer model name, null on older rows and never blank', async () => {
  const db = await database()
  try {
    const name = async () => (await db.query('select interviewer_model_name from public.model_settings')).rows
    const set = (values: string) => db.query(`update public.model_settings set ${values}`)
    expect(await name()).toEqual([{ interviewer_model_name: null }])
    await set(`interviewer_model_name = 'interviewer'`)
    expect(await name()).toEqual([{ interviewer_model_name: 'interviewer' }])
    await expect(set(`interviewer_model_name = '  '`)).rejects.toMatchObject({ code: '23514' })
    await expect(set(`model_mode = 'shared', teacher_model_name = null, co_learner_model_name = null`)).rejects.toMatchObject({ code: '23514' })
    await set(`model_mode = 'shared', teacher_model_name = null, co_learner_model_name = null, interviewer_model_name = null`)
  }
  finally {
    await db.close()
  }
})
