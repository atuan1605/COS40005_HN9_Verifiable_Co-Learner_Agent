// A scripted Teacher, for tests and OffEval. It stands in for the agents themselves, so it
// never sees a prompt: it records the context and the move of each call instead.
import type { Agents, Move, TeacherContext } from '../../server/agents'

// What the scripted agents record about each call.
export interface AgentExchange {
  agent: 'teacher'
  phase: 'propose' | 'plan' | 'render' | 'find' | 'reading'
  context: TeacherContext
  move: Move | null
  // The reply a reading suggestion is asked about.
  reply?: string
}

export interface FakeAgentScript<Context = TeacherContext> {
  // A fixed proposal, or one read from the context, as a real agent reads the roadmap for its scope.
  proposal: Move | null | ((context: Context) => Move | null)
  // The Teacher's plan for a module the student opens, scripted like a proposal.
  plan?: Move | null | ((context: Context) => Move | null)
  text?: string
  fail?: 'propose' | 'render'
  // The passage the Teacher suggests reading after a reply from passages.
  reading?: { passageId: string } | null
  // The queries the Teacher's rewriter returns when a question finds no passage.
  // Absent, the research falls back to the rule-based rewrites.
  rewrite?: string[]
}

export function createFakeAgents(
  script: FakeAgentScript<TeacherContext>,
): Agents & { exchanges: AgentExchange[], rewrites: { message: string, moduleName: string }[] } {
  const exchanges: AgentExchange[] = []
  const rewrites: { message: string, moduleName: string }[] = []

  return {
    exchanges,
    rewrites,
    ...(script.rewrite
      ? {
          async rewriteQuery(message: string, moduleName: string) {
            rewrites.push({ message, moduleName })
            return script.rewrite!
          },
        }
      : {}),
    teacher: {
      async propose(context) {
        const move = proposalFor(script, context)
        exchanges.push({
          agent: 'teacher',
          phase: 'propose',
          context: structuredClone(context),
          move,
        })
        if (script.fail === 'propose') throw new Error('The language model failed.')
        return move
      },
      async *render(context, move) {
        exchanges.push({
          agent: 'teacher',
          phase: 'render',
          context: structuredClone(context),
          move,
        })
        if (script.fail === 'render') throw new Error('The language model failed.')
        for (const delta of spokenChunks(script.text ?? '')) yield delta
      },
      async *answerFind(context) {
        exchanges.push({ agent: 'teacher', phase: 'find', context: structuredClone(context), move: null })
        if (script.fail === 'render') throw new Error('The language model failed.')
        for (const delta of spokenChunks(script.text ?? '')) yield delta
      },
      async plan(context) {
        const move = script.plan === undefined ? null : proposalFor({ proposal: script.plan }, context)
        exchanges.push({
          agent: 'teacher',
          phase: 'plan',
          context: structuredClone(context),
          move,
        })
        return move
      },
      async suggestReading(context, reply) {
        exchanges.push({ agent: 'teacher', phase: 'reading', context: structuredClone(context), move: null, reply })
        return script.reading ?? null
      },
    },
  }
}

function proposalFor<Context>(script: FakeAgentScript<Context>, context: Context): Move | null {
  return typeof script.proposal === 'function' ? script.proposal(context) : script.proposal
}

function spokenChunks(text: string): string[] {
  const parts = text.split(/(\s+)/)
  const chunks: string[] = []
  for (let index = 0; index < parts.length; index += 2) {
    const chunk = `${parts[index] ?? ''}${parts[index + 1] ?? ''}`
    if (chunk.length > 0) chunks.push(chunk)
  }
  return chunks
}
