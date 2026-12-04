import { modelAddressLocked, resolveModelChoice, testConnection, UnusableSettingsError, type ConnectionReport, type ModelSettings } from '../language-model'
import type { DecisionChain, DecisionLogStore, DecisionQuery, DecisionRecord } from '../storage/decision-log'
import type { ModelSettingsStore } from '../storage/model-settings-store'
import type { StaffAccessLog, StaffAccessRow } from '../storage/staff-access-log'
import type { CourseStore } from '../storage/course-store'
import { moduleName } from '../course'
import type { AdminStudent, StudentDirectoryStore } from '../storage/student-directory'
import type { StaffAccessEntry } from '../../shared/staff-review'
import type { CoLearnerRunOverview, CoLearnerRunTotals } from '../../shared/co-learner-run-log'
import type { TeacherRunOverview, TeacherRunTotals } from '../../shared/teacher-run-log'
import type { TeacherRunLog } from '../storage/teacher-run-log'
import type { CoLearnerRunLog } from '../storage/co-learner-run-log'
import { verifyShieldEnabled, type VerifyShieldStore } from '../verify-shield'
import type { AsyncCoLearnerSetting } from '../storage/async-co-learner-setting'
import type { EventQueue, LearningEventQueueStats } from '../co-learner'
import { campusRule, isCampus, type Campus } from '../../shared/campus'
import { isStudentNumber, studentNumberRule } from '../../shared/student-number'
import type { ModelMode, ModelSettingsView } from '../../shared/model-settings'

export class SignInRequiredError extends Error {
  readonly statusCode = 401

  constructor() {
    super('Sign in required')
    this.name = 'SignInRequiredError'
  }
}

export class ProductOwnerRequiredError extends Error {
  readonly statusCode = 403

  constructor() {
    super('Administrator access required')
    this.name = 'ProductOwnerRequiredError'
  }
}

export class ModelSettingsError extends Error {
  readonly statusCode = 400

  constructor(message: string) {
    super(message)
    this.name = 'ModelSettingsError'
  }
}

export class AdminRequestError extends Error {
  readonly statusCode = 400

  constructor(message: string) {
    super(message)
    this.name = 'AdminRequestError'
  }
}

export class AdminNotFoundError extends Error {
  readonly statusCode = 404

  constructor() {
    super('Student not found')
    this.name = 'AdminNotFoundError'
  }
}

export interface AdminRequest {
  email: string | null
  adminEmails: string
  env: ModelSettings
  store: ModelSettingsStore
  decisions?: DecisionLogStore
  verifyShield?: VerifyShieldStore
  verifyShieldEnv?: string
  // The Asynchronous Co-learner switch (ADR 0025), off unless saved on.
  asyncCoLearner?: AsyncCoLearnerSetting
  // The Learning event queue, when the server is configured with one: its depth, oldest age and
  // dead letters, and the redrive of the dead letters.
  learningEvents?: EventQueue
  students?: StudentDirectoryStore
  // Who opened which student's records. Only an administrator reads it (ADR 0009).
  accessLog?: StaffAccessLog
  // The Co-learner's runs across every student, for cost and failures (ADR 0014).
  coLearnerRuns?: CoLearnerRunLog
  // The Teacher's runs across every student, for cost and failures.
  teacherRuns?: TeacherRunLog
  // Set by tests; the run log's last 30 days end here.
  now?: () => Date
  // Names the module of each conversation the access log says was opened, and of each run.
  courses?: CourseStore
  // Set by tests. A production server leaves it unset and the address stays locked.
  production?: boolean
  body: unknown
}

