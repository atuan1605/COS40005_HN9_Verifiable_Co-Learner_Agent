import { describe, expect, it } from 'vitest'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { handleStudent } from '../../server/student'
import { createMemoryMindmapStore } from '../../server/storage/mindmap-store'
import { createMemoryProfileStore } from '../../server/storage/profile-store'
import { createMemoryStudentFileStore } from '../../server/storage/student-file-store'
import { createMemoryMasteryStore } from '../../server/student-model'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const otherStudentId = '6f1b0c1e-2222-4222-8222-222222222222'
const courseId = 'intro_python'
const moduleIds = ['getting_started', 'variables', 'strings', 'loops'] as const

// 1×1 PNG. The handler checks the decoded bytes, not the characters on the wire.
const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function setup() {
  const activity = createMemoryActivityLog()
  const profile = createMemoryProfileStore({
    [studentId]: { displayName: 'An', studentNumber: 'SWB0002', campus: 'Hanoi', picturePath: null, editorObservation: false },
    [otherStudentId]: { displayName: 'Bình', studentNumber: 'SWB0001', campus: null, picturePath: null, editorObservation: false },
  })
  const mindmap = createMemoryMindmapStore()
  const files = createMemoryStudentFileStore()
  const request = {
    sessionStudentId: studentId,
    email: 'an@example.com',
    courseId,
    moduleIds,
    activity,
    profile,
    mindmap,
    files,
    lecturerEmails: 'lecturer@example.com',
    staffEmail: async (): Promise<string | null> => 'an@example.com',
  }
  const call = (body: unknown, extra: Partial<typeof request> & { preview?: boolean } = {}) =>
    handleStudent({ ...request, ...extra, body })
  return { activity, profile, mindmap, files, call }
}

