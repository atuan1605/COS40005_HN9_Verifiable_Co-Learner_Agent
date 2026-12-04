// Creates test students in bulk: 100 by default, or the count given as the first argument.
// Each one is a real account, created through the auth admin API, so the database triggers give it
// a students row, a student number and an enrolment in intro_python, as for anyone who signs up.
// The script then sets a campus, spread across the four campuses.
//
// Seed accounts are named seed-student-001@example.com, seed-student-002@example.com, and so on.
// scripts/remove-seed-students.ts finds them by that name. An account that already exists is
// skipped, so running the script again only fills in what is missing.
//
// Every seed account has the password in SEED_STUDENT_PASSWORD, or seed-student-password.
//
//   pnpm students:seed          # 100 students
//   pnpm students:seed 20       # 20 students
//
// It reads NUXT_PUBLIC_SUPABASE_URL and NUXT_SUPABASE_SECRET_KEY from the environment or web/.env.
import { createClient } from '@supabase/supabase-js'
import { seedEmailPattern, seedStudentEmail, supabaseConfig } from './seed-students-shared'

const count = Number(process.argv[2] ?? 100)
if (!Number.isInteger(count) || count < 1 || count > 999) {
  throw new Error('The count must be a whole number from 1 to 999.')
}
const password = process.env.SEED_STUDENT_PASSWORD ?? 'seed-student-password'

const familyNames = ['Nguyen', 'Tran', 'Le', 'Pham', 'Hoang', 'Vu', 'Vo', 'Dang', 'Bui', 'Do', 'Ho', 'Ngo', 'Duong', 'Ly']
const givenNames = [
  'An', 'Binh', 'Chi', 'Dung', 'Giang', 'Ha', 'Hai', 'Hanh', 'Hieu', 'Hoa', 'Hung', 'Huong', 'Khanh', 'Lan',
  'Linh', 'Long', 'Mai', 'Minh', 'Nam', 'Ngoc', 'Phong', 'Phuong', 'Quan', 'Quynh', 'Son', 'Tam', 'Thao',
  'Thanh', 'Trang', 'Trung', 'Tuan', 'Uyen', 'Viet', 'Yen',
]
const campuses = ['Hanoi', 'Da Nang', 'Ho Chi Minh City', 'Can Tho'] as const

function displayName(index: number) {
  const family = familyNames[index % familyNames.length]
  const given = givenNames[(index * 7) % givenNames.length]
  return `${family} ${given}`
}

const { url, secretKey } = supabaseConfig()
const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })

const existing = await supabase.from('student_directory').select('email').ilike('email', seedEmailPattern)
if (existing.error) throw new Error(existing.error.message)
const taken = new Set(existing.data.map(row => row.email?.toLowerCase()))

let created = 0
let skipped = 0
for (let index = 1; index <= count; index++) {
  const email = seedStudentEmail(index)
  if (taken.has(email)) {
    skipped++
    continue
  }
  const account = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName(index) },
  })
  if (account.error) throw new Error(`${email}: ${account.error.message}`)

  const campus = campuses[index % campuses.length]
  const update = await supabase.from('students').update({ campus }).eq('id', account.data.user.id)
  if (update.error) throw new Error(`${email}: ${update.error.message}`)

  created++
  if (created % 10 === 0) console.log(`Created ${created} students…`)
}

console.log(`Done: ${created} created, ${skipped} already there. Password: ${password}`)