export interface AdminResponse {
  model: ModelSettingsView
  verifyShieldOn: boolean
  asyncCoLearnerOn: boolean
  // Read only for the `learningEventQueue` and `redriveLearningEvents` events. Null when no queue
  // is configured, it could not be read, or the call did not ask for it.
  learningEventQueue: LearningEventQueueStats | null
  // Why the queue could not be read, when it was asked for and could not be.
  learningEventQueueMessage: string | null
  decisions: AdminDecision[]
  // Why the student filter found nothing, when it named a Student number nobody has; otherwise null.
  decisionFilterMessage: string | null
  // The hash chain: verified, or the first decision that no longer matches, so the page can name it.
  // That decision carries its student's Student number too, looked up like every other.
  chain: AdminChain
  students: AdminStudent[]
  // The newest staff openings of a student's records; only the access log page asks for them.
  staffAccess: StaffAccessEntry[]
  // The newest runs of each agent and their totals; only the Agents page asks for them.
  coLearnerRuns: CoLearnerRunOverview
  teacherRuns: TeacherRunOverview
}

// A decision as the administrator reads it: the logged row as stored, with the Student number of
// its student looked up at read time, or null once that student is deleted. The log itself never
// holds the number, so its rows and hash chain stay as they were. Absent when the student
// directory cannot be read, so an unknown student is never shown as deleted.
export type AdminDecision = DecisionRecord & { studentNumber?: string | null }

export type AdminChain =
  | { status: 'verified' }
  | (Omit<Extract<DecisionChain, { status: 'broken' }>, 'decision'> & { decision: AdminDecision | null })

// The answer to a role check: reaching it at all means the caller is an administrator.
export interface AdminRoleResponse {
  productOwner: true
}

// The `role` event: answers who the caller is and reads nothing, so a sign-in
// or landing probe costs no query.
export function checkAdminRole(request: Pick<AdminRequest, 'email' | 'adminEmails'>): AdminRoleResponse {
  requireProductOwner(request)
  return { productOwner: true }
}

export function isRoleCheck(body: unknown): boolean {
  return asksFor(body, 'role')
}

// Test the form using the saved key if necessary, independently of decisions
// and the student directory.
export function isConnectionTest(body: unknown): boolean {
  return asksFor(body, 'testConnection')
}

// Whether the body's `event` is one of those named.
function asksFor(body: unknown, ...events: string[]): boolean {
  return typeof body === 'object' && body !== null && 'event' in body && events.includes(body.event as string)
}

// Provider failures go in the connection report. The form describes the exact
// settings under test, and invalid settings fail before a call.
export async function handleConnectionTest(request: AdminRequest): Promise<ConnectionReport> {
  requireProductOwner(request)
  const form = modelForm(request.body, 'testConnection')
  if (!form) throw new ModelSettingsError('The settings to test are missing.')
  try {
    return await testConnection(await settingsFromForm(form, request), { production: modelAddressLocked(request.production) })
  }
  catch (error) {
    if (error instanceof UnusableSettingsError) throw new ModelSettingsError(error.message)
    throw error
  }
}

export function requireProductOwner(request: Pick<AdminRequest, 'email' | 'adminEmails'>): string {
  const email = request.email?.trim() ?? ''
  if (email === '') throw new SignInRequiredError()
  if (!isProductOwner(email, request.adminEmails)) throw new ProductOwnerRequiredError()
  return email
}

