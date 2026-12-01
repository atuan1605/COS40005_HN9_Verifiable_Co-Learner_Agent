import { createHash } from 'node:crypto'
import { redact } from './env.ts'
import type { StoredObject } from './project.ts'

interface Listed {
  name: string
  id: string | null
}

export async function hashedStorageObjects(supabaseUrl: string, secretKey: string, buckets: string[], secrets: string[]): Promise<StoredObject[]> {
  try {
    const objects: StoredObject[] = []
    for (const bucket of buckets) {
      const paths = await filePaths(supabaseUrl, secretKey, bucket)
      for (const path of paths) objects.push(await hashedObject(supabaseUrl, secretKey, bucket, path))
    }
    objects.sort((left, right) => `${left.bucket}/${left.path}`.localeCompare(`${right.bucket}/${right.path}`))
    return objects
  } catch (error) {
    throw scrub(error, secrets)
  }
}

async function filePaths(supabaseUrl: string, secretKey: string, bucket: string): Promise<string[]> {
  const files: string[] = []
  const seenPrefixes = new Set<string>()
  async function walk(prefix: string, depth: number): Promise<void> {
    if (depth > 20) throw new Error(`Storage list failed for bucket ${bucket}.`)
    if (seenPrefixes.has(prefix)) return
    seenPrefixes.add(prefix)
    let offset = 0
    for (;;) {
      const page = await listPage(supabaseUrl, secretKey, bucket, prefix, offset)
      for (const item of page) {
        if (!item.name || item.name.includes('/') || item.name === '.' || item.name === '..') {
          throw new Error(`Storage list failed for bucket ${bucket}.`)
        }
        const path = `${prefix}${item.name}`
        if (item.id == null) await walk(`${path}/`, depth + 1)
        else files.push(path)
      }
      if (page.length < 1000) break
      offset += page.length
    }
  }
  await walk('', 0)
  return files
}

async function listPage(supabaseUrl: string, secretKey: string, bucket: string, prefix: string, offset: number): Promise<Listed[]> {
  const response = await fetch(`${supabaseUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
    method: 'POST',
    redirect: 'error',
    headers: storageHeaders(secretKey),
    body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
  })
  if (!response.ok) throw new Error(`Storage list failed for bucket ${bucket} (${response.status}).`)
  const body: unknown = await response.json()
  if (!Array.isArray(body)) throw new Error(`Storage list failed for bucket ${bucket}.`)
  return body.map(item => {
    if (!item || typeof item !== 'object' || !('name' in item)) throw new Error(`Storage list failed for bucket ${bucket}.`)
    const record = item as { name?: unknown, id?: unknown }
    return { name: String(record.name), id: record.id == null ? null : String(record.id) }
  })
}

async function hashedObject(supabaseUrl: string, secretKey: string, bucket: string, path: string): Promise<StoredObject> {
  const encodedPath = path.split('/').map(segment => encodeURIComponent(segment)).join('/')
  const response = await fetch(`${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`, {
    redirect: 'error',
    headers: storageHeaders(secretKey),
  })
  if (!response.ok) throw new Error(`Storage download failed for ${bucket}/${path} (${response.status}).`)
  const bytes = Buffer.from(await response.arrayBuffer())
  return {
    bucket,
    path,
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }
}

function storageHeaders(secretKey: string): Headers {
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${secretKey}`)
  headers.set('apikey', secretKey)
  headers.set('Content-Type', 'application/json')
  return headers
}

function scrub(error: unknown, secrets: string[]): Error {
  const message = error instanceof Error ? error.message : 'Storage could not be listed.'
  return new Error(redact(message, secrets))
}
