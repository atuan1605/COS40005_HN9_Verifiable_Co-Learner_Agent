// Removes every student that scripts/seed-students.ts created: the accounts named
// seed-student-NNN@example.com. Each one goes through delete_student_records, the same function the
// administrator's delete uses, so its conversations, evidence, plans, decisions and logs go with it
// and the decision chain stays linked. No other account is touched.
//
//   pnpm students:remove
//
// It reads NUXT_PUBLIC_SUPABASE_URL and NUXT_SUPABASE_SECRET_KEY from the environment or web/.env.
import { createClient } from '@supabase/supabase-js'
import { seedEmailPattern, supabaseConfig } from './seed-students-shared'

const { url, secretKey } = supabaseConfig()
const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })

const seeded = await supabase.from('student_directory').select('id, email').ilike('email', seedEmailPattern)
if (seeded.error) throw new Error(seeded.error.message)
// ilike treats _ as a wildcard too, so check the exact shape before deleting anything.
const targets = seeded.data.filter(row => /^seed-student-\d{3}@example\.com$/i.test(row.email ?? ''))

if (targets.length === 0) {
  console.log('No seed students to remove.')
  process.exit(0)
}

let removed = 0
for (const { id, email } of targets) {
  const result = await supabase.rpc('delete_student_records', { target: id })
  if (result.error) throw new Error(`${email}: ${result.error.message}`)
  removed++
  if (removed % 10 === 0) console.log(`Removed ${removed} of ${targets.length}…`)
}

console.log(`Done: removed ${removed} seed students.`)
