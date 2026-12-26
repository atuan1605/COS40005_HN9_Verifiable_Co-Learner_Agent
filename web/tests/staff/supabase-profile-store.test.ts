import { afterEach, expect, it, vi } from 'vitest'
import { createSupabaseProfileStore } from '../../server/storage/supabase-profile-store'

afterEach(() => vi.unstubAllGlobals())

const row = { display_name: 'Lan', student_number: null, campus: null, picture_path: null, editor_observation: false, teacher_check_ins: true }
const store = (rows: unknown[]) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(rows)))
  return createSupabaseProfileStore({ url: 'http://supabase.test', secretKey: 'key' })
}

it('opens the profile of a lecturer, who has no Student number', async () => {
  expect(await store([row]).read('lecturer')).toMatchObject({ displayName: 'Lan', studentNumber: null })
})

it('refuses an account with no profile', async () => {
  await expect(store([]).read('nobody')).rejects.toThrow('That student has no profile.')
})
