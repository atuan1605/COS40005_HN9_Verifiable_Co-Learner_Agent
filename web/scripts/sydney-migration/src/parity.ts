import {
  countRows,
  countedTables,
  isMissingFunction,
  isMissingRelation,
  isPermissionDenied,
  loadAuthTimestamps,
  loadCatalogue,
  loadDecisionChain,
  loadMigrations,
  loadStorageTimestamps,
  loadWriteCounters,
  type Catalogue,
  type MigrationRow,
  type TableName,
} from './catalogue.ts'
import type { Project, StoredObject } from './project.ts'

export interface RowCount {
  schema: string
  table: string
  source: number | null
  destination: number | null
}

export interface Difference {
  kind: 'row-count' | 'rls' | 'policy' | 'function' | 'trigger' | 'grant' | 'sequence' | 'migration' | 'storage' | 'decision-chain'
  name: string
  detail: string
}

export interface DecisionChain {
  holds: boolean
  firstBrokenId: string | null
  error: string | null
}

export interface StoredObjectComparison {
  bucket: string
  path: string
  source: { size: number, sha256: string } | null
  destination: { size: number, sha256: string } | null
}

export interface ParityReport {
  equal: boolean
  rowCounts: RowCount[]
  storageObjects: StoredObjectComparison[]
  differences: Difference[]
  decisionChain: DecisionChain
}

export interface CounterRow {
  schema: string
  table: string
  inserts: number
  updates: number
  deletes: number
}

export interface FreezeSnapshot {
  tables: CounterRow[]
  latestAuthUserAt: string | null
  latestStorageObjectAt: string | null
}

export interface SnapshotComparison {
  equal: boolean
  differences: string[]
}

export async function checkParity(source: Project, destination: Project): Promise<ParityReport> {
  const rowCounts = await compareRowCounts(source, destination)
  const differences: Difference[] = rowCounts
    .filter(row => row.source !== row.destination)
    .map(row => ({ kind: 'row-count' as const, name: `${row.schema}.${row.table}`, detail: rowCountDetail(row) }))

  const [sourceCatalogue, destinationCatalogue] = await paired(source, destination, loadCatalogue)
  differences.push(...diffCatalogue(sourceCatalogue, destinationCatalogue))

  const [sourceMigrations, destinationMigrations] = await paired(source, destination, loadMigrationRows)
  differences.push(...diffMigrations(sourceMigrations, destinationMigrations))

  const storage = await diffStorage(source, destination)
  differences.push(...storage.differences)

  const decisionChain = await readDecisionChain(destination)
  if (!decisionChain.holds) {
    differences.push({
      kind: 'decision-chain',
      name: 'verify_decision_chain',
      detail: decisionChain.error ?? `first broken row ${decisionChain.firstBrokenId}`,
    })
  }

  differences.sort((left, right) => `${left.kind} ${left.name} ${left.detail}`.localeCompare(`${right.kind} ${right.name} ${right.detail}`))
  return { equal: differences.length === 0, rowCounts, storageObjects: storage.objects, differences, decisionChain }
}

export async function takeSnapshot(project: Project): Promise<FreezeSnapshot> {
  const counters = await loadWriteCounters(project)
  const auth = await loadAuthTimestamps(project)
  const storage = await loadStorageTimestamps(project)
  const authRow = auth[0] ?? {}
  const storageRow = storage[0] ?? {}
  return {
    tables: counters.map(row => ({
      schema: text(row.schema),
      table: text(row.table),
      inserts: counter(row.inserts),
      updates: counter(row.updates),
      deletes: counter(row.deletes),
    })).sort((left, right) => tableKey(left).localeCompare(tableKey(right))),
    latestAuthUserAt: latestTimestamp([authRow.created_at, authRow.updated_at, authRow.last_sign_in_at]),
    latestStorageObjectAt: latestTimestamp([storageRow.created_at, storageRow.updated_at]),
  }
}

export function compareSnapshots(earlier: FreezeSnapshot, later: FreezeSnapshot): SnapshotComparison {
  const differences: string[] = []
  const keys = [...new Set([...earlier.tables.map(tableKey), ...later.tables.map(tableKey)])].sort()
  for (const key of keys) {
    const before = earlier.tables.find(row => tableKey(row) === key)
    const after = later.tables.find(row => tableKey(row) === key)
    if (!before) differences.push(`${key} is missing from the earlier snapshot`)
    else if (!after) differences.push(`${key} is missing from the later snapshot`)
    else {
      for (const field of ['deletes', 'inserts', 'updates'] as const) {
        if (before[field] !== after[field]) differences.push(`${key} ${field} ${before[field]} -> ${after[field]}`)
      }
    }
  }
  if (earlier.latestAuthUserAt !== later.latestAuthUserAt) {
    differences.push(`latest auth user timestamp ${show(earlier.latestAuthUserAt)} -> ${show(later.latestAuthUserAt)}`)
  }
  if (earlier.latestStorageObjectAt !== later.latestStorageObjectAt) {
    differences.push(`latest storage object timestamp ${show(earlier.latestStorageObjectAt)} -> ${show(later.latestStorageObjectAt)}`)
  }
  return { equal: differences.length === 0, differences }
}

