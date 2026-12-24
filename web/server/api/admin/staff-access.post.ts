import { adminRoute } from '../../admin/admin-route'
import { handleStaffAccess } from '../../admin/staff-access'
import { createSupabaseCourseStore } from '../../storage/supabase-course-store'
import { createSupabaseStaffAccessLog } from '../../storage/supabase-staff-access-log'

export default adminRoute(({ caller, connection }) => handleStaffAccess({
  ...caller,
  accessLog: createSupabaseStaffAccessLog(connection),
  courses: createSupabaseCourseStore(connection),
}))
