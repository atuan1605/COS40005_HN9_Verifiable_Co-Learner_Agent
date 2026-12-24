import type { AdminStaffAccess } from '../../shared/admin'
import type { CourseStore } from '../storage/course-store'
import type { StaffAccessLog } from '../storage/staff-access-log'
import { requireProductOwner, type AdministratorCaller } from './administrator'
import { moduleNamer } from './module-names'

const staffAccessShown = 200

// Who opened which student's records, newest first. Only an administrator reads it (ADR 0009). Each
// opening has the name of the module it showed; its id when the course no longer lists it.
export async function handleStaffAccess(
  request: AdministratorCaller & { accessLog: StaffAccessLog, courses: CourseStore },
): Promise<AdminStaffAccess> {
  requireProductOwner(request)
  const rows = await request.accessLog.list(staffAccessShown)
  const nameOf = await moduleNamer(rows.flatMap(row => row.moduleId && row.courseId ? [row.courseId] : []), request.courses)
  return { staffAccess: rows.map(row => ({ ...row, moduleName: row.moduleId && row.courseId ? nameOf(row.courseId, row.moduleId) : null })) }
}
