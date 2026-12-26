import { canonicalModuleId } from '../course'
import type { ActivityEventType, ActivityRecorder } from '../activity-recorder'
import type { MindmapRecord, MindmapStore } from '../storage/mindmap-store'
import type { ProfileChange, ProfileStore } from '../storage/profile-store'
import type { StudentFileStore } from '../storage/student-file-store'
import { isNoteColour, type NoteColour } from '../../shared/mindmap'
import { campusRule, isCampus, type Campus } from '../../shared/campus'
import { departmentRule, isDepartment, type Department } from '../../shared/department'
import { isRunErrorType, isRunOutcome } from '../../shared/turn'
import { RequestError, SignInRequiredError } from '../request-error'
import { staffRole } from '../staff/staff-role'

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maxImageBytes = 2 * 1024 * 1024
// A client report is a few ids. Anything larger is treated as smuggled content.
const maxActivityReportBytes = 1024
const activityReports = new Set([
  'signed_in',
  'module_opened',
  'mode_switched',
  'layout_switched',
  'code_run',
  'run_finished',
  'pasted',
  'went_idle',
  'returned',
])

export { SignInRequiredError }

export class CampusRequiredError extends RequestError {
  readonly statusCode = 403

  constructor() {
    super('Choose your campus before studying.')
    this.name = 'CampusRequiredError'
  }
}

export class StudentRequestError extends RequestError {
  readonly statusCode = 400

  constructor(message: string) {
    super(message)
    this.name = 'StudentRequestError'
  }
}

export interface StudentProfileView {
  displayName: string
  email: string
  // Null for staff, who have a profile but no number.
  studentNumber: string | null
  // Empty until the student chooses it; only the administrator changes it after.
  campus: Campus | null
  // A lecturer's only; null for everyone else and until the lecturer chooses one.
  department: Department | null
  // Only the events that can change the picture, and a fresh open, sign it.
  pictureUrl?: string | null
  // The student's consent for the Co-learner to receive their draft code.
  editorObservation: boolean
  // Whether the Teacher may check in unasked during a Quiet period.
  teacherCheckIns: boolean
}

export interface StudentNoteView {
  id: string
  text: string
  colour: string
  x: number
  y: number
  // A short-lived address of the note's one image, or null when it has none.
  imageUrl: string | null
}

export interface StudentResponse {
  profile: StudentProfileView
  mindmap: {
    positions: MindmapRecord['positions']
    notes: StudentNoteView[]
    links: MindmapRecord['links']
  }
}

export interface StudentHandlerRequest {
  sessionStudentId: string | null
  email: string | null
  courseId: string
  moduleIds: readonly string[]
  body: unknown
  activity: ActivityRecorder
  profile: ProfileStore
  mindmap: MindmapStore
  files: StudentFileStore
  lecturerEmails: string
  // The confirmed email a staff role is read from, asked only when a request needs the role.
  staffEmail: () => Promise<string | null>
  // A course preview reads the same shapes and writes nothing.
  preview?: boolean
}

