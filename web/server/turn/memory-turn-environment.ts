import { createMemoryActivityLog } from '../activity-recorder'
import { defaultCourseId } from '../course'
import { couldNotCheck } from '../sandbox'
import { createMemoryConversationStore } from '../storage/conversation-store'
import { createMemoryCourseStore } from '../storage/course-store'
import { createMemoryDecisionLogStore } from '../storage/decision-log'
import { createMemoryInterviewStore } from '../storage/memory-interview-store'
import type { ProfileStore } from '../storage/profile-store'
import { createMemoryQuizAnswerStore } from '../storage/quiz-answer-store'
import { createMemoryStudySuggestionStore } from '../storage/study-suggestion-store'
import { createMemorySubmissionStore } from '../storage/submission-store'
import { createMemoryTeacherRunLog } from '../storage/teacher-run-log'
import { createMemoryEvidenceStore, createMemoryMasteryStore, createMemoryUnlockStore } from '../student-model'
import type { TurnEnvironment } from './turn-environment'

// A turn environment that keeps everything in memory, for tests, OffEval and the injection
// suite. Pass the stores the caller seeds or reads; each one left out starts empty. Both daily
// allowances admit every call, the sandbox refuses every submission, no plan is kept and there is
// no corpus to search.
export function createMemoryTurnEnvironment(given: Partial<TurnEnvironment> = {}): TurnEnvironment {
  const overrides = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)) as Partial<TurnEnvironment>
  const quizAnswers = overrides.quizAnswers ?? createMemoryQuizAnswerStore()
  return {
    conversations: createMemoryConversationStore(),
    courses: createMemoryCourseStore(),
    courseId: defaultCourseId,
    evidence: createMemoryEvidenceStore(quizAnswers.observationsForStudent),
    unlocks: createMemoryUnlockStore(),
    mastery: createMemoryMasteryStore(),
    activity: createMemoryActivityLog(overrides.now),
    sandbox: { async check() { return { outcome: 'refused', message: couldNotCheck } } },
    submissions: createMemorySubmissionStore(),
    dailyPlans: null,
    studySuggestions: createMemoryStudySuggestionStore(),
    decisions: createMemoryDecisionLogStore(),
    interviews: createMemoryInterviewStore(),
    profile: defaultProfiles,
    analysisRuns: { async record() {} },
    stateVersions: null,
    teacherRuns: createMemoryTeacherRunLog(),
    dailyTurns: { take: async () => true },
    coLearnerAllowance: { take: async () => true },
    passageSearch: null,
    deferAfterReply() {},
    ...overrides,
    quizAnswers,
  }
}

// Every student with the choices a new profile starts with: observation off, check-ins on.
const defaultProfiles: ProfileStore = {
  async read() {
    return { displayName: 'Student', studentNumber: '', campus: null, department: null, picturePath: null, editorObservation: false, teacherCheckIns: true }
  },
  async chooseCampus() {
    return 'chosen'
  },
  async save() {
    throw new Error('Pass a profile store to change a profile.')
  },
}
