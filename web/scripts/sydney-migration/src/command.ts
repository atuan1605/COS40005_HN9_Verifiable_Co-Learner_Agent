import { spawn } from 'node:child_process'
import { redact } from './env.ts'

export function runCommand(command: string, args: string[], env: NodeJS.ProcessEnv, secrets: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env })
    let stderr = ''
    child.stderr.on('data', chunk => { stderr += String(chunk) })
    child.on('error', error => {
      const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
      if (code === 'ENOENT') {
        reject(new Error(`Install PostgreSQL 17 or newer client tools. Missing ${command}.`))
        return
      }
      reject(new Error(redact(error.message, secrets)))
    })
    child.on('close', code => {
      if (code === 0) resolve()
      else reject(new Error(redact(`${command} exited ${code}: ${stderr.slice(0, 500)}`, secrets)))
    })
  })
}

export function clientEnvironment(database: {
  host: string
  port: string
  user: string
  database: string
}, passFile: string, readOnly: boolean): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PGHOST: database.host,
    PGPORT: database.port,
    PGUSER: database.user,
    PGDATABASE: database.database,
    PGPASSFILE: passFile,
    PGSSLMODE: 'require',
    PGOPTIONS: readOnly ? '-c default_transaction_read_only=on' : '',
  }
}

export function pgPassLine(database: { host: string, port: string, database: string, user: string, password: string }): string {
  const field = (value: string) => value.replaceAll('\\', '\\\\').replaceAll(':', '\\:')
  return `${field(database.host)}:${database.port}:${field(database.database)}:${field(database.user)}:${field(database.password)}\n`
}
