import { defaultCourseId, type Course } from '../course'
import type { Interviewer, InterviewRuling } from '../interviewer'
import type { ModelTokenUsage } from '../language-model'
import type { CourseStore } from '../storage/course-store'
import type { DecisionLogStore } from '../storage/decision-log'
import type { InterviewStore, StoredInterview } from '../storage/interview-store'
import type { SubmissionStore } from '../storage/submission-store'
import { moduleStandings, type EvidenceStore, type MasteryStore, type UnlockStore } from '../student-model'
import type { AnalysisWriter } from './analysis'

// The Interviewer put to work on one course: it loads what the agent reads, and records the
// VerifyShield's rulings and the tokens of each call. The module states are the roadmap's, read
// without writing anything: an Interview changes no mastery or unlock (ADR 0027).
export interface InterviewerWorkDeps {
  courses: CourseStore
  courseId?: string
  submissions: Pick<SubmissionStore, 'forStudent'>
  mastery: Pick<MasteryStore, 'forStudent'>
  evidence: Pick<EvidenceStore, 'forStudent'>
  unlocks: Pick<UnlockStore, 'forStudent'>
  interviews: Pick<InterviewStore, 'addQuestion' | 'addUsage'>
  decisions: Pick<DecisionLogStore, 'append'>
  interviewer: (studentId: string) => Promise<Interviewer>
  codeVersion?: string
  now?: () => Date
}

// Asks one question of an Interview and stores it. A question for an Interview that has ended
// meanwhile is not kept.
export type QuestionAsker = (interview: StoredInterview, number: number) => Promise<void>

export interface InterviewerWork {
  ask: QuestionAsker
  write: AnalysisWriter
}

export function createInterviewerWork(deps: InterviewerWorkDeps): InterviewerWork {
  const now = () => deps.now?.() ?? new Date()

  async function read(studentId: string) {
    const [course, submissions, stored, evidence, recordedUnlocks, interviewer] = await Promise.all([
      deps.courses.course(deps.courseId ?? defaultCourseId),
      deps.submissions.forStudent(studentId),
      deps.mastery.forStudent(studentId),
      deps.evidence.forStudent(studentId),
      deps.unlocks.forStudent(studentId),
      deps.interviewer(studentId),
    ])
    const standings = moduleStandings(course, { stored, evidence, recordedUnlocks })
    return {
      course,
      submissions,
      interviewer,
      moduleStates: Object.fromEntries(standings.map(standing => [standing.moduleId, standing.state])),
      unlockedModuleIds: standings.filter(standing => standing.state !== 'closed').map(standing => standing.moduleId),
    }
  }

  // Neither write may lose what the model was already asked for, so a failure is only reported.
  async function record(
    interview: StoredInterview,
    { course, unlockedModuleIds }: { course: Course, unlockedModuleIds: string[] },
    move: 'interview_question' | 'interview_analysis',
    moduleId: string | null,
    rulings: readonly InterviewRuling[],
    tokens: ModelTokenUsage,
  ): Promise<void> {
    const turnId = crypto.randomUUID()
    try {
      if (tokens.input !== null || tokens.output !== null) await deps.interviews.addUsage(interview.id, tokens)
    }
    catch (error) {
      console.error('Could not store the Interviewer\'s tokens.', error)
    }
    try {
      for (const ruling of rulings) {
        const deciding = ruling.checks.at(-1)
        if (!deciding) continue
        const blocked = ruling.decision === 'block'
        await deps.decisions.append({
          time: now().toISOString(),
          studentId: interview.studentId,
          turnId,
          agent: 'interviewer',
          outcome: 'ruled',
          proposedMove: move,
          proposedScope: blocked ? null : moduleId,
          verdict: ruling.decision,
          ruledMove: blocked ? null : move,
          ruledScope: blocked ? null : moduleId,
          ruleId: deciding.ruleId,
          reasonCode: deciding.reasonCode,
          ruleChecks: ruling.checks,
          // It has no tools.
          toolTrace: [],
          // The Interviewer does not read mastery.
          masteries: [],
          unlockedModuleIds,
          // These checks run whatever the switch says.
          verifyShieldOn: true,
          masteryThreshold: course.masteryThreshold,
          ...(!blocked && moduleId ? { moduleId } : {}),
          ...(deps.codeVersion === undefined ? {} : { codeVersion: deps.codeVersion }),
        })
      }
    }
    catch (error) {
      console.error('Could not log the Interviewer\'s rulings.', error)
    }
  }

  return {
    async ask(interview, number) {
      const context = await read(interview.studentId)
      const asked = await context.interviewer.askQuestion({
        course: context.course,
        moduleStates: context.moduleStates,
        submissions: context.submissions,
        turns: interview.turns,
        number,
        total: interview.questionCount,
      })
      await deps.interviews.addQuestion(interview.id, {
        number,
        question: asked.question,
        askedAt: now().toISOString(),
        moduleId: asked.moduleId,
        notYetStudied: asked.notYetStudied,
      })
      await record(interview, context, 'interview_question', asked.moduleId, asked.rulings, asked.tokens)
    },
    async write(interview) {
      const context = await read(interview.studentId)
      const written = await context.interviewer.writeAnalysis({
        course: context.course,
        submissions: context.submissions,
        turns: interview.turns,
      })
      await record(interview, context, 'interview_analysis', null, written.rulings, written.tokens)
      return written.analysis
    },
  }
}
