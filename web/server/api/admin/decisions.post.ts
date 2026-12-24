import { adminRoute } from '../../admin/admin-route'
import { handleDecisions } from '../../admin/decisions'
import { defaultCourseId } from '../../course'
import { createSupabaseDecisionLogStore } from '../../storage/supabase-decision-log'
import { createSupabaseStudentDirectoryStore } from '../../storage/supabase-student-directory'

export default adminRoute(({ caller, body, connection }) => handleDecisions({
  ...caller,
  // The decision log of the one course there is.
  decisions: createSupabaseDecisionLogStore({ ...connection, courseId: defaultCourseId }),
  students: createSupabaseStudentDirectoryStore(connection),
  body,
}))
