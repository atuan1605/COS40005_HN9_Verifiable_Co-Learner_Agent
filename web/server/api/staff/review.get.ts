import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleStaffReview } from '../../staff-review'
import { createSupabaseActivityLog } from '../../storage/supabase-activity-log'
import { createSupabaseCourseStore } from '../../storage/supabase-course-store'
import { createSupabaseDecisionLogStore } from '../../storage/supabase-decision-log'
import { createSupabaseEvidenceStore } from '../../storage/supabase-evidence-store'
import { createSupabaseMistakeAnalysisStore } from '../../storage/supabase-mistake-analysis-store'
import { createSupabaseQuizAnswerStore } from '../../storage/supabase-quiz-answer-store'
import { createSupabaseSubmissionStore } from '../../storage/supabase-submission-store'
import { createSupabaseStaffAccessLog } from '../../storage/supabase-staff-access-log'
import { createSupabaseStaffReviewStore } from '../../storage/supabase-staff-review-store'

export default apiRoute(async (event, { config, connection }) => handleStaffReview({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  lecturerEmails: config.lecturerEmails,
  studentNumber: String(getQuery(event).studentNumber ?? ''),
  store: createSupabaseStaffReviewStore(connection),
  accessLog: createSupabaseStaffAccessLog(connection),
  courses: createSupabaseCourseStore(connection),
  patternSources: (courseId) => {
    const studentData = { ...connection, courseId }
    return {
      evidence: createSupabaseEvidenceStore(studentData),
      submissions: createSupabaseSubmissionStore(studentData),
      activity: createSupabaseActivityLog(connection),
      decisions: createSupabaseDecisionLogStore(studentData),
      quizAnswers: createSupabaseQuizAnswerStore(studentData),
      analysisRuns: createSupabaseMistakeAnalysisStore(connection),
    }
  },
}))
