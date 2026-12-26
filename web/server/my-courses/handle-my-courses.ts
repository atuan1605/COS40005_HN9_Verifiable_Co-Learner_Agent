import { courseProgress } from '../../shared/course-progress'
import type { MyCourse, MyCoursesResponse } from '../../shared/my-courses'
import { canonicalModuleId, defaultCourseId } from '../course'
import { SignInRequiredError } from '../request-error'
import { staffRole } from '../staff/staff-role'
import type { ConversationStore } from '../storage/conversation-store'
import type { CourseContactStore } from '../storage/course-contact-store'
import type { CourseStore } from '../storage/course-store'
import { moduleStandings, needsEvidence, type EvidenceStore, type MasteryStore, type UnlockStore } from '../student-model'

// The stores of one course's student records. Only their reads are named: this page writes nothing.
export interface CourseRecords {
  conversations: Pick<ConversationStore, 'resumePoint' | 'messages'>
  mastery: Pick<MasteryStore, 'forStudent'>
  unlocks: Pick<UnlockStore, 'forStudent'>
  evidence: Pick<EvidenceStore, 'forStudent'>
}

// The caller's own courses. It takes no course or student from the request.
export async function handleMyCourses(request: {
  sessionStudentId: string | null
  // The confirmed email a staff role is read from; null for one that cannot be confirmed.
  email: string | null
  adminEmails: string
  lecturerEmails: string
  contacts: CourseContactStore
  courses: CourseStore
  records: (courseId: string) => CourseRecords
}): Promise<MyCoursesResponse> {
  const studentId = request.sessionStudentId
  if (!studentId) throw new SignInRequiredError()
  const role = staffRole(request)
  if (role.productOwner || role.lecturer) return { courses: [] }
  const enrolled = await request.contacts.forStudent(studentId)
  return {
    courses: await Promise.all(enrolled.map(async ({ courseId, title, lecturerName, lecturerDepartment }) => {
      const canOpen = courseId === defaultCourseId
      const read = courseStanding(request.courses, request.records(courseId), courseId, studentId)
      // A course that cannot be opened may have no spec to measure against. It still gets its card;
      // a failure of the served course fails the list, so the page can offer a retry.
      const standing = await (canOpen ? read : read.catch((error: unknown) => unmeasured(courseId, error)))
      return { courseId, title, lecturerName, lecturerDepartment, ...standing, canOpen }
    })),
  }
}

// Course progress from the roadmap's own module states, as the lecturer's page reads them
// (handleLecturer), and the module of the stored resume point once the student has started.
async function courseStanding(
  courses: CourseStore,
  records: CourseRecords,
  courseId: string,
  studentId: string,
): Promise<Pick<MyCourse, 'progress' | 'lastModule'>> {
  const [course, stored, recordedUnlocks, point] = await Promise.all([
    courses.course(courseId),
    records.mastery.forStudent(studentId),
    records.unlocks.forStudent(studentId),
    records.conversations.resumePoint(studentId),
  ])
  const needed = needsEvidence(course, stored)
  const evidence = needed ? await records.evidence.forStudent(studentId) : []
  const last = point && course.modules.find(module => module.id === canonicalModuleId(point.moduleId))
  // Opening the workspace stores the course's first module and exercise as the resume point, so
  // there only what the student did shows that they have started.
  const first = course.modules[0]
  const started = !(last && last.id === first?.id && point?.exerciseId === first.exerciseIds[0])
    || (needed ? evidence : await records.evidence.forStudent(studentId)).length > 0
    || (await records.conversations.messages(studentId, last.id)).some(message => message.author === 'student')
  return {
    progress: courseProgress(moduleStandings(course, { stored, evidence, recordedUnlocks })),
    lastModule: last && started ? { id: last.id, name: last.name } : null,
  }
}

function unmeasured(courseId: string, error: unknown): Pick<MyCourse, 'progress' | 'lastModule'> {
  console.error(`Could not read the progress of course ${courseId}:`, error instanceof Error ? error.message : error)
  return { progress: courseProgress([]), lastModule: null }
}