describe('student handler', () => {
  it('rejects a request when there is no session', async () => {
    const { call } = setup()
    await expect(call({ event: 'signed_in' }, { sessionStudentId: null })).rejects.toMatchObject({
      name: 'SignInRequiredError',
      statusCode: 401,
    })
  })

  it('records one sign-in and nothing about a course', async () => {
    const { activity, call } = setup()
    await call({ event: 'signed_in' })
    expect(activity.events).toEqual([{
      studentId,
      courseId: null,
      type: 'signed_in',
      payload: {},
    }])
  })

  it.each([
    { body: { event: 'module_opened', moduleId: 'getting_started' }, type: 'module_opened', payload: { moduleId: 'getting_started' } },
    { body: { event: 'mode_switched', mode: 'practice' }, type: 'mode_switched', payload: { mode: 'practice' } },
    { body: { event: 'layout_switched', layout: 'mindmap' }, type: 'layout_switched', payload: { layout: 'mindmap' } },
    { body: { event: 'layout_switched', layout: 'weak-spots' }, type: 'layout_switched', payload: { layout: 'weak-spots' } },
  ] as const)('records one $type event', async ({ body, type, payload }) => {
    const { activity, call } = setup()
    await call(body)
    expect(activity.events).toEqual([{ studentId, courseId, type, payload }])
  })

  it('records a run without the code or the draft', async () => {
    const { activity, call } = setup()
    await call({ event: 'code_run', exerciseId: 'say_hello', code: 'print(1)', draft: 'print(1)', keystrokes: 'p' })
    expect(activity.events).toEqual([{
      studentId,
      courseId,
      type: 'code_run',
      payload: { exerciseId: 'say_hello' },
    }])
  })

  it('records how a finished run ended, and never the code', async () => {
    const { activity, call } = setup()
    await call({
      event: 'run_finished',
      exerciseId: 'say_hello',
      outcome: 'error',
      errorType: 'NameError',
      code: 'print(name)',
      draft: 'print(name)',
      keystrokes: 'p',
      stdout: 'NAME_ERROR_OUTPUT',
      message: 'NameError: name is not defined',
    })
    expect(activity.events).toEqual([{
      studentId,
      courseId,
      type: 'run_finished',
      payload: { exerciseId: 'say_hello', outcome: 'error', errorType: 'NameError' },
    }])
    expect(JSON.stringify(activity.events)).not.toContain('print(name)')
    expect(JSON.stringify(activity.events)).not.toContain('NAME_ERROR_OUTPUT')
  })

  it('records a finished run with no error kind when the run did not fail', async () => {
    const { activity, call } = setup()
    await call({ event: 'run_finished', exerciseId: 'say_hello', outcome: 'completed', errorType: null })
    expect(activity.events).toEqual([{
      studentId,
      courseId,
      type: 'run_finished',
      payload: { exerciseId: 'say_hello', outcome: 'completed', errorType: null },
    }])
  })

  it('refuses a finished run whose error kind is the message, and writes nothing', async () => {
    const { activity, call } = setup()
    await expect(call({
      event: 'run_finished',
      exerciseId: 'say_hello',
      outcome: 'error',
      errorType: 'NameError: name \'total\' is not defined',
    })).rejects.toMatchObject({ statusCode: 400 })
    expect(activity.events).toEqual([])
  })

  it('records a paste as a character count, and never the pasted text', async () => {
    const { activity, call } = setup()
    await call({
      event: 'pasted',
      exerciseId: 'say_hello',
      characters: 42,
      text: 'PASTED_SOLUTION_TEXT',
      code: 'print(1)',
      draft: 'print(1)',
      keystrokes: 'p',
    })
    expect(activity.events).toEqual([{
      studentId,
      courseId,
      type: 'pasted',
      payload: { exerciseId: 'say_hello', characters: 42 },
    }])
    expect(JSON.stringify(activity.events)).not.toContain('PASTED_SOLUTION_TEXT')
  })

  it('records going quiet in practice and coming back', async () => {
    const { activity, call } = setup()
    await call({
      event: 'went_idle',
      moduleId: 'getting_started',
      exerciseId: 'say_hello',
      code: 'print(1)',
      draft: 'print(1)',
      keystrokes: 'p',
    })
    await call({ event: 'returned', moduleId: 'getting_started', exerciseId: 'say_hello' })
    expect(activity.events).toEqual([
      {
        studentId,
        courseId,
        type: 'went_idle',
        payload: { moduleId: 'getting_started', exerciseId: 'say_hello' },
      },
      {
        studentId,
        courseId,
        type: 'returned',
        payload: { moduleId: 'getting_started', exerciseId: 'say_hello' },
      },
    ])
    expect(JSON.stringify(activity.events)).not.toContain('print(1)')
  })

  it('refuses a report that puts code in the exercise id, and writes nothing', async () => {
    const { activity, call } = setup()
    await expect(call({
      event: 'pasted',
      exerciseId: 'print("hello")',
      characters: 14,
    })).rejects.toMatchObject({ statusCode: 400 })
    expect(activity.events).toEqual([])
  })

  it('refuses an unknown event kind or an oversized report, and writes nothing', async () => {
    const { activity, call } = setup()
    await expect(call({ event: 'keystrokes' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(call({
      event: 'pasted',
      exerciseId: 'say_hello',
      characters: 1200,
      text: 'x'.repeat(1200),
    })).rejects.toMatchObject({ statusCode: 400 })
    expect(activity.events).toEqual([])
  })

  it('records nothing when a report is only read or is rejected', async () => {
    const { activity, call } = setup()
    await call({ event: 'open' })
    await expect(call({ event: 'module_opened', moduleId: 'not_a_module' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(call({ event: 'mode_switched', mode: 'exam' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(call({ event: 'code_run', code: 'print(1)' })).rejects.toMatchObject({ statusCode: 400 })
    expect(activity.events).toEqual([])
  })

  it('records nothing for a preview and writes nothing', async () => {
    const { activity, call } = setup()
    const state = await call({ event: 'note_created', text: 'A private note', colour: 'ink', x: 3, y: 4, target: { kind: 'module', moduleId: 'loops' } }, { preview: true })
    expect(activity.events).toEqual([])
    expect(state.mindmap.notes).toEqual([])
    expect((await call({ event: 'open' })).mindmap.notes).toEqual([])
  })

  it('changes the display name and leaves the student number and email alone', async () => {
    const { activity, call } = setup()
    const state = await call({ event: 'profile_changed', displayName: 'An Nguyen', studentNumber: 'SWB9999', email: 'other@example.com' })
    expect(state.profile).toMatchObject({
      displayName: 'An Nguyen',
      studentNumber: 'SWB0002',
      email: 'an@example.com',
      pictureUrl: null,
    })
    expect(activity.events).toEqual([{
      studentId,
      courseId,
      type: 'profile_changed',
      payload: { displayName: true, picture: false },
    }])
  })

  it('starts editor observation off and keeps it when the student turns it on and off', async () => {
    const { activity, call } = setup()
    expect((await call({ event: 'open' })).profile.editorObservation).toBe(false)

    expect((await call({ event: 'profile_changed', editorObservation: true })).profile.editorObservation).toBe(true)
    expect((await call({ event: 'open' })).profile.editorObservation).toBe(true)
    await call({ event: 'profile_changed', editorObservation: false })
    expect((await call({ event: 'open' })).profile.editorObservation).toBe(false)
    expect(activity.events.map(event => event.payload)).toEqual([
      { displayName: false, picture: false, editorObservation: true },
      { displayName: false, picture: false, editorObservation: false },
    ])
  })

  it('starts Teacher check-ins on and records each change', async () => {
    const { activity, call } = setup()
    expect((await call({ event: 'open' })).profile.teacherCheckIns).toBe(true)

    expect((await call({ event: 'profile_changed', teacherCheckIns: false })).profile.teacherCheckIns).toBe(false)
    expect((await call({ event: 'open' })).profile.teacherCheckIns).toBe(false)
    await call({ event: 'profile_changed', teacherCheckIns: true })
    expect((await call({ event: 'open' })).profile.teacherCheckIns).toBe(true)
    expect(activity.events.map(event => event.payload)).toEqual([
      { displayName: false, picture: false, teacherCheckIns: false },
      { displayName: false, picture: false, teacherCheckIns: true },
    ])
  })

  it('refuses a Teacher check-ins setting that is not on or off', async () => {
    const { activity, call } = setup()
    await expect(call({ event: 'profile_changed', teacherCheckIns: 'no' })).rejects.toMatchObject({ statusCode: 400 })
    expect((await call({ event: 'open' })).profile.teacherCheckIns).toBe(true)
    expect(activity.events).toEqual([])
  })

  it('refuses an editor observation setting that is not on or off', async () => {
    const { activity, call } = setup()
    await expect(call({ event: 'profile_changed', editorObservation: 'yes' })).rejects.toMatchObject({
      name: 'StudentRequestError',
      statusCode: 400,
    })
    expect((await call({ event: 'open' })).profile.editorObservation).toBe(false)
    expect(activity.events).toEqual([])
  })

  it('changes only the signed-in student\'s editor observation', async () => {
    const { profile, call } = setup()
    const asBinh = { sessionStudentId: otherStudentId, email: 'binh@example.com' }
    const state = await call({ event: 'profile_changed', editorObservation: true, studentId }, asBinh)
    expect(state.profile.editorObservation).toBe(true)
    expect((await profile.read(otherStudentId)).editorObservation).toBe(true)
    expect((await profile.read(studentId)).editorObservation).toBe(false)
  })

  it('rejects a profile change that tries to set the student number on its own', async () => {
    const { activity, call } = setup()
    await expect(call({ event: 'profile_changed', studentNumber: 'SWB9999' })).rejects.toMatchObject({
      name: 'StudentRequestError',
      statusCode: 400,
    })
    expect((await call({ event: 'open' })).profile.studentNumber).toBe('SWB0002')
    expect(activity.events).toEqual([])
  })

  it('rejects a picture that is not a JPEG, PNG or WebP', async () => {
    const { call } = setup()
    await expect(call({
      event: 'profile_changed',
      picture: { contentType: 'image/gif', base64: tinyPng },
    })).rejects.toMatchObject({ statusCode: 400, message: /JPEG, PNG or WebP/ })
  })

  it('rejects a picture larger than 2 MB', async () => {
    const { call } = setup()
    const bytes = Buffer.alloc(2 * 1024 * 1024 + 1)
    await expect(call({
      event: 'profile_changed',
      picture: { contentType: 'image/png', base64: bytes.toString('base64') },
    })).rejects.toMatchObject({ statusCode: 400, message: /2 MB/ })
  })

  it('stores a square picture and shows it on the profile', async () => {
    const { activity, call } = setup()
    const state = await call({
      event: 'profile_changed',
      picture: { contentType: 'image/png', base64: tinyPng },
    })
    expect(state.profile.pictureUrl).toMatch(/^memory:6f1b0c1e/)
    expect(activity.events.map(event => event.type)).toEqual(['profile_changed'])
    expect(activity.events[0]?.payload).toEqual({ displayName: false, picture: true })
    expect(JSON.stringify(activity.events)).not.toContain(tinyPng)
  })

  it('keeps a moved module and refuses to remove one', async () => {
    const { activity, call } = setup()
    const moved = await call({ event: 'mindmap_moved', kind: 'module', id: 'getting_started', x: 12, y: 40 })
    expect(moved.mindmap.positions).toEqual([{ moduleId: 'getting_started', x: 12, y: 40 }])
    await expect(call({ event: 'module_removed', moduleId: 'getting_started' })).rejects.toMatchObject({ statusCode: 400 })
    expect((await call({ event: 'open' })).mindmap.positions).toEqual([{ moduleId: 'getting_started', x: 12, y: 40 }])
    expect(activity.events).toEqual([{
      studentId,
      courseId,
      type: 'mindmap_moved',
      payload: { kind: 'module', id: 'getting_started' },
    }])
  })

  it('imports a device arrangement once', async () => {
    const { activity, call } = setup()
    const imported = await call({
      event: 'import_arrangement',
      positions: [
        { moduleId: 'getting_started', x: 1, y: 2 },
        { moduleId: 'variables', x: 3, y: 4 },
      ],
    })
    expect(imported.mindmap.positions).toEqual([
      { moduleId: 'getting_started', x: 1, y: 2 },
      { moduleId: 'variables', x: 3, y: 4 },
    ])
    await call({
      event: 'import_arrangement',
      positions: [{ moduleId: 'strings', x: 9, y: 9 }],
    })
    expect((await call({ event: 'open' })).mindmap.positions).toEqual([
      { moduleId: 'getting_started', x: 1, y: 2 },
      { moduleId: 'variables', x: 3, y: 4 },
    ])
    expect(activity.events).toEqual([{
      studentId,
      courseId,
      type: 'mindmap_moved',
      payload: { imported: true },
    }])
  })

  it('does not restore a local arrangement after an account reset', async () => {
    const { activity, call } = setup()
    await call({ event: 'mindmap_moved', kind: 'module', id: 'getting_started', x: 12, y: 40 })
    expect((await call({ event: 'reset_arrangement' })).mindmap.positions).toEqual([])
    const state = await call({
      event: 'import_arrangement',
      positions: [{ moduleId: 'getting_started', x: 1, y: 2 }],
    })
    expect(state.mindmap.positions).toEqual([])
    expect(activity.events.map(event => event.payload)).toEqual([
      { kind: 'module', id: 'getting_started' },
      { reset: true },
    ])
  })

  it('creates, recolours, links and deletes a note, one event each', async () => {
    const { activity, call } = setup()
    const created = await call({ event: 'note_created', text: 'A loop keeps going', colour: 'brand', x: 5, y: 6, target: { kind: 'module', moduleId: 'loops' } })
    const note = created.mindmap.notes[0]
    expect(note).toMatchObject({ text: 'A loop keeps going', colour: 'brand', x: 5, y: 6 })
    const other = await call({ event: 'note_created', text: 'Indexes start at zero', colour: 'ink', x: 8, y: 1, target: { kind: 'module', moduleId: 'strings' } })
    const second = other.mindmap.notes.find(item => item.text === 'Indexes start at zero')
    await call({ event: 'note_changed', noteId: note!.id, text: 'A loop keeps a running total', colour: 'emerald' })
    await call({ event: 'note_linked', noteId: note!.id, target: { kind: 'note', noteId: second!.id } })
    const linked = await call({ event: 'open' })
    expect(linked.mindmap.links).toEqual([
      expect.objectContaining({ fromNoteId: note!.id, target: { kind: 'module', moduleId: 'loops' } }),
      expect.objectContaining({ fromNoteId: second!.id, target: { kind: 'module', moduleId: 'strings' } }),
      expect.objectContaining({ fromNoteId: note!.id, target: { kind: 'note', noteId: second!.id } }),
    ])
    const linkId = linked.mindmap.links.find(link => link.target.kind === 'note')!.id
    await call({ event: 'note_unlinked', linkId })
    await call({ event: 'note_deleted', noteId: note!.id })
    const after = await call({ event: 'open' })
    expect(after.mindmap.notes.map(item => item.id)).toEqual([second!.id])
    expect(after.mindmap.links).toEqual([
      expect.objectContaining({ fromNoteId: second!.id, target: { kind: 'module', moduleId: 'strings' } }),
    ])
    expect(activity.events.map(event => event.type)).toEqual([
      'note_created',
      'note_created',
      'note_changed',
      'note_linked',
      'note_unlinked',
      'note_deleted',
    ])
    expect(JSON.stringify(activity.events)).not.toContain('A loop keeps')
  })

  it('creates a note and its first link in one event', async () => {
    const { activity, call } = setup()
    const created = await call({ event: 'note_created', text: 'A loop', colour: 'brand', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' } })
    const note = created.mindmap.notes[0]!
    expect(created.mindmap.links).toEqual([
      expect.objectContaining({ fromNoteId: note.id, target: { kind: 'module', moduleId: 'loops' } }),
    ])
    expect(activity.events.map(event => event.type)).toEqual(['note_created'])
    expect(activity.events[0]!.payload).toMatchObject({ noteId: note.id })
  })

  it('creates a note linked to another note', async () => {
    const { call } = setup()
    const first = await call({ event: 'note_created', text: 'One', colour: 'ink', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' } })
    const firstId = first.mindmap.notes[0]!.id
    const second = await call({ event: 'note_created', text: 'Two', colour: 'ink', x: 2, y: 2, target: { kind: 'note', noteId: firstId } })
    expect(second.mindmap.links).toContainEqual(expect.objectContaining({ target: { kind: 'note', noteId: firstId } }))
  })

  it.each([
    { name: 'no target', extra: {} },
    { name: 'an unknown module', extra: { target: { kind: 'module', moduleId: 'nope' } } },
    { name: 'an unknown note', extra: { target: { kind: 'note', noteId: '6f1b0c1e-9999-4999-8999-999999999999' } } },
  ])('refuses a new note with $name and stores nothing', async ({ extra }) => {
    const { activity, call } = setup()
    await expect(call({ event: 'note_created', text: 'Orphan', colour: 'ink', x: 1, y: 1, ...extra })).rejects.toMatchObject({ statusCode: 400 })
    expect((await call({ event: 'open' })).mindmap.notes).toEqual([])
    expect(activity.events).toEqual([])
  })

  it('refuses removing the last link of a note', async () => {
    const { activity, call } = setup()
    const created = await call({ event: 'note_created', text: 'A loop', colour: 'brand', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' } })
    const linkId = created.mindmap.links[0]!.id
    await expect(call({ event: 'note_unlinked', linkId })).rejects.toMatchObject({ statusCode: 400, message: /at least one link/ })
    expect((await call({ event: 'open' })).mindmap.links).toHaveLength(1)
    expect(activity.events.map(event => event.type)).toEqual(['note_created'])
  })

  it('removes a link when the note keeps another', async () => {
    const { call } = setup()
    const created = await call({ event: 'note_created', text: 'A loop', colour: 'brand', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' } })
    const noteId = created.mindmap.notes[0]!.id
    const linked = await call({ event: 'note_linked', noteId, target: { kind: 'module', moduleId: 'strings' } })
    const first = linked.mindmap.links.find(link => link.target.kind === 'module' && link.target.moduleId === 'loops')!
    const after = await call({ event: 'note_unlinked', linkId: first.id })
    expect(after.mindmap.links).toHaveLength(1)
  })

  it('does not sign the profile picture on a mindmap event', async () => {
    const { profile, call } = setup()
    await call({ event: 'profile_changed', picture: { contentType: 'image/png', base64: tinyPng } })
    expect((await profile.read(studentId)).picturePath).not.toBeNull()
    const open = await call({ event: 'open' })
    expect(open.profile.pictureUrl).not.toBeNull()
    const created = await call({ event: 'note_created', text: 'A loop', colour: 'brand', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' } })
    expect(created.profile.pictureUrl).toBeUndefined()
  })

  describe('note image', () => {
    const webp = { contentType: 'image/webp', base64: tinyPng }
    async function withNote(call: ReturnType<typeof setup>['call']) {
      const created = await call({ event: 'note_created', text: 'A loop', colour: 'brand', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' } })
      return created.mindmap.notes[0]!.id
    }

    it('stores one image in the student folder and shows it on the note', async () => {
      const { activity, call } = setup()
      const noteId = await withNote(call)
      const state = await call({ event: 'note_image_changed', noteId, image: webp })
      const note = state.mindmap.notes[0]!
      expect(note.imageUrl).toMatch(new RegExp(`^memory:${studentId}/notes/`))
      expect(activity.events.map(event => event.type)).toEqual(['note_created', 'note_changed'])
      expect(activity.events[1]?.payload).toEqual({ noteId, image: true })
      expect(JSON.stringify(activity.events)).not.toContain(tinyPng)
      const reopened = await call({ event: 'open' })
      expect(reopened.mindmap.notes[0]!.imageUrl).toBe(note.imageUrl)
    })

    it('replaces the image, leaving one, and removes it', async () => {
      const { call } = setup()
      const noteId = await withNote(call)
      const first = (await call({ event: 'note_image_changed', noteId, image: webp })).mindmap.notes[0]!.imageUrl
      const second = (await call({ event: 'note_image_changed', noteId, image: webp })).mindmap.notes[0]!.imageUrl
      expect(second).not.toBe(first)
      const removed = await call({ event: 'note_image_changed', noteId, image: null })
      expect(removed.mindmap.notes[0]!.imageUrl).toBeNull()
    })

    it('creates a note with its image in one request', async () => {
      const { activity, call } = setup()
      const state = await call({ event: 'note_created', text: 'A loop', colour: 'brand', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' }, image: webp })
      const note = state.mindmap.notes[0]!
      expect(note.imageUrl).toMatch(new RegExp(`^memory:${studentId}/notes/${note.id}-`))
      expect(activity.events.map(event => event.type)).toEqual(['note_created'])
      expect(JSON.stringify(activity.events)).not.toContain(tinyPng)
      expect((await call({ event: 'open' })).mindmap.notes[0]!.imageUrl).toBe(note.imageUrl)
    })

    it('refuses a new note whose image is not a picture, and writes nothing', async () => {
      const { call } = setup()
      await expect(call({ event: 'note_created', text: 'A loop', colour: 'brand', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' }, image: { contentType: 'image/gif', base64: tinyPng } }))
        .rejects.toMatchObject({ statusCode: 400 })
      expect((await call({ event: 'open' })).mindmap.notes).toEqual([])
    })

    it('shows a note without an image as having none', async () => {
      const { call } = setup()
      await withNote(call)
      expect((await call({ event: 'open' })).mindmap.notes[0]!.imageUrl).toBeNull()
    })

    it.each([
      { name: 'not WebP, JPEG or PNG', image: { contentType: 'image/gif', base64: tinyPng } },
      { name: 'empty', image: { contentType: 'image/webp', base64: '' } },
    ])('refuses an image that is $name', async ({ image }) => {
      const { call } = setup()
      const noteId = await withNote(call)
      await expect(call({ event: 'note_image_changed', noteId, image })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('refuses an image for a note the student does not have', async () => {
      const { call } = setup()
      const noteId = await withNote(call)
      await expect(call({ event: 'note_image_changed', noteId, image: webp }, { sessionStudentId: otherStudentId }))
        .rejects.toMatchObject({ statusCode: 400 })
    })
  })

  it('links a note to a module once', async () => {
    const { activity, call } = setup()
    const created = await call({ event: 'note_created', text: 'A loop keeps going', colour: 'brand', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' } })
    const noteId = created.mindmap.notes[0]!.id
    await call({ event: 'note_linked', noteId, target: { kind: 'module', moduleId: 'strings' } })
    await call({ event: 'note_linked', noteId, target: { kind: 'module', moduleId: 'strings' } })
    const linked = await call({ event: 'open' })
    expect(linked.mindmap.links).toHaveLength(2)
    expect(activity.events.map(event => event.type)).toEqual(['note_created', 'note_linked'])
  })

  it('rejects a note colour outside the palette', async () => {
    const { call } = setup()
    await expect(call({ event: 'note_created', text: 'Hmm', colour: 'neon', x: 0, y: 0, target: { kind: 'module', moduleId: 'loops' } })).rejects.toMatchObject({
      statusCode: 400,
      message: /colour/,
    })
  })

  it('keeps another student from seeing these notes through this handler', async () => {
    const { call } = setup()
    await call({ event: 'note_created', text: 'Only An', colour: 'rose', x: 1, y: 1, target: { kind: 'module', moduleId: 'loops' } })
    const other = await call({ event: 'open' }, { sessionStudentId: otherStudentId, email: 'binh@example.com' })
    expect(other.mindmap.notes).toEqual([])
    expect(other.profile).toMatchObject({ displayName: 'Bình', studentNumber: 'SWB0001', email: 'binh@example.com' })
  })

  // Stored mastery is derived from evidence alone (ADRs 0002 and 0008). Everything a student does
  // here is activity or their own map and profile, so a run of it leaves the stored number as it was.
  it('leaves the stored mastery untouched', async () => {
    const { call } = setup()
    const mastery = createMemoryMasteryStore()
    const planted = moduleIds.map(moduleId => ({ moduleId, mastery: 0.42, passedExercise: false, everMastered: false }))
    await mastery.save(studentId, planted)

    await call({ event: 'signed_in' })
    await call({ event: 'module_opened', moduleId: 'getting_started' })
    await call({ event: 'code_run', exerciseId: 'say_hello' })
    await call({ event: 'mode_switched', mode: 'practice' })
    await call({ event: 'layout_switched', layout: 'mindmap' })
    await call({ event: 'profile_changed', displayName: 'Anne' })
    await call({ event: 'note_created', text: 'Loops repeat', colour: 'rose', x: 1, y: 2, target: { kind: 'module', moduleId: 'loops' } })

    expect(await mastery.forStudent(studentId)).toEqual(planted)
  })

  describe('campus', () => {
    it('shows the campus on the profile, and null when none is chosen', async () => {
      const { call } = setup()
      expect((await call({ event: 'open' })).profile.campus).toBe('Hanoi')
      expect((await call({ event: 'open' }, { sessionStudentId: otherStudentId, email: 'binh@example.com' })).profile.campus).toBeNull()
    })

    it('lets a student with no campus choose one, once', async () => {
      const { profile, call } = setup()
      const asBinh = { sessionStudentId: otherStudentId, email: 'binh@example.com' }
      const chosen = await call({ event: 'campus_chosen', campus: 'Can Tho' }, asBinh)
      expect(chosen.profile.campus).toBe('Can Tho')
      expect((await profile.read(otherStudentId)).campus).toBe('Can Tho')
      await expect(call({ event: 'campus_chosen', campus: 'Hanoi' }, asBinh)).rejects.toMatchObject({
        name: 'StudentRequestError',
        statusCode: 400,
        message: 'Your campus is already chosen. Ask the administrator to change it.',
      })
      expect((await profile.read(otherStudentId)).campus).toBe('Can Tho')
    })

    it('refuses a campus that is not one of the four', async () => {
      const { call } = setup()
      await expect(call({ event: 'campus_chosen', campus: 'Mars' }, { sessionStudentId: otherStudentId }))
        .rejects.toMatchObject({ statusCode: 400, message: 'Choose Hanoi, Da Nang, Ho Chi Minh City or Can Tho.' })
    })

    it('refuses a student changing a campus through the profile', async () => {
      const { profile, call } = setup()
      await expect(call({ event: 'profile_changed', campus: 'Can Tho' })).rejects.toMatchObject({
        statusCode: 400,
        message: 'The campus cannot be changed here. Ask the administrator.',
      })
      await expect(call({ event: 'profile_changed', displayName: 'An', campus: 'Can Tho' })).rejects.toMatchObject({ statusCode: 400 })
      expect((await profile.read(studentId)).campus).toBe('Hanoi')
    })

    it('holds a student with no campus out of the workspace events until they choose', async () => {
      const { activity, call } = setup()
      const asBinh = { sessionStudentId: otherStudentId, email: 'binh@example.com' }
      await expect(call({ event: 'module_opened', moduleId: 'loops' }, asBinh)).rejects.toMatchObject({
        statusCode: 403,
        message: 'Choose your campus before studying.',
      })
      expect(activity.events).toEqual([])
      // Opening, signing in and the profile stay reachable so the step can show.
      await call({ event: 'open' }, asBinh)
      await call({ event: 'signed_in' }, asBinh)
    })
  })

  describe('department', () => {
    const lecturer = { staffEmail: async () => 'Lecturer@example.com' }

    it('lets a lecturer choose a department and change it later', async () => {
      const { activity, call } = setup()
      expect((await call({ event: 'open' }, lecturer)).profile.department).toBeNull()

      expect((await call({ event: 'profile_changed', department: 'Business' }, lecturer)).profile.department).toBe('Business')
      expect((await call({ event: 'profile_changed', department: 'Media' }, lecturer)).profile.department).toBe('Media')
      expect((await call({ event: 'open' }, lecturer)).profile).toMatchObject({ department: 'Media', displayName: 'An', editorObservation: false, teacherCheckIns: true })
      expect(activity.events.map(event => event.payload)).toEqual([
        { displayName: false, picture: false, department: true },
        { displayName: false, picture: false, department: true },
      ])
    })

    it.each([
      { name: 'a student', email: 'an@example.com', department: 'Business' },
      { name: 'an account with no confirmed email', email: null, department: 'Business' },
      { name: 'an unknown value', email: 'lecturer@example.com', department: 'Physics' },
      { name: 'an empty value', email: 'lecturer@example.com', department: '' },
      { name: 'a null value', email: 'lecturer@example.com', department: null },
    ])('refuses $name and saves nothing', async ({ email, department }) => {
      const { activity, profile, call } = setup()
      const before = await profile.read(studentId)
      await expect(call({ event: 'profile_changed', department, displayName: 'Changed' }, { staffEmail: async () => email }))
        .rejects.toMatchObject({ name: 'StudentRequestError', statusCode: 400 })
      expect(await profile.read(studentId)).toEqual(before)
      expect(activity.events).toEqual([])
    })

    it('looks the role up only for a request that carries a department', async () => {
      const { call } = setup()
      const failing = { staffEmail: async (): Promise<string | null> => { throw new Error('The role was looked up.') } }
      await call({ event: 'open' }, failing)
      await call({ event: 'profile_changed', displayName: 'Anne' }, failing)
      await expect(call({ event: 'profile_changed', department: 'Media' }, failing)).rejects.toThrow('The role was looked up.')
    })
  })
})
