import { sessionStudentId } from '../../shared/student-id'
import { courseOutline, defaultCourseId } from '../course'
import { createSupabaseCourseStore } from '../storage/supabase-course-store'

// The Course outline of the published course, for any signed-in user. It reads
// nothing about the student and records nothing.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const studentId = await sessionStudentId(event)
  if (!studentId) throw createError({ statusCode: 401, statusMessage: 'Sign in required' })
  const config = useRuntimeConfig()
  const course = await createSupabaseCourseStore({ url: config.public.supabaseUrl, secretKey: config.supabaseSecretKey }).course(defaultCourseId)
  return courseOutline(course)
})
