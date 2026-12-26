import { describe, expect, it } from 'vitest'
import { handleEnrollment } from '../../server/lecturer/handle-enrollment'
import type { StudentAccount } from '../../server/storage/supabase-enrollment-store'

const an: StudentAccount = { id: 'an-id', displayName: 'An', studentNumber: 'SWB0001', campus: 'Hanoi', email: 'an@example.com' }
const shown = { displayName: 'An', studentNumber: 'SWB0001', campus: 'Hanoi', email: 'an@example.com' }
const courseId = 'intro_python'

function setup(enrolled: string[] = []) {
  const members = new Set(enrolled)
  // The lecturer's own account has a student profile row, as in the database.
  const accounts = [an, { ...an, id: 'staff-id', studentNumber: 'SWB0009', email: 'lecturer@example.com' }]
  const store = {
    ownsCourse: async (email: string, id: string) => email === 'lecturer@example.com' && id === courseId,
    findByEmail: async (email: string) => accounts.find(account => account.email === email) ?? null,
    findByNumber: async (number: string) => accounts.find(account => account.studentNumber === number) ?? null,
    isEnrolled: async (_course: string, id: string) => members.has(id),
    enroll: async (_course: string, id: string) => { members.add(id) },
    unenroll: async (_course: string, id: string) => { members.delete(id) },
  }
  const call = (body: unknown, email: string | null = 'Lecturer@example.com') =>
    handleEnrollment({ email, lecturerEmails: 'lecturer@example.com, other@example.com', adminEmails: 'owner@example.com', store, body })
  return { members, call }
}

describe('adding and removing a student', () => {
  it('shows who an email belongs to and adds nobody yet', async () => {
    const { members, call } = setup()
    await expect(call({ action: 'find', courseId, email: ' AN@example.com ' })).resolves.toEqual({ student: { ...shown, enrolled: false } })
    expect(members.size).toBe(0)
  })

  it('adds the student, then says they are already enrolled', async () => {
    const { members, call } = setup()
    await expect(call({ action: 'add', courseId, email: 'an@example.com' })).resolves.toEqual({ student: { ...shown, enrolled: true } })
    expect([...members]).toEqual(['an-id'])
    await expect(call({ action: 'find', courseId, email: 'an@example.com' })).resolves.toMatchObject({ student: { enrolled: true } })
  })

  it('removes an enrolled student, and refuses one who is not in the course', async () => {
    const { members, call } = setup(['an-id'])
    await expect(call({ action: 'remove', courseId, studentNumber: 'SWB0001' })).resolves.toMatchObject({ student: { enrolled: false } })
    expect(members.size).toBe(0)
    await expect(call({ action: 'remove', courseId, studentNumber: 'SWB0001' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it.each([
    { name: 'no session', email: null, statusCode: 401 },
    { name: 'a student', email: 'an@example.com', statusCode: 403 },
    { name: 'a lecturer of another course', email: 'other@example.com', statusCode: 404 },
  ])('refuses $name', async ({ email, statusCode }) => {
    const { members, call } = setup()
    for (const action of ['find', 'add']) {
      await expect(call({ action, courseId, email: 'an@example.com' }, email)).rejects.toMatchObject({ statusCode })
    }
    expect(members.size).toBe(0)
  })

  it.each([
    { email: 'nobody@example.com', statusCode: 404 },
    { email: 'lecturer@example.com', statusCode: 400 },
    { email: 'owner@example.com', statusCode: 400 },
    { email: 'an', statusCode: 400 },
  ])('answers $statusCode for the email $email', async ({ email, statusCode }) => {
    await expect(setup().call({ action: 'add', courseId, email })).rejects.toMatchObject({ statusCode })
  })
})
