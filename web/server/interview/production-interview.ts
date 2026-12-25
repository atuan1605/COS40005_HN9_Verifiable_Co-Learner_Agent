import { waitUntil } from '@vercel/functions'
import type { H3Event } from 'h3'
import { modelSettingsFrom, type RouteContext } from '../api-route'
import { currentCodeVersion } from '../code-version'
import { defaultCourseId } from '../course'
import { createConfiguredInterviewer } from '../interviewer'
import { modelAddressLocked } from '../language-model'
import { createSupabaseCourseStore } from '../storage/supabase-course-store'
import { createSupabaseDecisionLogStore } from '../storage/supabase-decision-log'
import { createSupabaseEvidenceStore } from '../storage/supabase-evidence-store'
import { createSupabaseInterviewStore } from '../storage/supabase-interview-store'
import { createSupabaseMasteryStore } from '../storage/supabase-mastery-store'
import { createSupabaseModelSettingsStore } from '../storage/supabase-model-settings-store'
import { createSupabaseSubmissionStore } from '../storage/supabase-submission-store'
import { createSupabaseUnlockStore } from '../storage/supabase-unlock-store'
import { afterResponse } from '../turn/after-response'
import type { InterviewAnalysisWork } from './analysis'
import { createInterviewerWork, type QuestionAsker } from './interviewer-work'

// The Supabase stores and the configured model behind InterOn, for the student, lecturer and
// staff routes, which all write a pending analysis after their reply.
export function productionInterview(event: H3Event, { config, connection }: RouteContext): {
  interviews: ReturnType<typeof createSupabaseInterviewStore>
  ask: QuestionAsker
  analysis: InterviewAnalysisWork
} {
  const courseId = defaultCourseId
  const studentData = { ...connection, courseId }
  const interviews = createSupabaseInterviewStore(studentData)
  const { ask, write } = createInterviewerWork({
    courses: createSupabaseCourseStore(connection),
    courseId,
    submissions: createSupabaseSubmissionStore(studentData),
    mastery: createSupabaseMasteryStore(studentData),
    evidence: createSupabaseEvidenceStore(studentData),
    unlocks: createSupabaseUnlockStore(studentData),
    interviews,
    decisions: createSupabaseDecisionLogStore(studentData),
    async interviewer(studentId) {
      const settings = (await createSupabaseModelSettingsStore(connection).read()) ?? modelSettingsFrom(config)
      return createConfiguredInterviewer(settings, { production: modelAddressLocked(), studentId })
    },
    codeVersion: currentCodeVersion(),
  })
  return {
    interviews,
    ask,
    analysis: {
      write,
      defer(work) {
        waitUntil(afterResponse(event.node.res, work).catch((error) => {
          console.error('Could not finish writing an Interview analysis.', error)
        }))
      },
    },
  }
}