async function compareRowCounts(source: Project, destination: Project): Promise<RowCount[]> {
  const [sourceTables, destinationTables] = await Promise.all([countedTables(source), countedTables(destination)])
  const tables = unionTables(sourceTables, destinationTables)
  const [sourceCounts, destinationCounts] = await Promise.all([
    countRows(source, tables.filter(table => hasTable(sourceTables, table))),
    countRows(destination, tables.filter(table => hasTable(destinationTables, table))),
  ])
  return tables.map(table => {
    const key = `${table.schema}.${table.table}`
    return {
      schema: table.schema,
      table: table.table,
      source: sourceCounts.has(key) ? sourceCounts.get(key) ?? null : null,
      destination: destinationCounts.has(key) ? destinationCounts.get(key) ?? null : null,
    }
  })
}

function unionTables(source: TableName[], destination: TableName[]): TableName[] {
  const seen = new Map<string, TableName>()
  for (const table of [...source, ...destination]) seen.set(`${table.schema}.${table.table}`, table)
  return [...seen.values()].sort((left, right) => `${left.schema}.${left.table}`.localeCompare(`${right.schema}.${right.table}`))
}

function hasTable(tables: TableName[], wanted: TableName): boolean {
  return tables.some(table => table.schema === wanted.schema && table.table === wanted.table)
}

function rowCountDetail(row: RowCount): string {
  if (row.source == null) return 'only on destination'
  if (row.destination == null) return 'only on source'
  return `source ${row.source}, destination ${row.destination}`
}

function diffCatalogue(source: Catalogue, destination: Catalogue): Difference[] {
  return [
    ...diffMap('rls', source.rls, destination.rls),
    ...diffMap('policy', source.policies, destination.policies),
    ...diffMap('function', source.functions, destination.functions),
    ...diffMap('trigger', source.triggers, destination.triggers),
    ...diffMap('grant', source.grants, destination.grants),
    ...diffMap('sequence', source.sequences, destination.sequences),
  ]
}

function diffMap(kind: Difference['kind'], source: Map<string, string>, destination: Map<string, string>): Difference[] {
  const names = [...new Set([...source.keys(), ...destination.keys()])].sort()
  const differences: Difference[] = []
  for (const name of names) {
    const left = source.get(name)
    const right = destination.get(name)
    if (left === undefined) differences.push({ kind, name, detail: 'only on destination' })
    else if (right === undefined) differences.push({ kind, name, detail: 'only on source' })
    else if (left !== right) differences.push({ kind, name, detail: describeChange(left, right) })
  }
  return differences
}

function describeChange(left: string, right: string): string {
  return `${left} -> ${right}`
}

async function loadMigrationRows(project: Project): Promise<MigrationRow[]> {
  try {
    return await loadMigrations(project)
  } catch (error) {
    if (isMissingRelation(error)) return []
    throw error
  }
}

function diffMigrations(source: MigrationRow[], destination: MigrationRow[]): Difference[] {
  const sourceByVersion = new Map(source.map(row => [row.version, row]))
  const destinationByVersion = new Map(destination.map(row => [row.version, row]))
  const versions = [...new Set([...sourceByVersion.keys(), ...destinationByVersion.keys()])].sort()
  const differences: Difference[] = []
  for (const version of versions) {
    const left = sourceByVersion.get(version)
    const right = destinationByVersion.get(version)
    if (!left) differences.push({ kind: 'migration', name: version, detail: `only on destination (${right?.name ?? 'unnamed'})` })
    else if (!right) differences.push({ kind: 'migration', name: version, detail: `only on source (${left.name || 'unnamed'})` })
    else {
      const changed = migrationFields(left, right)
      if (changed.length) differences.push({ kind: 'migration', name: version, detail: changed.join(', ') })
    }
  }
  return differences
}

