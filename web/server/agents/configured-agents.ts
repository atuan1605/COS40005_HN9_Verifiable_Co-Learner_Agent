import { analysisRequest, createCoLearner, type CoLearner } from '../co-learner'
import { createRealLanguageModel, modelAddressLocked, resolveModelChoice, type ModelSettings } from '../language-model'
import type { MistakeAnalysisStore } from '../storage/mistake-analysis-store'
import type { ModelSettingsStore } from '../storage/model-settings-store'
import type { SubmissionStore } from '../storage/submission-store'
import type { Agents } from './agents'
import { createAgents } from './create-agents'

// The model is built once per request, so an unconditional line would repeat on
// every turn. Only a change of choice is news worth printing.
let lastLogged = ''

function logOnce(line: string): void {
  if (line === lastLogged) return
  lastLogged = line
  console.info(line)
}

export function createConfiguredAgents(settings: ModelSettings, options?: { production?: boolean, studentId?: string }): Agents {
  const production = options?.production ?? false
  const choice = resolveModelChoice(settings, { production })

  // The key is never logged and never named in an error.
  logOnce(`Language model: ${choice.baseUrl}, model ${choice.model}.`)
  const teacher = createRealLanguageModel({
    apiKey: choice.apiKey,
    baseUrl: choice.baseUrl,
    studentId: options?.studentId,
    model: choice.model,
  })
  if (settings.mode !== 'perAgent') return createAgents(teacher)
  const coLearner = resolveModelChoice(settings, { production, role: 'coLearner' })
  return createAgents(teacher, coLearner.model !== choice.model
    ? createRealLanguageModel({
        apiKey: choice.apiKey,
        baseUrl: choice.baseUrl,
        studentId: options?.studentId,
        model: coLearner.model,
      })
    : teacher)
}

// The Co-learner on the same settings row as the Teacher: its own model in perAgent mode,
// the Teacher's model otherwise. It writes the analysis run log, so it needs that store.
export function createConfiguredCoLearner(
  settings: ModelSettings,
  options: { production?: boolean, studentId?: string, analysisRuns: MistakeAnalysisStore, submissions?: SubmissionStore },
): CoLearner | undefined {
  const choice = resolveModelChoice(settings, { production: options.production ?? false, role: 'coLearner' })
  const model = createRealLanguageModel({
    apiKey: choice.apiKey,
    baseUrl: choice.baseUrl,
    studentId: options.studentId,
    model: choice.model,
  })
  const analyse = model.analyse?.bind(model)
  if (!analyse) return undefined
  return createCoLearner({
    analysisRuns: options.analysisRuns,
    submissions: options.submissions,
    analyse(context, signal) {
      const { instructions, prompt, schema } = analysisRequest(context)
      return analyse(instructions, prompt, schema, signal)
    },
  })
}

// A saved record replaces the environment for this turn. An empty store leaves
// the environment in charge, so a server that has never been saved keeps working.
export async function agentsAndCoLearnerForTurn(
  store: ModelSettingsStore,
  env: ModelSettings,
  options?: { production?: boolean, studentId?: string, analysisRuns?: MistakeAnalysisStore, submissions?: SubmissionStore },
): Promise<{ agents: Agents, coLearner?: CoLearner }> {
  const saved = await store.read()
  const settings = saved ?? env
  const production = modelAddressLocked(options?.production)
  const agents = createConfiguredAgents(settings, { production, studentId: options?.studentId })
  const coLearner = options?.analysisRuns
    ? createConfiguredCoLearner(settings, { production, studentId: options?.studentId, analysisRuns: options.analysisRuns, submissions: options.submissions })
    : undefined
  return { agents, ...(coLearner ? { coLearner } : {}) }
}

export async function agentsForTurn(
  store: ModelSettingsStore,
  env: ModelSettings,
  options?: { production?: boolean, studentId?: string },
): Promise<Agents> {
  return (await agentsAndCoLearnerForTurn(store, env, options)).agents
}
