import type { Course } from '../course'
import type { StoredInterviewTurn } from '../storage/interview-store'
import type { ModuleState } from '../../shared/turn'

// The questions asked when the model gives none that passes: by depth (what, why, what would
// change, somewhere new) and by module.
const templates: readonly ((topic: string) => string)[][] = [
  [
    topic => `What do you know about ${topic}, in your own words?`,
    topic => `What is one idea from ${topic} that you could explain to a classmate?`,
  ],
  [
    topic => `Why would a program need what you learnt in ${topic}?`,
    topic => `Why do you think ${topic} is part of this course?`,
  ],
  [
    topic => `What would change in your programs if you could not use anything from ${topic}?`,
    topic => `What could go wrong in a program written by someone who misunderstood ${topic}?`,
  ],
  [
    topic => `Where could you use ${topic} outside the course exercises?`,
    topic => `How would you use ${topic} in a small program of your own design?`,
  ],
]

// Candidates in the order to try them: the open modules asked about least come first, each at the
// depth it has reached, and none already asked. The numbered ones at the end keep a long
// Interview about a small course from repeating itself.
export function preparedQuestions(input: {
  course: Course
  moduleStates: Readonly<Record<string, ModuleState>>
  turns: readonly StoredInterviewTurn[]
  number: number
}): { question: string, moduleId: string }[] {
  const { course, turns, number } = input
  const open = course.modules.filter(module => (input.moduleStates[module.id] ?? 'closed') !== 'closed')
  const times = (moduleId: string) => turns.filter(turn => turn.moduleId === moduleId).length
  const modules = [...(open.length > 0 ? open : course.modules)].sort((left, right) => times(left.id) - times(right.id))
  const asked = new Set(turns.map(turn => turn.question))

  const byDepth = templates.flatMap((_, offset) => modules.flatMap((module) => {
    const depth = (times(module.id) + offset) % templates.length
    return templates[depth]!.map(template => ({ question: template(module.name), moduleId: module.id }))
  }))
  return [
    ...byDepth,
    ...modules.map(module => ({ question: `What else can you say about ${module.name} for question ${number}?`, moduleId: module.id })),
    // For a module name that cannot pass the checks.
    ...modules.map(module => ({ question: `What else have you learnt in this course, for question ${number}?`, moduleId: module.id })),
  ].filter(candidate => !asked.has(candidate.question))
}
