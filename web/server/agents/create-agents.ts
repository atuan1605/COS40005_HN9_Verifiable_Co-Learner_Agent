import type { LanguageModel } from '../language-model'
import type { Agents } from './agents'
import { proposalSchema, queryRewriteSchema, readingSuggestionSchema } from './moves'
import {
  queryRewriteInstructions,
  queryRewritePrompt,
  teacherPlanInstructions,
  teacherPlanPrompt,
  teacherPrompt,
  teacherProposeInstructions,
  teacherReadingInstructions,
  teacherReadingPrompt,
  teacherRenderInstructions,
} from './prompts'

// The Teacher proposes, renders and rewrites. The Co-learner's model needs no
// Teacher, so it is built by its own component.
export function createAgents(languageModel: LanguageModel): Agents {
  return {
    // The Teacher's model rewrites, as research is the Teacher's work. Its tokens
    // land in the Teacher run, through the same takeUsage as propose and render.
    async rewriteQuery(message, moduleName, conversation) {
      const proposal = await languageModel.proposeMove(queryRewriteInstructions, queryRewritePrompt(message, moduleName, conversation), queryRewriteSchema)
      return proposal?.queries ?? []
    },
    teacher: {
      // The Teacher looks mastery up with its tools rather than reading it in the prompt. The loop
      // ends as the language model reports, which the tools keep for the decision log.
      async propose(context, tools) {
        const { proposal, ended } = await languageModel.proposeWithTools(teacherProposeInstructions, teacherPrompt(context), proposalSchema, tools)
        tools.loopEnded(ended)
        return proposal
      },
      render(context, move) {
        return languageModel.streamReply(teacherRenderInstructions, teacherPrompt(context, move))
      },
      // The plan is asked for on its own, with no tool loop.
      plan(context) {
        return languageModel.proposeMove(teacherPlanInstructions, teacherPlanPrompt(context), proposalSchema)
      },
      // Asked only when passages were retrieved, after the reply is written.
      suggestReading(context, reply) {
        return languageModel.proposeMove(teacherReadingInstructions, teacherReadingPrompt(context, reply), readingSuggestionSchema)
      },
      ...(languageModel.takeUsage ? { takeUsage: languageModel.takeUsage } : {}),
    },
  }
}