export async function handleAdmin(request: AdminRequest): Promise<AdminResponse> {
  const email = requireProductOwner(request)

  const save = modelForm(request.body, 'save')
  if (save) await request.store.save(await settingsToStore(save, request))

  const verifyShieldSwitch = verifyShieldBody(request.body)
  if (verifyShieldSwitch) {
    if (!request.verifyShield) throw new AdminRequestError('The VerifyShield setting is unavailable.')
    await request.verifyShield.save(verifyShieldSwitch.enabled)
  }

  const asyncSwitch = switchBody(request.body, 'asyncCoLearner', 'The Asynchronous Co-learner switch is missing.')
  if (asyncSwitch) {
    if (!request.asyncCoLearner) throw new AdminRequestError('The Asynchronous Co-learner setting is unavailable.')
    await request.asyncCoLearner.save(asyncSwitch.enabled)
  }

  if (asksFor(request.body, 'redriveLearningEvents')) {
    if (!request.learningEvents) throw new AdminRequestError('No Learning event queue is configured.')
    await request.learningEvents.redrive()
  }
  const queueRead = asksFor(request.body, 'learningEventQueue', 'redriveLearningEvents')
    ? await readLearningEventQueue(request.learningEvents)
    : { stats: null, message: null }

  const numberChange = studentNumberBody(request.body)
  if (numberChange) {
    if (!request.students) throw new AdminRequestError('The student directory is unavailable.')
    const result = await request.students.changeNumber({ ...numberChange, actorEmail: email })
    if (result === 'not-found') throw new AdminNotFoundError()
    if (result === 'duplicate') throw new AdminRequestError('Another student already has that student number.')
    if (result === 'used') throw new AdminRequestError('That student number has been used before and cannot be given out again.')
  }

  const campusChange = campusBody(request.body)
  if (campusChange) {
    if (!request.students) throw new AdminRequestError('The student directory is unavailable.')
    const result = await request.students.changeCampus({ ...campusChange, actorEmail: email })
    if (result === 'not-found') throw new AdminNotFoundError()
  }

  const deletion = deleteStudentBody(request.body)
  if (deletion) {
    if (!request.students) throw new AdminRequestError('The student directory is unavailable.')
    const result = await request.students.deleteStudent(deletion.studentId)
    if (result === 'not-found') throw new AdminNotFoundError()
  }

  const decisionRead = request.decisions
    ? await readDecisions(request.decisions, request.students, decisionQuery(request.body))
    : { decisions: [], message: null }

  return {
    model: await present(request.store, request.env),
    verifyShieldOn: verifyShieldEnabled(
      request.verifyShieldEnv ?? 'on',
      request.verifyShield ? await request.verifyShield.read() : null,
    ),
    asyncCoLearnerOn: (await request.asyncCoLearner?.read()) === true,
    learningEventQueue: queueRead.stats,
    learningEventQueueMessage: queueRead.message,
    decisions: decisionRead.decisions,
    decisionFilterMessage: decisionRead.message,
    chain: request.decisions ? await readChain(request.decisions, request.students) : { status: 'verified' },
    // Only the page that shows each list asks for it; every other call pays no query.
    students: asksFor(request.body, 'students', 'studentNumber', 'campus', 'deleteStudent') && request.students
      ? await request.students.list()
      : [],
    staffAccess: asksFor(request.body, 'staffAccessLog') && request.accessLog
      ? await withModuleNames(await request.accessLog.list(staffAccessShown), request.courses)
      : [],
    coLearnerRuns: asksFor(request.body, 'agentRuns', 'coLearnerRuns') && request.coLearnerRuns
      ? await runOverview(request.coLearnerRuns, request.courses, (request.now ?? (() => new Date()))())
      : { runs: [], totals: { allTime: noRuns, lastThirtyDays: noRuns } },
    teacherRuns: asksFor(request.body, 'agentRuns') && request.teacherRuns
      ? await runOverview(request.teacherRuns, request.courses, (request.now ?? (() => new Date()))())
      : { runs: [], totals: { allTime: noTeacherRuns, lastThirtyDays: noTeacherRuns } },
  }
}

// The decisions the filters ask for, each with its student's Student number. A student filter in
// the Student number format is turned into that student's account ID first; one that matches
// nobody reads nothing and says so, as does one that cannot be looked up because the student
// directory is unavailable. Anything else is taken as an account ID.
async function readDecisions(
  log: DecisionLogStore,
  students: StudentDirectoryStore | undefined,
  query: DecisionQuery,
): Promise<{ decisions: AdminDecision[], message: string | null }> {
  const asNumber = query.studentId?.toUpperCase()
  if (asNumber !== undefined && isStudentNumber(asNumber)) {
    if (!students) {
      return { decisions: [], message: 'The student directory is unavailable, so decisions cannot be found by Student number.' }
    }
    const studentId = await students.idOfNumber(asNumber)
    if (studentId === null) return { decisions: [], message: `No student has the Student number ${asNumber}.` }
    query = { ...query, studentId }
  }
  return { decisions: await withStudentNumbers(await log.list(query), students), message: null }
}

