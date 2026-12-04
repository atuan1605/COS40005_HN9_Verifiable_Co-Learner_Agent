import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Both seed scripts agree on these names: remove-seed-students.ts deletes only accounts whose
// email matches the pattern, so a real student can never be caught by it.
export function seedStudentEmail(index: number) {
  return `seed-student-${String(index).padStart(3, '0')}@example.com`
}

export const seedEmailPattern = 'seed-student-%@example.com'

// The environment wins; web/.env fills in what it leaves out.
export function supabaseConfig() {
  const fromFile: Record<string, string> = {}
  try {
    const text = readFileSync(fileURLToPath(new URL('../.env', import.meta.url)), 'utf8')
    for (const line of text.split('\n')) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
      if (match) fromFile[match[1]!] = match[2]!.replace(/^(['"])(.*)\1$/, '$2')
    }
  }
  catch {
    // No .env file: the environment alone has to carry the values.
  }
  const url = process.env.NUXT_PUBLIC_SUPABASE_URL ?? fromFile.NUXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.NUXT_SUPABASE_SECRET_KEY ?? fromFile.NUXT_SUPABASE_SECRET_KEY
  if (!url || !secretKey) throw new Error('Set NUXT_PUBLIC_SUPABASE_URL and NUXT_SUPABASE_SECRET_KEY.')
  return { url, secretKey }
}
