import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

// The cutover keeps every credential in one file outside the repository.
// The checker requires each of them to be set and never prints the values.
export const defaultEnvPath = join(homedir(), '.colearner-migration.env')

export interface MigrationEnv {
  sourceDbUrl: string
  destDbUrl: string
  sourceSecretKey: string
  destSecretKey: string
  accessToken: string
  sourceUrl?: string
  destUrl?: string
  secrets: string[]
}

const requiredKeys = [
  'SOURCE_DB_URL',
  'DEST_DB_URL',
  'SOURCE_SECRET_KEY',
  'DEST_SECRET_KEY',
  'SUPABASE_ACCESS_TOKEN',
] as const

export function envFileIsPrivate(mode: number): boolean {
  return (mode & 0o077) === 0
}

export function redact(text: string, secrets: string[]): string {
  const needles = secrets.filter(secret => secret.length >= 8).sort((left, right) => right.length - left.length)
  let redacted = text
  for (const secret of needles) redacted = redacted.split(secret).join('[redacted]')
  return redacted
}

export function projectRef(connectionString: string): string {
  let parsed: URL
  try {
    parsed = new URL(connectionString.replace(/^postgres(?:ql)?:/i, 'http:'))
  } catch {
    throw new Error('The connection string is not a URL. Set SOURCE_URL or DEST_URL.')
  }
  let user = ''
  try {
    user = decodeURIComponent(parsed.username)
  } catch {
    throw new Error('The connection string does not name a Supabase project ref. Set SOURCE_URL or DEST_URL.')
  }
  if (user.startsWith('postgres.') && user.length > 'postgres.'.length) return user.slice('postgres.'.length)
  const host = parsed.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/)
  if (host?.[1]) return host[1]
  throw new Error('The connection string does not name a Supabase project ref. Set SOURCE_URL or DEST_URL.')
}

export function projectUrl(ref: string): string {
  if (!/^[a-z0-9]+$/.test(ref)) throw new Error('The Supabase project ref is not valid.')
  return `https://${ref}.supabase.co`
}

export function assertSupabaseUrl(url: string, name: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error(`${name} is not a Supabase project URL.`)
  }
  if (parsed.username || parsed.password) throw new Error(`${name} must not include a secret.`)
  if (parsed.protocol !== 'https:' || !/^([a-z0-9]+)\.supabase\.co$/.test(parsed.hostname)) {
    throw new Error(`${name} must be an https Supabase project URL.`)
  }
  return `${parsed.protocol}//${parsed.hostname}`
}

export async function loadMigrationEnv(path: string): Promise<MigrationEnv> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
    if (code === 'ENOENT') throw new Error(`The migration env file is missing: ${path}`)
    throw new Error('The migration env file cannot be read.')
  }
  const values = parseEnv(text)
  for (const key of requiredKeys) {
    if (!values[key]) throw new Error(`${key} is not set in the migration env file.`)
  }
  const sourceUrl = values.SOURCE_URL ? assertSupabaseUrl(values.SOURCE_URL, 'SOURCE_URL') : undefined
  const destUrl = values.DEST_URL ? assertSupabaseUrl(values.DEST_URL, 'DEST_URL') : undefined
  const sourceDbUrl = values.SOURCE_DB_URL ?? ''
  const destDbUrl = values.DEST_DB_URL ?? ''
  const sourceSecretKey = values.SOURCE_SECRET_KEY ?? ''
  const destSecretKey = values.DEST_SECRET_KEY ?? ''
  const accessToken = values.SUPABASE_ACCESS_TOKEN ?? ''
  return {
    sourceDbUrl,
    destDbUrl,
    sourceSecretKey,
    destSecretKey,
    accessToken,
    sourceUrl,
    destUrl,
    secrets: secretValues([sourceDbUrl, destDbUrl, sourceSecretKey, destSecretKey, accessToken, passwordOf(sourceDbUrl), passwordOf(destDbUrl)]),
  }
}

function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {}
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const body = line.startsWith('export ') ? line.slice('export '.length).trim() : line
    const separator = body.indexOf('=')
    if (separator === -1) continue
    const key = body.slice(0, separator).trim()
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) continue
    values[key] = unquote(body.slice(separator + 1).trim())
  }
  return values
}

function unquote(value: string): string {
  if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
    return value.slice(1, -1)
  }
  return value
}

function passwordOf(connectionString: string): string {
  try {
    return decodeURIComponent(new URL(connectionString.replace(/^postgres(?:ql)?:/i, 'http:')).password)
  } catch {
    return ''
  }
}

// Supabase shows the pooler URL with the password replaced by a placeholder.
// An empty or placeholder password means the SQL goes through the Management API
// with the access token, which does not need that database password.
export function hasDatabasePassword(connectionString: string): boolean {
  const password = passwordOf(connectionString)
  return password.length > 0 && !/your-password|\[password\]/i.test(password)
}

function secretValues(values: string[]): string[] {
  return [...new Set(values.filter(value => value.length >= 8))]
}
