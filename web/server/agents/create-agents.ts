import type { LanguageModel } from '../language-model'
import type { Agents } from './agents'
import { createCoLearner } from './co-learner'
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

// The Teacher proposes and renders. The Co-learner may use a separate model for
// structured analysis, and defaults to the Teacher's model in shared mode.
export function createAgents(languageModel: LanguageModel, analysisModel = languageModel): Agents {
  return {
    ...(analysisModel.analyse ? { coLearner: createCoLearner(analysisModel.analyse.bind(analysisModel)) } : {}),
    // The Co-learner's model rewrites, as retrieval is the Co-learner's work.
    async rewriteQuery(message, moduleName, conversation) {
      const proposal = await analysisModel.proposeMove(queryRewriteInstructions, queryRewritePrompt(message, moduleName, conversation), queryRewriteSchema)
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
