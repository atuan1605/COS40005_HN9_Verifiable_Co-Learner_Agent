import { z } from 'zod'

// The move contract, defined once. The move types, the proposal schema the language model is held to,
// and each agent's list of moves in its prompt are all read from here: adding a move is one change.

// The module id a move is about, from the course roadmap, or out_of_course.
const scope = z.string().min(1)

// One step of a proposed Daily plan: the candidate it picks, named by its module, kind and ref (the
// quiz question or exercise id; empty for the materials and review steps). The VerifyShield drops a
// step that is not a candidate.
const planStepSchema = z.object({
  moduleId: z.string().min(1),
  kind: z.enum(['materials', 'quiz', 'exercise', 'review_mistakes']),
  ref: z.string(),
  // Why the step is there, naming a Planning brief finding or the candidate's own fact. The
  // VerifyShield drops a reason that names neither.
  reason: z.object({
    findingId: z.string().min(1),
    text: z.string().min(1),
  }).optional(),
})

// Every move an agent may propose. Which agent may make which is not a matter for the schema: the
// VerifyShield rules on that against the role table (ADR 0003).
const agentMoveSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('explain_concept'), scope }),
  z.object({ type: z.literal('answer_question'), scope }),
  z.object({ type: z.literal('hint_level_N'), level: z.int().min(1).max(3), scope }),
  z.object({ type: z.literal('explain_mistake'), scope }).strict(),
  z.object({ type: z.literal('advance_to_module'), moduleId: z.string().min(1) }),
  z.object({ type: z.literal('stay_and_practise') }),
  // The list is not capped here: a plan with no steps or more than three is
  // refused by the VerifyShield, so the log says which rule refused it.
  z.object({ type: z.literal('propose_plan'), steps: z.array(planStepSchema).max(10) }),
  // A check-in on a Support sign: no payload. The name is the one already stored.
  z.object({ type: z.literal('continue_plan') }),
])

// What either agent returns when asked to propose: one move, or null to stay quiet.
export const proposalSchema = z.object({
  proposal: z.union([z.null(), agentMoveSchema]),
})

export type AgentMove = z.infer<typeof agentMoveSchema>

// The VerifyShield's own move, never proposed by an agent.
type RedirectMove = { type: 'redirect_to_module', scope: string }

export type Move = AgentMove | RedirectMove

export type MoveType = Move['type']

export const moveTypes: readonly MoveType[] = [
  ...agentMoveSchema.options.map(option => option.shape.type.value),
  'redirect_to_module',
]

// The moves that must say which module they are about.
export const scopedMoveTypes: readonly MoveType[] = agentMoveSchema.options
  .filter(option => 'scope' in option.shape)
  .map(option => option.shape.type.value)

export function moveKey(move: Move): string {
  if (move.type === 'hint_level_N') return `hint_level_${move.level}`
  if (move.type === 'advance_to_module') return `advance_to_module:${move.moduleId}`
  return move.type
}

// The Teacher's reading suggestion: one passage id of this turn's retrieval, or null.
// Up to three standalone search queries for the Extra Materials.
export const queryRewriteSchema = z.object({
  proposal: z.union([z.null(), z.object({ queries: z.array(z.string().trim().min(1).max(200)).min(1).max(3) })]),
})

export const readingSuggestionSchema = z.object({
  proposal: z.union([z.null(), z.object({ passageId: z.string().min(1) })]),
})
