import { z } from 'zod'
import type { ConnectionCheck, ConnectionReport } from '../../shared/model-settings'
import { createRealLanguageModel } from './real-language-model'
import { resolveModelChoice, type ModelChoice, type ModelSettings } from './model-choice'
import type { ProposalSchema } from './language-model'

// The settings do not describe a call that can be made: a field the model needs is blank or the
// provider is unknown. A provider that refuses is different: that is an answer in the report,
// not a fault here.
export class UnusableSettingsError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnusableSettingsError'
  }
}

// The shape the tool-call question is asked in. It has the same one required field as a proposal, so
// the provider is exercised the way the Teacher will exercise it, but it names no move: this
// component does not know which moves exist, and a connection check must not depend on them.
const probeSchema: ProposalSchema<'checked' | 'none'> = z.object({ proposal: z.enum(['checked', 'none']).nullable() })
const analysisProbe = z.object({ status: z.literal('ok') })

const probePrompt = 'This is a connection check, not a lesson.'

// Probe plain replies and proposals for the Teacher. Separate mode adds a
// structured-output check for the Co-learner, one for the Interviewer and, when it has a model
// of its own, one for the Assistant.
export async function testConnection(settings: ModelSettings, options?: { production?: boolean }): Promise<ConnectionReport> {
  const choice = realChoice(settings, options)
  const coLearner = settings.mode === 'perAgent' ? realChoice(settings, { ...options, role: 'coLearner' }) : null
  const interviewer = settings.mode === 'perAgent' ? realChoice(settings, { ...options, role: 'interviewer' }) : null
  // With no name of its own the Assistant runs on the Teacher's, which is already checked.
  const assistant = settings.mode === 'perAgent' && settings.assistantModelName?.trim()
    ? realChoice(settings, { ...options, role: 'assistant' })
    : null
  const model = createRealLanguageModel({ apiKey: choice.apiKey, baseUrl: choice.baseUrl, model: choice.model })

  const report: ConnectionReport = {
    reply: await check(async () => (await model.reply('Answer with one short sentence and nothing else.', probePrompt)).trim() !== '', choice.apiKey),
    // One step is all a tool call needs, so a model that will not call one fails here rather than
    // spending a cap's worth of calls on the administrator's bill.
    toolCall: await check(async () => {
      const result = await model.proposeWithTools(
        'Call the tool, with the proposal set to "checked". Do not answer in words.',
        probePrompt,
        probeSchema,
        { tools: [], maxSteps: 1 },
      )
      if (result.ended !== 'proposed' || result.proposal !== 'checked') {
        throw new Error('The model did not return the expected proposal tool call.')
      }
      return true
    }, choice.apiKey),
  }
  if (coLearner) report.coLearner = await structuredCheck(coLearner)
  if (interviewer) report.interviewer = await structuredCheck(interviewer)
  if (assistant) report.assistant = await structuredCheck(assistant)
  return report
}

// The bounded structured call the Co-learner, the Interviewer and the Assistant make.
function structuredCheck(choice: ModelChoice): Promise<ConnectionCheck> {
  const model = createRealLanguageModel(choice)
  return check(async () => {
    const result = await model.analyse?.('Return a JSON object with status set to "ok".', probePrompt, analysisProbe, AbortSignal.timeout(5_000))
    if (!analysisProbe.safeParse(result?.output).success) throw new Error('The model did not return the expected structured response.')
    return true
  }, choice.apiKey)
}

// A real model needs every field: a blank one is answered before a call is made, so the administrator is told what to fix instead of watching two timeouts.
function realChoice(settings: ModelSettings, options?: Parameters<typeof resolveModelChoice>[1]): ModelChoice {
  try {
    return resolveModelChoice(settings, options)
  }
  catch (error) {
    throw new UnusableSettingsError(error instanceof Error ? error.message : 'The model settings are not usable.')
  }
}

async function check(ask: () => Promise<boolean>, apiKey: string): Promise<ConnectionCheck> {
  const startedAt = Date.now()
  try {
    if (!await ask()) return { ok: false, ms: elapsedSince(startedAt), error: 'The provider answered with nothing.' }
    return { ok: true, ms: elapsedSince(startedAt) }
  }
  catch (error) {
    const message = error instanceof Error && error.message.trim() !== '' ? error.message : 'The provider did not answer.'
    return { ok: false, ms: elapsedSince(startedAt), error: redactKey(message, apiKey) }
  }
}

function elapsedSince(startedAt: number): number {
  return Date.now() - startedAt
}

// A provider that quotes the key in its complaint would otherwise carry it to the page and into any
// log line the caller writes.
function redactKey(message: string, apiKey: string): string {
  return apiKey === '' ? message : message.split(apiKey).join('…')
}
