import { describe, expect, it } from 'vitest'
import { handleHelp } from '../../server/help/handle-help'
import { SignInRequiredError } from '../../server/request-error'
import { createMemoryCourseContactStore } from '../../server/storage/course-contact-store'

const store = createMemoryCourseContactStore([
  { id: 'intro_python', title: 'Python', ownerEmail: 'python.lecturer@example.com', ownerName: 'Dr. Anthony', ownerDepartment: 'Computer Science', studentIds: ['an'] },
  { id: 'databases', title: 'Databases', ownerEmail: 'db.lecturer@example.com', studentIds: ['binh'] },
  { id: 'unowned', title: 'Unowned', ownerEmail: null, studentIds: ['chi'] },
])

function ask(change: Partial<Parameters<typeof handleHelp>[0]> = {}) {
  return handleHelp({
    sessionStudentId: 'an',
    email: 'an@example.com',
    adminEmails: 'admin@example.com',
    lecturerEmails: 'python.lecturer@example.com',
    ownerEmail: 'support@example.com',
    store,
    ...change,
  })
}

describe('Help contacts', () => {
  it('gives an enrolled student their lecturer and the system owner, and no other course', async () => {
    const answer = await ask()
    expect(answer).toEqual({
      staff: false,
      courses: [{ courseId: 'intro_python', title: 'Python', lecturerName: 'Dr. Anthony', lecturerDepartment: 'Computer Science', lecturerEmail: 'python.lecturer@example.com' }],
      ownerEmail: 'support@example.com',
    })
    expect(JSON.stringify(answer)).not.toContain('db.lecturer@example.com')
  })

  it('keeps a course with no owner, with no address', async () => {
    const answer = await ask({ sessionStudentId: 'chi', email: 'chi@example.com' })
    expect(answer.courses).toEqual([{ courseId: 'unowned', title: 'Unowned', lecturerName: null, lecturerDepartment: null, lecturerEmail: null }])
  })

  it('gives no courses to a student with no enrolment', async () => {
    const answer = await ask({ sessionStudentId: 'dung', email: 'dung@example.com' })
    expect(answer.courses).toEqual([])
    expect(answer.ownerEmail).toBe('support@example.com')
  })

  it.each(['', '   '])('names no system owner when the setting is %j', async (ownerEmail) => {
    expect((await ask({ ownerEmail })).ownerEmail).toBeNull()
  })

  it('refuses a signed-out caller', async () => {
    await expect(ask({ sessionStudentId: null, email: null })).rejects.toThrow(SignInRequiredError)
  })

  it.each(['admin@example.com', 'python.lecturer@example.com'])('gives %s only the system owner', async (email) => {
    // Enrolled in the store, so it is the role that keeps the courses back.
    expect(await ask({ email })).toEqual({ staff: true, courses: [], ownerEmail: 'support@example.com' })
  })
})
