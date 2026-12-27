import { z } from 'zod'
import { assistantMessageLimit, assistantMessagesSent, type AssistantRequest } from '../../shared/assistant'

// What the Course editor sends is untrusted: every list and text is bounded, and so is the whole
// request. A draft may hold empty fields, so nothing here requires one to be filled.
const requestLimit = 300_000
const text = z.string().max(20_000)
const id = z.string().min(1).max(200)

const details = { id, name: text, summary: text, keywords: z.array(text).max(100) }

const block = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), markdown: text }),
  z.object({ type: z.literal('code'), code: text }),
  z.object({ type: z.literal('image'), url: text, alt: text }),
  z.object({ type: z.literal('video'), url: text, title: text }),
])
const question = z.object({
  id,
  prompt: text,
  choices: z.tuple([text, text, text, text]),
  correctIndex: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  explanation: text,
  choiceFeedback: z.partialRecord(z.enum(['0', '1', '2', '3']), text).optional(),
})
const check = z.object({ name: text, expression: text, expected: text, feedback: text.optional() })
const exercise = z.object({
  id,
  title: text,
  statement: text,
  starterCode: text,
  tests: z.tuple([check, check, check]),
  referenceSolution: text,
})
const module = z.object({
  ...details,
  part: text,
  content: z.object({
    materials: z.array(block).max(100),
    quiz: z.array(question).max(10),
    exercises: z.array(exercise).max(50),
    hintLadder: z.array(text).max(3),
  }).optional(),
})

const common = { courseId: id, outline: z.array(z.object(details)).max(200) }
const request = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('chat'),
    ...common,
    module: module.nullable(),
    messages: z.array(z.object({ role: z.enum(['lecturer', 'assistant']), text: z.string().max(assistantMessageLimit) }))
      .min(1).max(assistantMessagesSent)
      .refine(messages => messages.at(-1)?.role === 'lecturer' && messages.at(-1)!.text.trim() !== ''),
  }),
  z.object({ action: z.literal('scan'), ...common, module }),
])

// Null when the body is not a request the Assistant takes.
export function parseAssistantRequest(body: unknown): AssistantRequest | null {
  if ((JSON.stringify(body) ?? '').length > requestLimit) return null
  const parsed = request.safeParse(body)
  return parsed.success ? parsed.data as AssistantRequest : null
}
