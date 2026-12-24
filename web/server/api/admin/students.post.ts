import { adminRoute } from '../../admin/admin-route'
import { handleStudents } from '../../admin/students'
import { createSupabaseStudentDirectoryStore } from '../../storage/supabase-student-directory'

export default adminRoute(({ caller, body, connection }) => handleStudents({
  ...caller,
  students: createSupabaseStudentDirectoryStore(connection),
  body,
}))
