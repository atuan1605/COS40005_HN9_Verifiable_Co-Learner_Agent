import type { LanguageModel } from '../language-model'
import type { Agents } from './agents'
import { createCoLearner } from './co-learner'
import { proposalSchema } from './moves'
import {
  deskmatePrompt,
  deskmateProposeInstructions,
  deskmateRenderInstructions,
  teacherPlanInstructions,
  teacherPlanPrompt,
  teacherPrompt,
  teacherProposeInstructions,
  teacherRenderInstructions,
} from './prompts'

// The Teacher proposes and renders. The Co-learner may use a separate model for
// structured analysis, and defaults to the Teacher's model in shared mode.
export function createAgents(languageModel: LanguageModel, analysisModel = languageModel): Agents {
  return {
    ...(analysisModel.analyse ? { coLearner: createCoLearner(analysisModel.analyse.bind(analysisModel)) } : {}),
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
      // The plan is asked for on its own when a module opens, so it costs no
      // tool loop and its prompt holds only what a plan may point at.
      plan(context) {
        return languageModel.proposeMove(teacherPlanInstructions, teacherPlanPrompt(context), proposalSchema)
      },
    },
    deskmate: {
      propose(context) {
        return languageModel.proposeMove(deskmateProposeInstructions, deskmatePrompt(context), proposalSchema)
      },
      render(context, move) {
        return languageModel.streamReply(deskmateRenderInstructions, deskmatePrompt(context, move))
      },
    },
  }
}