// The chain check as the log reports it, with the first broken decision's Student number looked up
// like every listed decision's. The stored row and its hash are left untouched.
async function readChain(log: DecisionLogStore, students: StudentDirectoryStore | undefined): Promise<AdminChain> {
  const chain = await log.chain()
  if (chain.status === 'verified' || !chain.decision) return chain
  const [decision] = await withStudentNumbers([chain.decision], students)
  return { ...chain, decision: decision! }
}

// Each decision with its student's Student number, or null for a deleted student. Without the
// student directory no number is known, so none is given rather than calling everyone deleted.
async function withStudentNumbers(rows: DecisionRecord[], students: StudentDirectoryStore | undefined): Promise<AdminDecision[]> {
  if (!students) return rows
  const numbers = rows.length > 0
    ? await students.numbersOf([...new Set(rows.map(row => row.studentId))])
    : new Map<string, string>()
  return rows.map(row => ({ ...row, studentNumber: numbers.get(row.studentId) ?? null }))
}

const staffAccessShown = 200
const coLearnerRunsShown = 200
const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000
const noRuns: CoLearnerRunTotals = { runs: 0, timeout: 0, blocked: 0, inputTokens: 0, outputTokens: 0 }
const noTeacherRuns: TeacherRunTotals = { runs: 0, failed: 0, stepCap: 0, inputTokens: 0, outputTokens: 0 }

// Each opening with the name of the module it showed; its id when the course no longer lists it.
async function withModuleNames(rows: StaffAccessRow[], courses: CourseStore | undefined): Promise<StaffAccessEntry[]> {
  const nameOf = await moduleNamer(rows.flatMap(row => row.moduleId && row.courseId ? [row.courseId] : []), courses)
  return rows.map(row => ({ ...row, moduleName: row.moduleId && row.courseId ? nameOf(row.courseId, row.moduleId) : null }))
}

// An agent's newest runs, each with its module's name, and the totals over every run and over the
// last 30 days, summed by the store rather than over the listed rows. No student is read: a
// student's runs are on their review, which writes the staff access log.
async function runOverview<Row extends { courseId: string, moduleId: string }, Totals>(
  log: { latest: (limit: number) => Promise<Row[]>, totals: (since: string | null) => Promise<Totals> },
  courses: CourseStore | undefined,
  now: Date,
): Promise<{ runs: (Row & { moduleName: string })[], totals: { allTime: Totals, lastThirtyDays: Totals } }> {
  const [rows, allTime, lastThirtyDays] = await Promise.all([
    log.latest(coLearnerRunsShown),
    log.totals(null),
    log.totals(new Date(now.getTime() - thirtyDaysMs).toISOString()),
  ])
  const nameOf = await moduleNamer(rows.map(row => row.courseId), courses)
  return {
    runs: rows.map(row => ({ ...row, moduleName: nameOf(row.courseId, row.moduleId) })),
    totals: { allTime, lastThirtyDays },
  }
}

// Reads each course once and names a module of it; the module's id when the course no longer lists it.
async function moduleNamer(courseIds: readonly string[], courses: CourseStore | undefined): Promise<(courseId: string, moduleId: string) => string> {
  const studied = courses ? await Promise.all([...new Set(courseIds)].map(id => courses.course(id))) : []
  return (courseId, moduleId) => moduleName(studied.find(course => course.id === courseId), moduleId)
}

// The administrator may correct a number to SWB followed by at least four
// digits. Whether the number is free is the store's decision.
function studentNumberBody(body: unknown): { studentId: string, studentNumber: string } | null {
  if (typeof body !== 'object' || body === null) return null
  if (!('event' in body) || body.event !== 'studentNumber') return null
  if (!('studentId' in body) || typeof body.studentId !== 'string' || body.studentId.trim() === '') {
    throw new AdminRequestError('The student is missing.')
  }
  if (!('studentNumber' in body) || typeof body.studentNumber !== 'string') {
    throw new AdminRequestError('The student number is missing.')
  }
  const studentNumber = body.studentNumber.trim()
  if (!isStudentNumber(studentNumber)) {
    throw new AdminRequestError(studentNumberRule)
  }
  return { studentId: body.studentId.trim(), studentNumber }
}

