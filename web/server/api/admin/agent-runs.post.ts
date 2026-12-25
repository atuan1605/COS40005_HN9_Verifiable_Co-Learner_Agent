import { handleAgentRuns } from '../../admin/agent-runs'
import { adminRoute } from '../../admin/admin-route'
import { createSupabaseCoLearnerRunLog } from '../../storage/supabase-co-learner-run-log'
import { createSupabaseCourseStore } from '../../storage/supabase-course-store'
import { createSupabaseInterviewUsageLog } from '../../storage/interview-usage-log'
import { createSupabaseTeacherRunLog } from '../../storage/supabase-teacher-run-log'

export default adminRoute(({ caller, connection }) => handleAgentRuns({
  ...caller,
  teacherRuns: createSupabaseTeacherRunLog(connection),
  coLearnerRuns: createSupabaseCoLearnerRunLog(connection),
  interviews: createSupabaseInterviewUsageLog(connection),
  courses: createSupabaseCourseStore(connection),
}))
