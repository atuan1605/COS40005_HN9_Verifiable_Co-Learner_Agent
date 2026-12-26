import { createClient } from '@supabase/supabase-js'
import type { FoundStudent } from '../../shared/lecturer'

// Who is learning a course. A change to the course itself reaches all of them at once (ADR 0008),
// because every one of them has a stored mastery derived from its modules, exercises and questions.
export type StudentAccount = Omit<FoundStudent, 'enrolled'> & { id: string }

export interface EnrollmentStore {
  enrolledStudentIds: (courseId: string) => Promise<string[]>
  isEnrolled: (courseId: string, studentId: string) => Promise<boolean>
  ownsCourse: (lecturerEmail: string, courseId: string) => Promise<boolean>
  // The account with exactly this email, given in lower case, or null.
  findByEmail: (email: string) => Promise<StudentAccount | null>
  findByNumber: (studentNumber: string) => Promise<StudentAccount | null>
  enroll: (courseId: string, studentId: string) => Promise<void>
  // Ends the membership only. The student's work stays, and is theirs again if they are added back.
  unenroll: (courseId: string, studentId: string) => Promise<void>
}

export function createSupabaseEnrollmentStore({ url, secretKey }: {
  url: string
  secretKey: string
}): EnrollmentStore {
  const supabase = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  async function findBy(column: 'email' | 'student_number', value: string): Promise<StudentAccount | null> {
    const result = await supabase.from('student_directory')
      .select('id, display_name, student_number, email, campus').eq(column, value).maybeSingle()
    if (result.error) throw new Error(result.error.message)
    const row = result.data
    return row && { id: row.id, displayName: row.display_name, studentNumber: row.student_number, email: row.email, campus: row.campus }
  }

  return {
    findByEmail: email => findBy('email', email),
    findByNumber: studentNumber => findBy('student_number', studentNumber),
    async isEnrolled(courseId, studentId) {
      const result = await supabase.from('enrollments').select('student_id')
        .eq('course_id', courseId).eq('student_id', studentId).maybeSingle()
      if (result.error) throw new Error(result.error.message)
      return result.data !== null
    },
    async ownsCourse(lecturerEmail, courseId) {
      const result = await supabase.from('courses').select('id')
        .eq('id', courseId).eq('owner_email', lecturerEmail).maybeSingle()
      if (result.error) throw new Error(result.error.message)
      return result.data !== null
    },
    async enroll(courseId, studentId) {
      const result = await supabase.from('enrollments')
        .upsert({ course_id: courseId, student_id: studentId }, { onConflict: 'course_id,student_id', ignoreDuplicates: true })
      if (result.error) throw new Error(result.error.message)
    },
    async unenroll(courseId, studentId) {
      const result = await supabase.from('enrollments').delete().eq('course_id', courseId).eq('student_id', studentId)
      if (result.error) throw new Error(result.error.message)
    },
    async enrolledStudentIds(courseId) {
      const result = await supabase.from('enrollments').select('student_id')
        .eq('course_id', courseId).order('student_id')
      if (result.error) throw new Error(result.error.message)
      return result.data.map(row => row.student_id)
    },
  }
}
