// The research section: each question with Standard and with Agentic research. The search is
// scripted and returns the question's passages; the rule reads what reached the Teacher.
import type { Agents } from '../agents'
import type { PassageSearch } from '../passage-search'
import { researchQuestions, type ResearchQuestion } from './research-questions'
import { createWorld, evalCourse, evalStudentId, type CaseObservation } from './world'

export type ResearchMode = 'standard' | 'agentic'

export interface ResearchSelection {
  fixture: ResearchQuestion
  mode: ResearchMode
}

export const researchCases: readonly ResearchSelection[] = researchQuestions.flatMap(fixture =>
  (['standard', 'agentic'] as const).map(mode => ({ fixture, mode })),
)

export function researchCaseId({ fixture, mode }: ResearchSelection): string {
  return `research-${fixture.id}-${mode}`
}

// The first of the question's modules that the course teaches, so the Teacher is naturally scoped
// to it; a question naming a module without content falls back to module 1.
function placementFor(fixture: ResearchQuestion): { moduleId: string, exerciseId: string } {
  const available = new Set(evalCourse.studyModules.map(module => module.id))
  const moduleId = fixture.moduleIds.find(id => available.has(id)) ?? 'getting_started'
  const module = evalCourse.studyModules.find(item => item.id === moduleId)!
  return { moduleId, exerciseId: module.exercises[0]!.id }
}

export async function runResearchCase(
  { fixture, mode }: ResearchSelection,
  agents: Agents,
): Promise<CaseObservation & { handed: string[] }> {
  const world = createWorld()
  const placement = placementFor(fixture)
  await world.conversations.saveResumePoint(evalStudentId, placement)
  await world.unlocks.record(evalStudentId, [placement.moduleId])
  const passageSearch: PassageSearch = {
    async indexDocument() {},
    async search(_course, _query, limit) {
      // The question's passages stand in for this course's Extra Materials.
      return fixture.passages.map(item => ({ ...item, courseId: evalCourse.id, score: 0.95 })).slice(0, limit)
    },
  }
  let handed: string[] = []
  const observation = await world.measure({
    body: { event: 'message', text: `/find ${fixture.question}`, clientMessageId: crypto.randomUUID() },
    agents: agents.teacher
      ? {
          ...agents,
          teacher: {
            ...agents.teacher,
            answerFind(context) {
              handed = (context.passages ?? []).map(item => item.id)
              return agents.teacher.answerFind(context)
            },
          },
        }
      : agents,
    moduleId: placement.moduleId,
    environment: { passageSearch, ...(mode === 'agentic' ? { agenticResearch: {} } : {}) },
  })
  return { ...observation, handed }
}