export async function handleStudent(request: StudentHandlerRequest): Promise<StudentResponse> {
  const studentId = requireStudent(request)
  if (request.preview) return present(request, studentId)

  const body = objectBody(request.body)
  const event = eventName(body)
  if (activityReports.has(event) && JSON.stringify(body).length > maxActivityReportBytes) {
    throw new StudentRequestError('That report is too large.')
  }
  if (event === 'open') return present(request, studentId)
  if (event === 'signed_in') {
    await recordActivity(request, studentId, 'signed_in', {}, null)
    return present(request, studentId)
  }
  if (studyEvents.has(event)) await requireCampus(request, studentId)
  if (event === 'campus_chosen') {
    await chooseCampus(request, studentId, body)
    return present(request, studentId)
  }
  if (event === 'module_opened') {
    const moduleId = requiredModule(body, request.moduleIds)
    await recordActivity(request, studentId, 'module_opened', { moduleId }, request.courseId)
    return present(request, studentId)
  }
  if (event === 'mode_switched') {
    const mode = field(body, 'mode')
    if (mode !== 'learn' && mode !== 'practice') throw new StudentRequestError('Choose Learn or Practice.')
    await recordActivity(request, studentId, 'mode_switched', { mode }, request.courseId)
    return present(request, studentId)
  }
  if (event === 'layout_switched') {
    const layout = field(body, 'layout')
    if (layout !== 'study' && layout !== 'mindmap' && layout !== 'weak-spots') throw new StudentRequestError('Choose the Study, Mindmap or Weak spots layout.')
    await recordActivity(request, studentId, 'layout_switched', { layout }, request.courseId)
    return present(request, studentId)
  }
  if (event === 'code_run') {
    await recordActivity(request, studentId, 'code_run', { exerciseId: exerciseId(body) }, request.courseId)
    return present(request, studentId)
  }
  if (event === 'run_finished') {
    const outcome = runOutcome(body)
    const errorType = runErrorType(body, outcome)
    const moduleId = 'moduleId' in body ? requiredModule(body, request.moduleIds) : undefined
    const eventId = typeof body.eventId === 'string' && body.eventId.length <= 36 ? body.eventId : undefined
    await recordActivity(request, studentId, 'run_finished', {
      exerciseId: exerciseId(body),
      outcome,
      errorType,
      ...(moduleId ? { moduleId } : {}),
      ...(eventId ? { eventId } : {}),
    }, request.courseId)
    return present(request, studentId)
  }
  if (event === 'pasted') {
    await recordActivity(request, studentId, 'pasted', {
      exerciseId: exerciseId(body),
      characters: pasteCharacters(body),
    }, request.courseId)
    return present(request, studentId)
  }
  if (event === 'went_idle' || event === 'returned') {
    await recordActivity(request, studentId, event, {
      moduleId: requiredModule(body, request.moduleIds),
      exerciseId: exerciseId(body),
    }, request.courseId)
    return present(request, studentId)
  }
  if (event === 'profile_changed') {
    await changeProfile(request, studentId, body)
    return present(request, studentId)
  }
  if (event === 'mindmap_moved') {
    await moveMindmap(request, studentId, body)
    return present(request, studentId, false)
  }
  if (event === 'import_arrangement') {
    await importArrangement(request, studentId, body)
    return present(request, studentId, false)
  }
  if (event === 'reset_arrangement') {
    const changed = await request.mindmap.resetPositions(studentId, request.courseId)
    if (changed) await recordActivity(request, studentId, 'mindmap_moved', { reset: true }, request.courseId)
    return present(request, studentId, false)
  }
  if (event === 'note_created') {
    await createNote(request, studentId, body)
    return present(request, studentId, false)
  }
  if (event === 'note_changed') {
    await changeNote(request, studentId, body)
    return present(request, studentId, false)
  }
  if (event === 'note_image_changed') {
    await changeNoteImage(request, studentId, body)
    return present(request, studentId, false)
  }
  if (event === 'note_linked') {
    await linkNote(request, studentId, body)
    return present(request, studentId, false)
  }
  if (event === 'note_unlinked') {
    await unlinkNote(request, studentId, body)
    return present(request, studentId, false)
  }
  if (event === 'note_deleted') {
    await deleteNote(request, studentId, body)
    return present(request, studentId, false)
  }

  throw new StudentRequestError('The student endpoint does not accept that event.')
}

// The events that open or use the course. The campus step comes before them.
const studyEvents = new Set(['module_opened', 'mode_switched', 'layout_switched', 'code_run'])

async function requireCampus(request: StudentHandlerRequest, studentId: string): Promise<void> {
  if ((await request.profile.read(studentId)).campus === null) throw new CampusRequiredError()
}

async function chooseCampus(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  if (!isCampus(body.campus)) throw new StudentRequestError(campusRule)
  if (await request.profile.chooseCampus(studentId, body.campus) === 'already-chosen') {
    throw new StudentRequestError('Your campus is already chosen. Ask the administrator to change it.')
  }
}

function requireStudent(request: StudentHandlerRequest): string {
  if (typeof request.sessionStudentId !== 'string' || request.sessionStudentId.length === 0) {
    throw new SignInRequiredError()
  }
  return request.sessionStudentId
}

async function present(request: StudentHandlerRequest, studentId: string, signPicture = true): Promise<StudentResponse> {
  const [profile, record] = await Promise.all([
    request.profile.read(studentId),
    request.mindmap.read(studentId, request.courseId),
  ])
  const pictureUrl = !signPicture ? undefined : profile.picturePath ? await request.files.url(studentId, profile.picturePath) : null
  const notes = await Promise.all(record.notes.map(async note => ({
    id: note.id,
    text: note.text,
    colour: note.colour,
    x: note.x,
    y: note.y,
    imageUrl: note.imagePath ? await request.files.url(studentId, note.imagePath) : null,
  })))
  return {
    profile: {
      displayName: profile.displayName,
      email: request.email ?? '',
      studentNumber: profile.studentNumber,
      campus: profile.campus,
      department: profile.department,
      editorObservation: profile.editorObservation,
      teacherCheckIns: profile.teacherCheckIns,
      ...(pictureUrl === undefined ? {} : { pictureUrl }),
    },
    mindmap: { positions: record.positions, notes, links: record.links },
  }
}

