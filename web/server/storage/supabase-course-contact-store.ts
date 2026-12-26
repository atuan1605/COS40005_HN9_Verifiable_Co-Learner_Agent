import { createClient } from '@supabase/supabase-js'
import type { CourseContactStore } from './course-contact-store'

export function createSupabaseCourseContactStore({ url, secretKey }: {
  url: string
  secretKey: string
}): CourseContactStore {
  const supabase = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return {
    async forStudent(studentId) {
      const enrollments = await supabase.from('enrollments').select('course_id').eq('student_id', studentId)
      if (enrollments.error) throw new Error(enrollments.error.message)
      if (enrollments.data.length === 0) return []
      const courses = await supabase.from('courses').select('id, title, owner_email')
        .in('id', enrollments.data.map(row => row.course_id)).order('title').order('id')
      if (courses.error) throw new Error(courses.error.message)
      // Without the names and departments the addresses still help, so a failed read leaves them out.
      const lecturers = await supabase.from('course_lecturers').select('course_id, name, department').in('course_id', courses.data.map(row => row.id))
      const profiles = new Map((lecturers.data ?? []).map(row => [row.course_id, row]))
      return courses.data.map(row => ({
        courseId: row.id,
        title: row.title,
        lecturerName: profiles.get(row.id)?.name ?? null,
        lecturerDepartment: profiles.get(row.id)?.department ?? null,
        lecturerEmail: row.owner_email,
      }))
    },
  }
}
