// Recreate storage files on Sydney through the Storage API. Object ids are not
// kept: the app addresses files by path. Content type comes from the source object.
// A second run replaces the same paths. The Ireland project is only read.
//
//   npm run storage-copy

import { parseArgs } from 'node:util'
import { parseDirectDatabase } from './database-url.ts'
import { defaultEnvPath, loadMigrationEnv, redact } from './env.ts'
import { irelandProjectRef, projectApiUrl, sydneyProjectRef } from './projects.ts'
import { openSession, queryRows } from './session.ts'

interface StoredFile {
  bucket: string
  path: string
  contentType: string
}

interface Bucket {
  id: string
  name: string
  isPublic: boolean
}

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: { env: { type: 'string', default: defaultEnvPath } },
})

main().catch(error => {
  const message = error instanceof Error ? error.message : 'The storage copy failed.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
})

async function main(): Promise<void> {
  const env = await loadMigrationEnv(values.env)
  const sourceDb = parseDirectDatabase(env.sourceDbUrl, irelandProjectRef, 'SOURCE_DB_URL')
  const destinationDb = parseDirectDatabase(env.destDbUrl, sydneyProjectRef, 'DEST_DB_URL')
  const sourceUrl = projectApiUrl(irelandProjectRef)
  const destinationUrl = projectApiUrl(sydneyProjectRef)
  const source = await openSession(sourceDb, { readOnly: true, applicationName: 'sydney-storage-source', secrets: env.secrets })
  try {
    const buckets = (await queryRows(source, 'select id, name, public as is_public from storage.buckets order by id')).map(bucketRow)
    const files = (await queryRows(source, `
      select bucket_id, name, coalesce(metadata->>'mimetype', 'application/octet-stream') as content_type
      from storage.objects
      order by 1, 2
    `)).map(fileRow)
    if (destinationDb.ref !== sydneyProjectRef) throw new Error('Refusing to copy storage outside Sydney.')
    for (const bucket of buckets) await ensureBucket(destinationUrl, env.destSecretKey, bucket, env.secrets)
    for (const file of files) {
      const bytes = await download(sourceUrl, env.sourceSecretKey, file, env.secrets)
      await upload(destinationUrl, env.destSecretKey, file, bytes, env.secrets)
    }
    process.stdout.write(`Copied ${files.length} storage objects into ${buckets.length} buckets.\n`)
  } catch (error) {
    throw new Error(redact(error instanceof Error ? error.message : 'The storage copy failed.', env.secrets))
  } finally {
    await source.end().catch(() => undefined)
  }
}

function bucketRow(row: Record<string, unknown>): Bucket {
  return {
    id: text(row.id),
    name: text(row.name),
    isPublic: row.is_public === true || row.is_public === 't' || row.is_public === 'true',
  }
}

function fileRow(row: Record<string, unknown>): StoredFile {
  const path = text(row.name)
  if (!text(row.bucket_id) || !path || path.includes('..')) throw new Error('A storage object path was not usable.')
  return { bucket: text(row.bucket_id), path, contentType: text(row.content_type) || 'application/octet-stream' }
}

async function ensureBucket(url: string, secretKey: string, bucket: Bucket, secrets: string[]): Promise<void> {
  const created = await storageRequest(`${url}/storage/v1/bucket`, secretKey, 'POST', JSON.stringify({
    id: bucket.id,
    name: bucket.name,
    public: bucket.isPublic,
  }), 'application/json')
  if (created.status !== 200 && created.status !== 201) {
    const message = redact(created.bodyText.slice(0, 180), secrets)
    if (!message.toLowerCase().includes('already exists')) {
      throw new Error(`The bucket ${bucket.id} was not created (${created.status}).`)
    }
  }
  const updated = await storageRequest(`${url}/storage/v1/bucket/${encodeURIComponent(bucket.id)}`, secretKey, 'PUT', JSON.stringify({
    public: bucket.isPublic,
  }), 'application/json')
  if (updated.status !== 200) throw new Error(`The bucket ${bucket.id} was not updated (${updated.status}).`)
}

async function download(url: string, secretKey: string, file: StoredFile, secrets: string[]): Promise<Buffer> {
  const response = await storageRequest(objectUrl(url, file), secretKey, 'GET')
  if (response.status !== 200) throw new Error(redact(`Download failed for ${file.bucket}/${file.path} (${response.status}).`, secrets))
  return response.bytes
}

async function upload(url: string, secretKey: string, file: StoredFile, bytes: Buffer, secrets: string[]): Promise<void> {
  const response = await storageRequest(objectUrl(url, file), secretKey, 'POST', new Uint8Array(bytes), file.contentType, { 'x-upsert': 'true' })
  if (response.status !== 200 && response.status !== 201) {
    throw new Error(redact(`Upload failed for ${file.bucket}/${file.path} (${response.status}).`, secrets))
  }
}

function objectUrl(url: string, file: StoredFile): string {
  const path = file.path.split('/').map(segment => encodeURIComponent(segment)).join('/')
  return `${url}/storage/v1/object/${encodeURIComponent(file.bucket)}/${path}`
}

async function storageRequest(url: string, secretKey: string, method: string, body?: Uint8Array | string, contentType?: string, extra?: Record<string, string>): Promise<{
  status: number
  bytes: Buffer
  bodyText: string
}> {
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${secretKey}`)
  headers.set('apikey', secretKey)
  if (contentType) headers.set('Content-Type', contentType)
  for (const [name, value] of Object.entries(extra ?? {})) headers.set(name, value)
  const payload = body === undefined ? undefined : typeof body === 'string' ? body : blobFrom(body)
  const response = await fetch(url, { method, headers, body: payload, redirect: 'error', signal: AbortSignal.timeout(60_000) })
  const bytes = Buffer.from(await response.arrayBuffer())
  return { status: response.status, bytes, bodyText: bytes.toString('utf8') }
}

function blobFrom(bytes: Uint8Array): Blob {
  const copy = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(copy).set(bytes)
  return new Blob([copy])
}

function text(value: unknown): string {
  if (typeof value === 'string') return value
  if (value == null) return ''
  return String(value)
}