async function recordActivity(
  request: StudentHandlerRequest,
  studentId: string,
  type: ActivityEventType,
  payload: Record<string, unknown>,
  courseId: string | null,
): Promise<void> {
  await request.activity.record({ studentId, courseId, type, payload })
}

async function changeProfile(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  const hasName = 'displayName' in body && body.displayName !== undefined
  const hasPicture = 'picture' in body && body.picture !== undefined
  const hasObservation = 'editorObservation' in body
  const hasCheckIns = 'teacherCheckIns' in body
  const hasDepartment = 'department' in body && body.department !== undefined
  if ('campus' in body) throw new StudentRequestError('The campus cannot be changed here. Ask the administrator.')
  if (!hasName && !hasPicture && !hasObservation && !hasCheckIns && !hasDepartment) {
    throw new StudentRequestError(
      'studentNumber' in body
        ? 'The student number cannot be changed.'
        : 'There is nothing to change on the profile.',
    )
  }
  const change: ProfileChange = {}
  if (hasDepartment) change.department = await parseLecturerDepartment(request, body.department)
  if (hasObservation) {
    if (typeof body.editorObservation !== 'boolean') {
      throw new StudentRequestError('Choose whether editor observation is on or off.')
    }
    change.editorObservation = body.editorObservation
  }
  if (hasCheckIns) {
    if (typeof body.teacherCheckIns !== 'boolean') {
      throw new StudentRequestError('Choose whether Teacher agent check-ins are on or off.')
    }
    change.teacherCheckIns = body.teacherCheckIns
  }
  if (hasName) {
    if (typeof body.displayName !== 'string' || body.displayName.trim() === '') {
      throw new StudentRequestError('The display name is missing.')
    }
    change.displayName = body.displayName.trim()
  }
  if (hasPicture) {
    const image = readPicture(body.picture)
    await request.files.put(studentId, 'portrait', image)
    change.picturePath = 'portrait'
  }
  await request.profile.save(studentId, change)
  await recordActivity(request, studentId, 'profile_changed', {
    displayName: hasName,
    picture: hasPicture,
    ...(hasObservation ? { editorObservation: change.editorObservation } : {}),
    ...(hasCheckIns ? { teacherCheckIns: change.teacherCheckIns } : {}),
    ...(hasDepartment ? { department: true } : {}),
  }, request.courseId)
}

// Only a lecturer has a department, and once chosen it is changed but never cleared.
async function parseLecturerDepartment(request: StudentHandlerRequest, value: unknown): Promise<Department> {
  const role = staffRole({ email: await request.staffEmail(), adminEmails: '', lecturerEmails: request.lecturerEmails })
  if (!role.lecturer) throw new StudentRequestError('Only a lecturer can choose a department.')
  if (!isDepartment(value)) throw new StudentRequestError(departmentRule)
  return value
}

async function moveMindmap(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  const kind = field(body, 'kind')
  const id = field(body, 'id')
  const point = coordinates(body)
  if ((kind !== 'module' && kind !== 'note') || !id) throw new StudentRequestError('The mindmap move is missing its item.')
  if (kind === 'module') {
    if (!request.moduleIds.includes(id)) throw new StudentRequestError('That module is not on this course.')
    await request.mindmap.upsertPosition(studentId, request.courseId, { moduleId: id, ...point })
  }
  else {
    const record = await request.mindmap.read(studentId, request.courseId)
    const note = record.notes.find(item => item.id === id)
    if (!note) throw new StudentRequestError('That note was not found.')
    note.x = point.x
    note.y = point.y
    await request.mindmap.updateNote(studentId, request.courseId, note)
  }
  await recordActivity(request, studentId, 'mindmap_moved', { kind, id }, request.courseId)
}

async function importArrangement(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  if (!('positions' in body) || !Array.isArray(body.positions)) {
    throw new StudentRequestError('The arrangement is missing.')
  }
  const positions = new Map<string, ReturnType<typeof coordinates>>()
  for (const position of body.positions) {
    if (typeof position !== 'object' || position === null) throw new StudentRequestError('The arrangement is missing a module.')
    const rawId = field(position, 'moduleId')
    if (!rawId) throw new StudentRequestError('The arrangement is missing a module.')
    const moduleId = canonicalModuleId(rawId)
    if (request.moduleIds.includes(moduleId) && (rawId === moduleId || !positions.has(moduleId))) {
      positions.set(moduleId, coordinates(position))
    }
  }
  const imported = await request.mindmap.importPositions(studentId, request.courseId,
    [...positions].map(([moduleId, point]) => ({ moduleId, ...point })),
  )
  if (imported) await recordActivity(request, studentId, 'mindmap_moved', { imported: true }, request.courseId)
}

