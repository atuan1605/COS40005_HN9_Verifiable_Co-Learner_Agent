import type { InterviewAnalysisStatus, StaffInterviews } from '../../shared/interview'
import { reviewAccess, StaffReviewError, type ReviewAccessRequest } from '../staff-review'
import type { InterviewStore, StoredInterview } from '../storage/interview-store'
import type { StaffAccessLog } from '../storage/staff-access-log'
import { startAnalysis, startPendingAnalyses, type InterviewAnalysisWork } from './analysis'
import { interviewLog } from './interview-log'
import { settledInterviews } from './settle'

export interface StaffInterviewsRequest extends ReviewAccessRequest {
  accessLog: StaffAccessLog
  interviews: (courseId: string) => InterviewStore
  // Set to ask for a failed analysis again.
  retry?: { interviewId: string }
  now?: () => Date
  analysis?: InterviewAnalysisWork
}

// A student's Interviews for staff, under the rule of `reviewAccess`. A lecturer's opening is
// logged before any is read. The analysis, and any sign of one, goes only to the lecturer who owns
// the course, never to an administrator who does not (ADR 0013).
export async function handleStaffInterviews(request: StaffInterviewsRequest): Promise<StaffInterviews> {
  const { email, student, actorRole, courseId, ownsCourse } = await reviewAccess(request)
  if (request.retry && !ownsCourse) throw new StaffReviewError(403, 'Only the course\'s lecturer may ask for the analysis again')

  // Only lecturers are logged; the owner's own visits are not tracked.
  if (actorRole === 'lecturer') await request.accessLog.record({ actorEmail: email, actorRole, studentId: student.id, courseId, opened: 'interviews' })

  const store = request.interviews(courseId)
  const now = request.now?.() ?? new Date()
  let interviews = await settledInterviews(store, [student.id], now)
  if (request.retry) {
    const wanted = interviews.find(interview => interview.id === request.retry!.interviewId)
    if (!wanted) throw new StaffReviewError(404, 'Interview not found')
    if (wanted.analysisStatus === 'failed' && request.analysis) {
      await startAnalysis(store, wanted, request.analysis)
      interviews = await store.forStudents([student.id])
    }
  }
  await startPendingAnalyses(store, interviews, request.analysis)

  return {
    student: { displayName: student.displayName, studentNumber: student.studentNumber },
    interviews: interviews.map(interview => ({
      ...interviewLog(interview),
      ...(ownsCourse ? { analysis: analysisOf(interview) } : {}),
    })),
  }
}

function analysisOf({ analysisStatus, analysis }: StoredInterview): InterviewAnalysisStatus {
  if (analysisStatus !== 'ready') return { status: analysisStatus }
  return analysis ? { status: 'ready', analysis } : { status: 'failed' }
}