function migrationFields(left: MigrationRow, right: MigrationRow): string[] {
  const fields: Array<[string, string, string]> = [
    ['name', left.name, right.name],
    ['statements', left.statements, right.statements],
    ['created_by', left.createdBy, right.createdBy],
    ['idempotency_key', left.idempotencyKey, right.idempotencyKey],
    ['rollback', left.rollback, right.rollback],
  ]
  const label: Record<string, string> = {
    name: 'name differs',
    statements: 'statements differ',
    created_by: 'created_by differs',
    idempotency_key: 'idempotency_key differs',
    rollback: 'rollback differs',
  }
  return fields.filter(([, before, after]) => before !== after).map(([field]) => label[field] ?? field)
}

async function diffStorage(source: Project, destination: Project): Promise<{ differences: Difference[], objects: StoredObjectComparison[] }> {
  const sourceObjects = await storageList(source)
  const destinationObjects = await storageList(destination)
  const objects = comparedObjects(sourceObjects.objects, destinationObjects.objects)
  const differences: Difference[] = []
  if (sourceObjects.error) differences.push({ kind: 'storage', name: 'source', detail: sourceObjects.error })
  if (destinationObjects.error) differences.push({ kind: 'storage', name: 'destination', detail: destinationObjects.error })
  if (!sourceObjects.error && !destinationObjects.error) {
    for (const object of objects) {
      const name = `${object.bucket}/${object.path}`
      if (!object.source && object.destination) differences.push({ kind: 'storage', name, detail: `only on destination (${showStored(object.destination)})` })
      else if (object.source && !object.destination) differences.push({ kind: 'storage', name, detail: `only on source (${showStored(object.source)})` })
      else if (object.source && object.destination && (object.source.size !== object.destination.size || object.source.sha256 !== object.destination.sha256)) {
        differences.push({ kind: 'storage', name, detail: `${showStored(object.source)} -> ${showStored(object.destination)}` })
      }
    }
  }
  return { differences, objects }
}

function comparedObjects(source: StoredObject[], destination: StoredObject[]): StoredObjectComparison[] {
  const compared = new Map<string, StoredObjectComparison>()
  for (const object of source) {
    compared.set(`${object.bucket}/${object.path}`, {
      bucket: object.bucket,
      path: object.path,
      source: { size: object.size, sha256: object.sha256 },
      destination: null,
    })
  }
  for (const object of destination) {
    const key = `${object.bucket}/${object.path}`
    const existing = compared.get(key)
    const side = { size: object.size, sha256: object.sha256 }
    if (existing) existing.destination = side
    else compared.set(key, { bucket: object.bucket, path: object.path, source: null, destination: side })
  }
  return [...compared.values()].sort((left, right) => `${left.bucket}/${left.path}`.localeCompare(`${right.bucket}/${right.path}`))
}

function showStored(object: { size: number, sha256: string }): string {
  return `size ${object.size}, sha256 ${object.sha256}`
}

async function storageList(project: Project): Promise<{ objects: StoredObject[], error: string | null }> {
  try {
    const objects = await project.storageObjects()
    const seen = new Set<string>()
    for (const object of objects) {
      const key = `${object.bucket}/${object.path}`
      if (seen.has(key)) throw new Error(`Storage listed ${object.bucket}/${object.path} twice.`)
      seen.add(key)
    }
    return { objects, error: null }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Storage could not be listed.'
    return { objects: [], error: message }
  }
}

async function readDecisionChain(destination: Project): Promise<DecisionChain> {
  try {
    const rows = await loadDecisionChain(destination)
    const broken = rows[0]?.broken_id
    if (broken == null) return { holds: true, firstBrokenId: null, error: null }
    return { holds: false, firstBrokenId: text(broken), error: null }
  } catch (error) {
    if (isMissingFunction(error)) {
      return { holds: false, firstBrokenId: null, error: 'verify_decision_chain() does not exist on the destination' }
    }
    if (isPermissionDenied(error)) {
      return { holds: false, firstBrokenId: null, error: 'verify_decision_chain() is not executable on the destination' }
    }
    throw error
  }
}

async function paired<T>(source: Project, destination: Project, load: (project: Project) => Promise<T>): Promise<[T, T]> {
  return Promise.all([load(source), load(destination)])
}

function tableKey(row: { schema: string, table: string }): string {
  return `${row.schema}.${row.table}`
}

function counter(value: unknown): number {
  if (value == null) return 0
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(number)) throw new Error('Expected a write counter from the database.')
  return number
}

function latestTimestamp(values: unknown[]): string | null {
  const stamps = values.map(timestamp).filter((value): value is string => value != null).sort()
  return stamps.at(-1) ?? null
}

function timestamp(value: unknown): string | null {
  if (value == null || value === '') return null
  const date = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

function text(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'number') return String(value)
  return value == null ? '' : String(value)
}

function show(value: string | null): string {
  return value ?? 'null'
}