function campusBody(body: unknown): { studentId: string, campus: Campus } | null {
  if (typeof body !== 'object' || body === null) return null
  if (!('event' in body) || body.event !== 'campus') return null
  if (!('studentId' in body) || typeof body.studentId !== 'string' || body.studentId.trim() === '') {
    throw new AdminRequestError('The student is missing.')
  }
  if (!('campus' in body) || !isCampus(body.campus)) {
    throw new AdminRequestError(campusRule)
  }
  return { studentId: body.studentId.trim(), campus: body.campus }
}

function deleteStudentBody(body: unknown): { studentId: string } | null {
  if (typeof body !== 'object' || body === null) return null
  if (!('event' in body) || body.event !== 'deleteStudent') return null
  if (!('studentId' in body) || typeof body.studentId !== 'string' || body.studentId.trim() === '') {
    throw new AdminRequestError('The student is missing.')
  }
  return { studentId: body.studentId.trim() }
}

async function readLearningEventQueue(queue: EventQueue | undefined): Promise<{ stats: LearningEventQueueStats | null, message: string | null }> {
  if (!queue) return { stats: null, message: 'No Learning event queue is configured.' }
  try {
    return { stats: await queue.stats(), message: null }
  }
  catch (cause) {
    console.error(`Could not read the Learning event queue: ${cause instanceof Error ? cause.message : String(cause)}`)
    return { stats: null, message: 'The Learning event queue could not be read.' }
  }
}

function verifyShieldBody(body: unknown): { enabled: boolean } | null {
  return switchBody(body, 'verifyShield', 'The VerifyShield switch is missing.')
}

function switchBody(body: unknown, event: string, missing: string): { enabled: boolean } | null {
  if (typeof body !== 'object' || body === null) return null
  if (!('event' in body) || body.event !== event) return null
  if (!('enabled' in body) || typeof body.enabled !== 'boolean') throw new AdminRequestError(missing)
  return { enabled: body.enabled }
}

function decisionQuery(body: unknown): DecisionQuery {
  if (typeof body !== 'object' || body === null) return {}
  const query: DecisionQuery = {}
  if ('verdict' in body && body.verdict !== undefined && body.verdict !== null && body.verdict !== '') {
    if (body.verdict !== 'allow' && body.verdict !== 'block' && body.verdict !== 'downgrade' && body.verdict !== 'trim') {
      throw new AdminRequestError('The verdict filter is not allow, block, downgrade, or trim.')
    }
    query.verdict = body.verdict
  }
  if ('studentId' in body && body.studentId !== undefined && body.studentId !== null && body.studentId !== '') {
    if (typeof body.studentId !== 'string') throw new AdminRequestError('The student filter is not text.')
    const studentId = body.studentId.trim()
    if (studentId.length > 0) query.studentId = studentId
  }
  return query
}

export function isProductOwner(email: string, adminEmails: string): boolean {
  const allowed = adminEmails
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(entry => entry.length > 0)
  return allowed.includes(email.trim().toLowerCase())
}

interface ModelForm {
  provider: string
  apiKey?: string
  baseUrl?: string
  modelName?: string
  mode?: ModelMode
  teacherModelName?: string
  coLearnerModelName?: string
}

// The model settings as the page's form sends them, for the event named. A save and a connection test
// carry the same fields, and neither may be answered from a half-filled form.
function modelForm(body: unknown, event: string): ModelForm | null {
  if (typeof body !== 'object' || body === null) return null
  if (!('event' in body) || body.event !== event) return null
  if (!('provider' in body) || typeof body.provider !== 'string') {
    throw new ModelSettingsError('The model provider is missing.')
  }
  const mode = optionalText(body, 'mode')
  if (mode !== undefined && mode !== 'shared' && mode !== 'perAgent') {
    throw new ModelSettingsError('Choose shared or separate models.')
  }
  return {
    provider: body.provider,
    apiKey: optionalText(body, 'apiKey'),
    baseUrl: optionalText(body, 'baseUrl'),
    modelName: optionalText(body, 'modelName'),
    mode,
    teacherModelName: optionalText(body, 'teacherModelName'),
    coLearnerModelName: optionalText(body, 'coLearnerModelName'),
  }
}

