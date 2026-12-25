import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migration = new URL('../../../supabase/migrations/20261226040000_verify_shield_rule_settings.sql', import.meta.url)

it('keeps one row of rule settings that only the server can reach', async () => {
  const db = emptyDatabase()
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;')
    await db.exec(await readFile(migration, 'utf8'))
    await db.exec('set role service_role')
    await db.exec('insert into public.verify_shield_rule_settings default values')
    expect((await db.query('select * from public.verify_shield_rule_settings')).rows).toEqual([{ id: 1, disabled_rules: [], hint_step: 1 }])
    await expect(db.exec('update public.verify_shield_rule_settings set hint_step = 3')).rejects.toMatchObject({ code: '23514' })
    await expect(db.exec('insert into public.verify_shield_rule_settings (id) values (2)')).rejects.toMatchObject({ code: '23514' })
    await db.exec('reset role; set role authenticated')
    await expect(db.query('select * from public.verify_shield_rule_settings')).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
