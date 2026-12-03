// The Planning brief the Co-learner writes for the Teacher before a plan and
// before every revision. It is read from the student's verified records across
// every unlocked module, never from what an agent said. Each finding names the
// record it rests on and the module that record belongs to, so a plan step can
// carry a reason that quotes it. A passage the Co-learner retrieved for a
// concept question is a finding too, naming the passage as passage:<id>, so a
// materials step can suggest reading it.

import type { ReadingSuggestion } from '../../shared/turn'
import type { CoLearnerScope } from './scope'

// One finding: what the records show, in one short sentence.
export interface BriefFinding {
  // Stable for the record the finding is about.
  id: string
  // The verified record it names, e.g. exercise:say_hello or question:print-text.
  record: string
  moduleId: string
  text: string
}

export interface PlanningBrief {
  findings: readonly BriefFinding[]
  // Every record the brief was built from. The VerifyShield refuses a finding
  // that names a record this list does not hold.
  records: readonly string[]
  // The passages the brief's passage findings name, for the reading a
  // materials step may suggest.
  passages: readonly ReadingSuggestion[]
}

// The record a passage finding names.
export function passageRecord(passageId: string): string {
  return `passage:${passageId}`
}

// The passage ids the brief's findings name: the only passages a plan step may
// suggest reading.
export function briefPassageIds(findings: readonly { record: string }[]): string[] {
  return findings.flatMap(finding => finding.record.startsWith('passage:') ? [finding.record.slice('passage:'.length)] : [])
}

// The Co-learner's move for the brief, as the decision log records it.
export const planningBriefMove = 'planning_brief'

// One unlocked module as the brief reads it: its name and the content a finding
// can quote.
export interface BriefModule {
  id: string
  name: string
  exercises: readonly { id: string, title: string }[]
  quiz: readonly { id: string, prompt: string }[]
}

export interface PlanningBriefInput {
  // The unlocked modules, in course order.
  modules: readonly BriefModule[]
  // The unresolved-mistake targets the learning pattern holds per module.
  weakSpots: readonly {
    moduleId: string
    targets: readonly { kind: 'exercise' | 'question', id: string }[]
  }[]
  // Every quiz answer the server marked, correct or not.
  quizAnswers: readonly { moduleId: string, questionId: string, correct: boolean }[]
  masteries: readonly { moduleId: string, mastery: number }[]
  masteryThreshold: number
  // Each approach the student wrote, by module and exercise.
  approaches: readonly { moduleId: string, exerciseId: string }[]
  // Passages the Co-learner retrieved for a concept question, by module.
  passages?: readonly { moduleId: string, passage: ReadingSuggestion }[]
}

// The Planning brief for the turn's module. Readings of another module are
// ignored, so a materials step can only suggest reading in the open module.
export function planningBrief(scope: CoLearnerScope, input: PlanningBriefInput): PlanningBrief {
  const passages = input.passages?.filter(item => item.moduleId === scope.moduleId)
  return buildPlanningBrief({ ...input, passages })
}

export function buildPlanningBrief(input: PlanningBriefInput): PlanningBrief {
  const modules = new Map(input.modules.map(module => [module.id, module]))
  const records = new Set<string>()
  // One finding per record: a mistake is the stronger signal, so it wins over a
  // quiz answer or an approach on the same record.
  const findings = new Map<string, BriefFinding>()

  const add = (finding: BriefFinding) => {
    records.add(finding.record)
    if (!findings.has(finding.record)) findings.set(finding.record, finding)
  }

  for (const spot of input.weakSpots) {
    const module = modules.get(spot.moduleId)
    if (!module) continue
    for (const target of spot.targets) {
      const record = `${target.kind}:${target.id}`
      if (target.kind === 'exercise') {
        const exercise = module.exercises.find(item => item.id === target.id)
        if (!exercise) continue
        add({
          id: `mistake:${spot.moduleId}:${record}`,
          record,
          moduleId: spot.moduleId,
          text: `Mistakes on ${exercise.title} are still unresolved in ${module.name}.`,
        })
      }
      else {
        const question = module.quiz.find(item => item.id === target.id)
        if (!question) continue
        add({
          id: `mistake:${spot.moduleId}:${record}`,
          record,
          moduleId: spot.moduleId,
          text: wrongQuizText(question, module),
        })
      }
    }
  }

  for (const answer of input.quizAnswers) {
    if (answer.correct) continue
    const module = modules.get(answer.moduleId)
    const question = module?.quiz.find(item => item.id === answer.questionId)
    if (!module || !question) continue
    add({
      id: `quiz:${answer.moduleId}:question:${answer.questionId}`,
      record: `question:${answer.questionId}`,
      moduleId: answer.moduleId,
      text: wrongQuizText(question, module),
    })
  }

  for (const mastery of input.masteries) {
    const module = modules.get(mastery.moduleId)
    if (!module || mastery.mastery >= input.masteryThreshold) continue
    add({
      id: `mastery:${mastery.moduleId}`,
      record: `module:${mastery.moduleId}`,
      moduleId: mastery.moduleId,
      text: `Mastery of ${module.name} is ${Math.round(mastery.mastery * 100)} percent.`,
    })
  }

  for (const approach of input.approaches) {
    const module = modules.get(approach.moduleId)
    const exercise = module?.exercises.find(item => item.id === approach.exerciseId)
    if (!module || !exercise) continue
    add({
      id: `approach:${approach.moduleId}:exercise:${approach.exerciseId}`,
      record: `exercise:${approach.exerciseId}`,
      moduleId: approach.moduleId,
      text: `An approach for ${exercise.title} is written in ${module.name} but not yet tried.`,
    })
  }

  const passages = new Map<string, ReadingSuggestion>()
  for (const { moduleId, passage } of input.passages ?? []) {
    const module = modules.get(moduleId)
    if (!module) continue
    const record = passageRecord(passage.passageId)
    if (!passages.has(passage.passageId)) passages.set(passage.passageId, { ...passage })
    add({
      id: `passage:${moduleId}:${record}`,
      record,
      moduleId,
      text: `A concept question in ${module.name} was answered from §${passage.section} of ${passage.documentTitle}${passage.page === null ? '' : `, p. ${passage.page}`}.`,
    })
  }

  const order = new Map(input.modules.map((module, index) => [module.id, index]))
  return {
    findings: [...findings.values()].sort((left, right) =>
      (order.get(left.moduleId) ?? 0) - (order.get(right.moduleId) ?? 0) || left.id.localeCompare(right.id)),
    records: [...records].sort(),
    passages: [...passages.values()],
  }
}

function wrongQuizText(question: BriefModule['quiz'][number], module: BriefModule): string {
  return `The quiz question "${question.prompt}" was answered wrongly in ${module.name}.`
}