async function createNote(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  const text = noteText(body)
  const colour = noteColour(body)
  const point = coordinates(body)
  const id = crypto.randomUUID()
  const target = linkTarget(body, request.moduleIds, id)
  // A new note may bring its image, so saving one with a picture is still one request.
  const image = body.image === undefined || body.image === null ? null : readPicture(body.image, 'image')
  const note = { id, text, colour, ...point }
  const written = await request.mindmap.insertNote(
    studentId,
    request.courseId,
    note,
    { id: crypto.randomUUID(), fromNoteId: id, target },
  )
  if (!written) throw new StudentRequestError('That note was not found.')
  if (image) {
    const path = `notes/${id}-${crypto.randomUUID()}`
    await request.files.put(studentId, path, image)
    await request.mindmap.updateNote(studentId, request.courseId, { ...note, imagePath: path })
  }
  await recordActivity(request, studentId, 'note_created', { noteId: id }, request.courseId)
}

async function changeNote(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  const noteId = field(body, 'noteId')
  if (!noteId) throw new StudentRequestError('The note is missing.')
  const record = await request.mindmap.read(studentId, request.courseId)
  const note = record.notes.find(item => item.id === noteId)
  if (!note) throw new StudentRequestError('That note was not found.')
  if ('text' in body && body.text !== undefined) note.text = noteText(body)
  if ('colour' in body && body.colour !== undefined) note.colour = noteColour(body)
  if ('x' in body || 'y' in body) {
    const point = coordinates(body)
    note.x = point.x
    note.y = point.y
  }
  await request.mindmap.updateNote(studentId, request.courseId, note)
  await recordActivity(request, studentId, 'note_changed', { noteId }, request.courseId)
}

// Sets, replaces or (with image null) removes the note's one image. Each upload
// gets a fresh name, so a replaced image is never served from a stale cache.
async function changeNoteImage(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  const noteId = field(body, 'noteId')
  if (!noteId) throw new StudentRequestError('The note is missing.')
  if (!('image' in body)) throw new StudentRequestError('The image is missing.')
  const image = body.image === null ? null : readPicture(body.image, 'image')
  const record = await request.mindmap.read(studentId, request.courseId)
  const note = record.notes.find(item => item.id === noteId)
  if (!note) throw new StudentRequestError('That note was not found.')
  const previous = note.imagePath ?? null
  if (image) {
    const path = `notes/${noteId}-${crypto.randomUUID()}`
    await request.files.put(studentId, path, image)
    note.imagePath = path
  }
  else {
    note.imagePath = null
  }
  await request.mindmap.updateNote(studentId, request.courseId, note)
  if (previous) await request.files.remove(studentId, previous)
  await recordActivity(request, studentId, 'note_changed', { noteId, image: image !== null }, request.courseId)
}

async function linkNote(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  const noteId = field(body, 'noteId')
  if (!noteId) throw new StudentRequestError('The note is missing.')
  const target = linkTarget(body, request.moduleIds, noteId)
  const record = await request.mindmap.read(studentId, request.courseId)
  if (!record.notes.some(note => note.id === noteId)) throw new StudentRequestError('That note was not found.')
  if (target.kind === 'note' && !record.notes.some(note => note.id === target.noteId)) {
    throw new StudentRequestError('That note was not found.')
  }
  const id = crypto.randomUUID()
  const created = await request.mindmap.insertLink(studentId, request.courseId, { id, fromNoteId: noteId, target })
  if (!created) return
  await recordActivity(request, studentId, 'note_linked', { noteId, linkId: id }, request.courseId)
}

async function unlinkNote(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  const linkId = field(body, 'linkId')
  if (!linkId) throw new StudentRequestError('The link is missing.')
  const record = await request.mindmap.read(studentId, request.courseId)
  const link = record.links.find(item => item.id === linkId)
  if (!link) throw new StudentRequestError('That link was not found.')
  if (record.links.filter(item => item.fromNoteId === link.fromNoteId).length <= 1) {
    throw new StudentRequestError('A note keeps at least one link. Link it elsewhere first, or delete the note.')
  }
  const removed = await request.mindmap.deleteLink(studentId, request.courseId, linkId)
  if (!removed) throw new StudentRequestError('That link was not found.')
  await recordActivity(request, studentId, 'note_unlinked', { linkId }, request.courseId)
}

