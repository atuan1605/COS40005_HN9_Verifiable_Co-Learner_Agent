// Direct connections only. Linking the Supabase CLI, or using the pooler, is not
// how the rehearsed copy ran: the pooler cannot take a dump, and linking rotates a password.

export interface DirectDatabase {
  host: string
  port: string
  user: string
  password: string
  database: string
  ref: string
}

export function parseDirectDatabase(connectionString: string, ref: string, label: string): DirectDatabase {
  let parsed: URL
  try {
    parsed = new URL(connectionString.replace(/^postgres(?:ql)?:/i, 'http:'))
  } catch {
    throw new Error(`${label} is not a database URL.`)
  }
  const host = `db.${ref}.supabase.co`
  if (parsed.hostname !== host) throw new Error(`${label} must use the direct host ${host}.`)
  if (parsed.port !== '5432') throw new Error(`${label} must use port 5432.`)
  let user = ''
  let password = ''
  try {
    user = decodeURIComponent(parsed.username)
    password = decodeURIComponent(parsed.password)
  } catch {
    throw new Error(`${label} could not be read.`)
  }
  if (user !== 'postgres') throw new Error(`${label} must connect as postgres.`)
  if (!password) throw new Error(`${label} has no password.`)
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  if (database !== 'postgres') throw new Error(`${label} must use the postgres database.`)
  return { host, port: parsed.port, user, password, database, ref }
}
