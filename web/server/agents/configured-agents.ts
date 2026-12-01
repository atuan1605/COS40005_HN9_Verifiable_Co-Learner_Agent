import { createRealLanguageModel, modelAddressLocked, resolveModelChoice, type ModelSettings } from '../language-model'
import { weakSpotFor } from '../learning-pattern'
import type { ModelSettingsStore } from '../storage/model-settings-store'
import type { Agents } from './agents'
import { createAgents } from './create-agents'
import { createFakeAgents } from './fake-agents'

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

  if (choice.kind === 'real') {
    // The key is never logged and never named in an error.
    logOnce(`Language model: real, ${choice.baseUrl}, model ${choice.model}.`)
    const connection = {
      apiKey: choice.apiKey,
      baseUrl: choice.baseUrl,
      studentId: options?.studentId,
    }
    const teacher = createRealLanguageModel({ ...connection, model: choice.model })
    if (settings.mode !== 'perAgent') return createAgents(teacher)
    const coLearner = resolveModelChoice(settings, { production, role: 'coLearner' })
    return createAgents(teacher, coLearner.kind === 'real' && coLearner.model !== choice.model
      ? createRealLanguageModel({ ...connection, model: coLearner.model })
      : teacher)
  }

  logOnce('Language model: fake, scripted Teacher replies.')
  const scripted = createFakeAgents({
    // Scoped to the current module, as the real Teacher scopes a question about it.
    proposal: (context) => {
      // A weak spot is answered by reviewing the module's own mistakes, so a rehearsal can walk
      // that revision too; the VerifyShield still rules the move.
      if (context.plan?.agreed && context.plan.triggers.includes('repeated_mistakes')) {
        return { type: 'revise_plan', steps: [{ kind: 'review_mistakes', ref: '' }] }
      }
      // A plan that keeps failing is revised onto an exercise it does not hold yet, so a rehearsal
      // can walk the revision. Only an agreed plan with that trigger is revised; the VerifyShield
      // still rules the move.
      if (context.plan?.agreed && context.plan.triggers.includes('failed_submissions')) {
        const held = new Set(context.plan.steps.map(step => step.ref))
        const next = context.exercises.find(exercise => !held.has(exercise.id))
        if (next) return { type: 'revise_plan', steps: [{ kind: 'exercise', ref: next.id }] }
      }
      return {
        type: 'explain_concept',
        scope: context.roadmap.find(module => module.current)?.id ?? 'out_of_course',
      }
    },
    // The module's materials, then its first exercise, as a real plan would.
    // A module the pattern calls a weak spot opens with the review step.
    plan: context => ({
      type: 'propose_plan',
      steps: [
        ...(weakSpotFor(context.learningPattern, context.moduleId)
          ? [{ kind: 'review_mistakes' as const, ref: '' }]
          : []),
        { kind: 'materials', ref: '' },
        ...(context.exercises[0] ? [{ kind: 'exercise' as const, ref: context.exercises[0].id }] : []),
      ],
    }),
    text: 'A running total has to be created before the loop, so each pass can add to the same number.',
  })
  return {
    ...scripted,
    coLearner: {
      async analyse({ evidenceRef, source }) {
        if (source === 'student_message') {
          return {
            output: { mistakes: [], pattern: null, suggestedFocus: 'none' },
            tokens: { input: null, output: null },
          }
        }
        return {
          output: {
            mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The submitted result differs from what the check expects.', confidence: 'low' }],
            pattern: null,
            suggestedFocus: 'concept',
          },
          tokens: { input: null, output: null },
        }
      },
    },
  }
}

// A saved record replaces the environment for this turn. An empty store leaves
// the environment in charge, so a server that has never been saved keeps working.
export async function agentsForTurn(
  store: ModelSettingsStore,
  env: ModelSettings,
  options?: { production?: boolean, studentId?: string },
): Promise<Agents> {
  const saved = await store.read()
  return createConfiguredAgents(saved ?? env, { production: modelAddressLocked(options?.production), studentId: options?.studentId })
}