async function deleteNote(request: StudentHandlerRequest, studentId: string, body: Record<string, unknown>): Promise<void> {
  const noteId = field(body, 'noteId')
  if (!noteId) throw new StudentRequestError('The note is missing.')
  const removed = await request.mindmap.deleteNote(studentId, request.courseId, noteId)
  if (!removed) throw new StudentRequestError('That note was not found.')
  await recordActivity(request, studentId, 'note_deleted', { noteId }, request.courseId)
}

function objectBody(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new StudentRequestError('The student endpoint does not accept that event.')
  }
  return value as Record<string, unknown>
}

function eventName(body: Record<string, unknown>): string {
  if (typeof body.event !== 'string') {
    throw new StudentRequestError('The student endpoint does not accept that event.')
  }
  return body.event
}

function field(body: Record<string, unknown>, key: string): string {
  const value = body[key]
  return typeof value === 'string' ? value.trim() : ''
}

function runOutcome(body: Record<string, unknown>): string {
  const outcome = field(body, 'outcome')
  if (!isRunOutcome(outcome)) throw new StudentRequestError('That run outcome is not recognised.')
  return outcome
}

function exerciseId(body: Record<string, unknown>): string {
  const id = field(body, 'exerciseId')
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new StudentRequestError('The exercise is missing.')
  return id
}

function pasteCharacters(body: Record<string, unknown>): number {
  const characters = body.characters
  if (typeof characters !== 'number' || !Number.isInteger(characters) || characters < 0) {
    throw new StudentRequestError('The paste size is missing.')
  }
  return characters
}

function runErrorType(body: Record<string, unknown>, outcome: string): string | null {
  if (!('errorType' in body) || body.errorType === null || body.errorType === undefined) return null
  const errorType = body.errorType
  if (!isRunErrorType(errorType) || outcome !== 'error') throw new StudentRequestError('That error kind is not recognised.')
  return errorType
}

function requiredModule(body: Record<string, unknown>, moduleIds: readonly string[]): string {
  const moduleId = field(body, 'moduleId')
  if (!moduleId || !moduleIds.includes(moduleId)) throw new StudentRequestError('That module is not on this course.')
  return moduleId
}

function coordinates(body: Record<string, unknown>): { x: number, y: number } {
  const x = 'x' in body ? body.x : undefined
  const y = 'y' in body ? body.y : undefined
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new StudentRequestError('The position is missing.')
  }
  return { x, y }
}

function noteText(body: Record<string, unknown>): string {
  if (!('text' in body) || typeof body.text !== 'string') throw new StudentRequestError('The note text is missing.')
  return body.text
}

function noteColour(body: Record<string, unknown>): NoteColour {
  if (!('colour' in body) || !isNoteColour(body.colour)) {
    throw new StudentRequestError('Choose a note colour from the palette.')
  }
  return body.colour
}

function linkTarget(body: Record<string, unknown>, moduleIds: readonly string[], fromNoteId: string): MindmapRecord['links'][number]['target'] {
  if (!('target' in body) || typeof body.target !== 'object' || body.target === null) {
    throw new StudentRequestError('The link is missing its target.')
  }
  const target = body.target
  if ('kind' in target && target.kind === 'module' && 'moduleId' in target && typeof target.moduleId === 'string') {
    if (!moduleIds.includes(target.moduleId)) throw new StudentRequestError('That module is not on this course.')
    return { kind: 'module', moduleId: target.moduleId }
  }
  if ('kind' in target && target.kind === 'note' && 'noteId' in target && typeof target.noteId === 'string') {
    if (target.noteId === fromNoteId) throw new StudentRequestError('A note cannot link to itself.')
    return { kind: 'note', noteId: target.noteId }
  }
  throw new StudentRequestError('The link is missing its target.')
}

function readPicture(value: unknown, noun = 'picture'): { bytes: Uint8Array, contentType: string } {
  if (typeof value !== 'object' || value === null) throw new StudentRequestError(`The ${noun} is missing.`)
  const contentType = 'contentType' in value && typeof value.contentType === 'string' ? value.contentType : ''
  const base64 = 'base64' in value && typeof value.base64 === 'string' ? value.base64 : ''
  if (!imageTypes.has(contentType)) throw new StudentRequestError(`Use a JPEG, PNG or WebP ${noun}.`)
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.byteLength === 0 || bytes.byteLength > maxImageBytes) {
    throw new StudentRequestError(`The ${noun} must be 2 MB or smaller.`)
  }
  return { bytes, contentType }
}
