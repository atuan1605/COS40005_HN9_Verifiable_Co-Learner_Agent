import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

it('keeps an existing singleton shared and requires two model names for per-agent settings', async () => {
  const db = emptyDatabase()
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;')
    await db.exec(await readFile(new URL('../../../supabase/migrations/20261111034558_create_model_settings.sql', import.meta.url), 'utf8'))
    await db.exec(`
      revoke all on public.model_settings from anon, authenticated;
      insert into public.model_settings (provider, api_key, base_url, model_name)
      values ('real', 'test-key', 'https://api.deepseek.com', 'existing-model');
    `)
    await db.exec(await readFile(new URL('../../../supabase/migrations/20261201113200_configure_per_agent_model_names.sql', import.meta.url), 'utf8'))
    await db.exec('set role service_role')

    const models = () => db.query('select model_mode, model_name, teacher_model_name, co_learner_model_name from public.model_settings')
    expect((await models()).rows).toEqual([{
      model_mode: 'shared', model_name: 'existing-model', teacher_model_name: null, co_learner_model_name: null,
    }])
    await expect(db.query("update public.model_settings set model_mode = 'perAgent', teacher_model_name = 'teacher'"))
      .rejects.toMatchObject({ code: '23514' })
    await expect(db.query("update public.model_settings set model_mode = 'perAgent', teacher_model_name = 'teacher', co_learner_model_name = '   '"))
      .rejects.toMatchObject({ code: '23514' })
    await db.query("update public.model_settings set model_mode = 'perAgent', teacher_model_name = 'teacher', co_learner_model_name = 'co-learner'")
    expect((await models()).rows).toEqual([{
      model_mode: 'perAgent', model_name: 'existing-model', teacher_model_name: 'teacher', co_learner_model_name: 'co-learner',
    }])
    await expect(db.query("update public.model_settings set provider = 'fake'")).rejects.toMatchObject({ code: '23514' })
    await db.exec('set role authenticated')
    await expect(models()).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
