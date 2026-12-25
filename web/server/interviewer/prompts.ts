import { materialsText } from '../../shared/materials'
import { asData, dataRule } from '../agents'
import type { Course } from '../course'
import type { StoredInterviewTurn } from '../storage/interview-store'
import type { StoredSubmission } from '../storage/submission-store'
import type { ModuleState } from '../../shared/turn'

// What the model is told. Module states reach it only as open or closed, and neither reference
// solutions nor quiz answers reach it at all.

const role = 'You are the Interviewer for a first-year Python course. A lecturer wants to see how deeply one student understands the course.'

export const questionInstructions = [
  role,
  'Ask the next question of the Interview: exactly one question, asking one thing, ending with a single question mark, in plain English.',
  'Never say or imply whether an answer was right or wrong, and never praise, correct, teach or hint. Do not comment on the last answer: just ask.',
  'Never write solution code or part of a solution. You may quote the student\'s own submitted code.',
  'The first question is easy and about a module open to the student. After a confident answer go deeper on the same topic: first what, then why, then what would change if, then use it somewhere new. When the student is stuck, move to another topic.',
  'Ask about a module closed to the student only after strong answers. Never ask about anything outside the course, and do not repeat a question.',
  'Give the id of the module the question is about.',
  dataRule,
].join(' ')

export const analysisInstructions = [
  role,
  'The Interview is over. Describe to the lecturer what you saw: a short summary, how far the student could explain each topic, what they misunderstood or left vague, and questions the lecturer may want to ask in person.',
  'Every topic and every unclear point must rest on at least one quote copied word for word from an answer, with that answer\'s question number. Keep quotes short and never alter their words.',
  'Never give a score, grade, level, pass, fail, percentage or recommendation: the lecturer judges. Be brief.',
  dataRule,
].join(' ')

const longestCode = 4000

export function courseText(course: Course, moduleStates?: Readonly<Record<string, ModuleState>>): string {
  return course.modules.map((module) => {
    const content = course.studyModules.find(item => item.id === module.id)
    const open = (moduleStates?.[module.id] ?? 'closed') !== 'closed'
    return [
      `## ${module.name}: module id ${module.id}${moduleStates ? `\n${module.id} (${open ? 'open' : 'closed'} to the student)` : ''}`,
      module.summary,
      ...(content && moduleStates ? [
        materialsText(content.materials),
        ...content.exercises.map(exercise => `Exercise ${exercise.title}: ${exercise.statement}`),
      ] : []),
    ].join('\n')
  }).join('\n\n')
}

// The latest submission of each exercise of this course, the only ones the Interviewer reads.
export function latestSubmissions(course: Course, submissions: readonly StoredSubmission[]): StoredSubmission[] {
  const latest = new Map<string, StoredSubmission>()
  for (const submission of submissions) {
    if (!course.modules.some(module => module.id === submission.moduleId)) continue
    const key = `${submission.moduleId}/${submission.exerciseId}`
    const held = latest.get(key)
    if (!held || held.createdAt <= submission.createdAt) latest.set(key, submission)
  }
  return [...latest.values()]
}

export function submissionsText(course: Course, submissions: readonly StoredSubmission[]): string {
  const latest = latestSubmissions(course, submissions)
  if (latest.length === 0) return 'The student has submitted no code. Ask from the course alone.'
  return latest.map((submission) => {
    const exercise = course.studyModules.find(item => item.id === submission.moduleId)
      ?.exercises.find(item => item.id === submission.exerciseId)
    return [
      `Exercise ${exercise?.title ?? submission.exerciseId} (module ${submission.moduleId}), ${submission.outcome}:`,
      asData(submission.code.slice(0, longestCode)),
    ].join('\n')
  }).join('\n')
}

export function turnsText(turns: readonly StoredInterviewTurn[]): string {
  if (turns.length === 0) return 'None yet.'
  return turns.map(turn => [
    `Question ${turn.number} (module ${turn.moduleId}${turn.notYetStudied ? ', not yet studied' : ''}): ${turn.question}`,
    turn.answer === null ? 'Not answered.' : `Answer:\n${asData(turn.answer)}`,
  ].join('\n')).join('\n')
}
