import { z } from 'zod'
import { courseFromSpec } from './course'
import type { CourseSpec } from './course-spec'
import { refuseRetiredFields } from './retired-misconceptions'
import { normaliseCourseSpec } from './materials'

const exerciseCheck = z.strictObject({
  name: z.string(),
  expression: z.string(),
  expected: z.string(),
  feedback: z.string().trim().min(1).optional(),
})
export const exerciseSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string(),
  statement: z.string(),
  starterCode: z.string(),
  tests: z.tuple([exerciseCheck, exerciseCheck, exerciseCheck]),
  referenceSolution: z.string(),
})
export const quizQuestionSchema = z.strictObject({
  id: z.string().min(1),
  prompt: z.string(),
  choices: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  correctIndex: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  explanation: z.string(),
  choiceFeedback: z.partialRecord(z.enum(['0', '1', '2', '3']), z.string().trim().min(1)).optional(),
})
export const materialBlockSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), markdown: z.string().min(1) }),
  z.strictObject({ type: z.literal('code'), code: z.string().min(1) }),
  z.strictObject({ type: z.literal('image'), url: z.string().min(1), alt: z.string().min(1) }),
  z.strictObject({ type: z.literal('video'), url: z.string().min(1), title: z.string().min(1) }),
])
const moduleContent = z.strictObject({
  materials: z.array(materialBlockSchema).min(1),
  quiz: z.tuple([quizQuestionSchema, quizQuestionSchema, quizQuestionSchema]),
  exercises: z.tuple([exerciseSchema, exerciseSchema, exerciseSchema], exerciseSchema),
  hintLadder: z.tuple([z.string(), z.string(), z.string()]),
})
const courseSpec = z.strictObject({
  specVersion: z.literal(2),
  courseId: z.string().min(1),
  title: z.string().min(1),
  masteryThreshold: z.number().min(0.5).max(0.99),
  failuresBeforeRevision: z.int().min(1).max(10).optional(),
  description: z.strictObject({
    learn: z.array(z.string().min(1)).min(1),
    audience: z.array(z.string().min(1)).min(1),
    languages: z.array(z.string().min(1)).min(1),
    expectedHours: z.number().positive().max(1000),
  }).optional(),
  extraMaterials: z.array(z.strictObject({ title: z.string().trim().min(1), url: z.string().min(1) })).optional(),
  parts: z.array(z.string()),
  modules: z.array(z.strictObject({
    id: z.string().min(1),
    name: z.string(),
    part: z.string(),
    summary: z.string(),
    keywords: z.array(z.string()),
    content: moduleContent.optional(),
  })),
  outOfCourseKeywords: z.array(z.string()),
})

// Reads a spec a lecturer imports or saves. A spec that still names the retired
// misconception library is refused with the field and module, so the lecturer
// rewrites it as test and choice feedback; a stored spec is migrated on read instead.
export function parseCourseSpec(json: string): CourseSpec {
  const input: unknown = JSON.parse(json)
  refuseRetiredFields(input)
  const spec = courseSpec.parse(normaliseCourseSpec(input))
  courseFromSpec(spec)
  return spec
}
