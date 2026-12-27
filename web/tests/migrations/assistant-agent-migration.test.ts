import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { createAssistantUsageLogOnRpc } from '../../server/storage/assistant-usage-log'
import { rpcOn, supabaseStubs } from '../interview/pglite'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)

it('adds each Assistant call to its day, for the server only, and takes its own model name', async () => {
  const db = emptyDatabase()
  try {
    await db.exec(supabaseStubs)
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql'))) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }

    await db.exec('set role service_role')
    const log = createAssistantUsageLogOnRpc(rpcOn(db))
    expect(await log.totals(null)).toEqual({ calls: 0, failures: 0, inputTokens: 0, outputTokens: 0 })
    await log.record({ failed: false, inputTokens: 100, outputTokens: 10 })
    await log.record({ failed: true, inputTokens: 5, outputTokens: 0 })
    expect(await log.totals(null)).toEqual({ calls: 2, failures: 1, inputTokens: 105, outputTokens: 10 })
    expect((await db.query('select count(*)::int as days from public.assistant_usage')).rows).toEqual([{ days: 1 }])
    expect(await log.totals('2999-01-01T00:00:00.000Z')).toMatchObject({ calls: 0 })

    await db.exec(`
      insert into public.model_settings (provider, api_key, base_url, model_name, model_mode, teacher_model_name, co_learner_model_name, assistant_model_name)
      values ('real', 'test-key', 'https://api.deepseek.com', 'shared-model', 'perAgent', 'teacher', 'co-learner', 'assistant')
    `)
    await expect(db.query(`update public.model_settings set assistant_model_name = '  '`)).rejects.toMatchObject({ code: '23514' })

    await db.exec('reset role; set role authenticated')
    await expect(db.query('select * from public.assistant_usage')).rejects.toMatchObject({ code: '42501' })
    await expect(log.record({ failed: false, inputTokens: 1, outputTokens: 1 })).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
}, 60_000)