function optionalText(body: object, key: string): string | undefined {
  if (!(key in body)) return undefined
  const value = (body as Record<string, unknown>)[key]
  if (typeof value !== 'string') throw new ModelSettingsError(`The ${key} is not text.`)
  return value
}

// A blank API key keeps the key already in effect. The page only ever receives
// a mask, so a save that did not type a new key must not wipe the real one.
async function settingsFromForm(form: ModelForm, request: AdminRequest): Promise<ModelSettings> {
  const current = await request.store.read() ?? request.env
  const apiKey = form.apiKey !== undefined && form.apiKey.trim() !== ''
    ? form.apiKey
    : current.apiKey
  const mode = form.mode ?? current.mode ?? 'shared'
  return {
    provider: form.provider,
    apiKey,
    baseUrl: form.baseUrl ?? current.baseUrl,
    modelName: form.modelName ?? current.modelName,
    mode,
    ...(mode === 'perAgent' ? {
      teacherModelName: form.teacherModelName ?? current.teacherModelName,
      coLearnerModelName: form.coLearnerModelName ?? current.coLearnerModelName,
    } : {}),
  }
}

async function settingsToStore(save: ModelForm, request: AdminRequest): Promise<ModelSettings> {
  const next = await settingsFromForm(save, request)
  const options = { production: modelAddressLocked(request.production) }
  const choice = resolveModelChoiceOrThrow(next, options)

  if (next.mode === 'perAgent') {
    const coLearner = resolveModelChoiceOrThrow(next, { ...options, role: 'coLearner' })
    const report = await testConnection(next, options)
    const failed = [
      ...(!report.reply.ok || !report.toolCall.ok ? ['Teacher'] : []),
      ...(!report.coLearner?.ok ? ['Co-learner'] : []),
    ]
    if (failed.length > 0) {
      throw new ModelSettingsError(`Connection check failed for ${failed.join(' and ')}. Test the connection for details.`)
    }
    return {
      provider: 'real', apiKey: choice.apiKey, baseUrl: choice.baseUrl, modelName: next.modelName.trim() || choice.model,
      mode: 'perAgent', teacherModelName: choice.model, coLearnerModelName: coLearner.model,
    }
  }

  return {
    provider: 'real',
    apiKey: choice.apiKey,
    baseUrl: choice.baseUrl,
    modelName: choice.model,
    mode: 'shared',
  }
}

function resolveModelChoiceOrThrow(settings: ModelSettings, options: Parameters<typeof resolveModelChoice>[1]) {
  try {
    return resolveModelChoice(settings, options)
  }
  catch (error) {
    throw new ModelSettingsError(error instanceof Error ? error.message : 'The model settings are not usable.')
  }
}

async function present(store: ModelSettingsStore, env: ModelSettings): Promise<ModelSettingsView> {
  const saved = await store.read()
  const settings = saved ?? env
  const provider = settings.provider.trim().toLowerCase() || 'real'
  if (provider !== 'real') {
    throw new ModelSettingsError(`The model provider is "${provider}": the only provider is real.`)
  }
  const view = {
    provider,
    apiKeyMask: maskApiKey(settings.apiKey.trim()),
    baseUrl: settings.baseUrl.trim().replace(/\/+$/, ''),
    modelName: settings.modelName.trim(),
    saved: saved !== null,
  } as const
  return settings.mode === 'perAgent'
    ? { ...view, mode: 'perAgent', teacherModelName: settings.teacherModelName?.trim() ?? '', coLearnerModelName: settings.coLearnerModelName?.trim() ?? '' }
    : { ...view, mode: 'shared' }
}

// The first few and last few characters are enough to recognise a key. A short
// key would be revealed by that, so it is replaced with an ellipsis instead.
function maskApiKey(apiKey: string): string {
  if (apiKey.length === 0) return ''
  if (apiKey.length < 8) return '…'
  return `${apiKey.slice(0, 3)}…${apiKey.slice(-4)}`
}
