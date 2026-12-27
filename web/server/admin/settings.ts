import type { AdminSettings, ModelSettingsForm } from '../../shared/admin'
import type { ModelSettingsView } from '../../shared/model-settings'
import { modelAddressLocked, resolveModelChoice, testConnection, UnusableSettingsError, type ConnectionReport, type ModelSettings } from '../language-model'
import type { AsyncCoLearnerSetting } from '../storage/async-co-learner-setting'
import type { ModelSettingsStore } from '../storage/model-settings-store'
import { verifyShieldEnabled, type VerifyShieldStore } from '../verify-shield'
import { AdminRequestError, requestFields, requireProductOwner, type AdministratorCaller } from './administrator'

export class ModelSettingsError extends AdminRequestError {
  constructor(message: string) {
    super(message)
    this.name = 'ModelSettingsError'
  }
}

interface ModelSettingsSource {
  env: ModelSettings
  store: ModelSettingsStore
  // Set by tests. A production server leaves it unset and the address stays locked.
  production?: boolean
}

export interface SettingsRequest extends AdministratorCaller, ModelSettingsSource {
  verifyShield: VerifyShieldStore
  verifyShieldEnv?: string
  // The Asynchronous Co-learner switch (ADR 0025), off unless saved on.
  asyncCoLearner: AsyncCoLearnerSetting
  body: unknown
}

// The settings every student's next turn runs on: the model and the two switches. Answers with
// them as they now stand, whether or not the request changed one.
export async function handleSettings(request: SettingsRequest): Promise<AdminSettings> {
  requireProductOwner(request)
  const { event, enabled } = requestFields(request.body)
  if (event === 'save') await request.store.save(await settingsToStore(modelForm(request.body), request))
  if (event === 'verifyShield') await request.verifyShield.save(switchValue(enabled, 'The VerifyShield switch is missing.'))
  if (event === 'asyncCoLearner') await request.asyncCoLearner.save(switchValue(enabled, 'The Asynchronous Co-learner agent switch is missing.'))
  return {
    model: await present(request.store, request.env),
    verifyShieldOn: verifyShieldEnabled(request.verifyShieldEnv ?? 'on', await request.verifyShield.read()),
    asyncCoLearnerOn: (await request.asyncCoLearner.read()) === true,
  }
}

// Tests the settings on the form, with the key in effect when the form leaves it blank, and saves
// nothing. Provider failures go in the report; invalid settings fail before a call.
export async function handleConnectionTest(request: AdministratorCaller & ModelSettingsSource & { body: unknown }): Promise<ConnectionReport> {
  requireProductOwner(request)
  try {
    return await testConnection(await settingsFromForm(modelForm(request.body), request), { production: modelAddressLocked(request.production) })
  }
  catch (error) {
    if (error instanceof UnusableSettingsError) throw new ModelSettingsError(error.message)
    throw error
  }
}

function switchValue(enabled: unknown, missing: string): boolean {
  if (typeof enabled !== 'boolean') throw new AdminRequestError(missing)
  return enabled
}

// A save and a connection test carry the same fields, and neither may be answered from a
// half-filled form.
function modelForm(body: unknown): ModelSettingsForm {
  const fields = requestFields(body)
  if (typeof fields.provider !== 'string') {
    throw new ModelSettingsError('The model provider is missing.')
  }
  const mode = optionalText(fields, 'mode')
  if (mode !== undefined && mode !== 'shared' && mode !== 'perAgent') {
    throw new ModelSettingsError('Choose shared or separate models.')
  }
  return {
    provider: fields.provider,
    apiKey: optionalText(fields, 'apiKey'),
    baseUrl: optionalText(fields, 'baseUrl'),
    modelName: optionalText(fields, 'modelName'),
    mode,
    teacherModelName: optionalText(fields, 'teacherModelName'),
    coLearnerModelName: optionalText(fields, 'coLearnerModelName'),
    interviewerModelName: optionalText(fields, 'interviewerModelName'),
    assistantModelName: optionalText(fields, 'assistantModelName'),
  }
}

function optionalText(fields: Record<string, unknown>, key: string): string | undefined {
  const value = fields[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new ModelSettingsError(`The ${key} is not text.`)
  return value
}

// A blank API key keeps the key already in effect. The page only ever receives
// a mask, so a save that did not type a new key must not wipe the real one.
async function settingsFromForm(form: ModelSettingsForm, request: ModelSettingsSource): Promise<ModelSettings> {
  const current = await request.store.read() ?? request.env
  const apiKey = form.apiKey !== undefined && form.apiKey.trim() !== ''
    ? form.apiKey
    : current.apiKey
  const mode = form.mode ?? current.mode ?? 'shared'
  return {
    provider: form.provider,
    apiKey,
    baseUrl: form.baseUrl ?? current.baseUrl,
    modelName: form.modelName ?? current.modelName,
    mode,
    ...(mode === 'perAgent' ? {
      teacherModelName: form.teacherModelName ?? current.teacherModelName,
      coLearnerModelName: form.coLearnerModelName ?? current.coLearnerModelName,
      interviewerModelName: form.interviewerModelName ?? current.interviewerModelName,
      assistantModelName: form.assistantModelName ?? current.assistantModelName,
    } : {}),
  }
}

async function settingsToStore(save: ModelSettingsForm, request: ModelSettingsSource): Promise<ModelSettings> {
  const next = await settingsFromForm(save, request)
  const options = { production: modelAddressLocked(request.production) }
  const choice = resolveModelChoiceOrThrow(next, options)

  if (next.mode === 'perAgent') {
    const coLearner = resolveModelChoiceOrThrow(next, { ...options, role: 'coLearner' })
    const interviewer = resolveModelChoiceOrThrow(next, { ...options, role: 'interviewer' })
    const report = await testConnection(next, options)
    const failed = [
      ...(!report.reply.ok || !report.toolCall.ok ? ['Teacher agent'] : []),
      ...(!report.coLearner?.ok ? ['Co-learner agent'] : []),
      ...(!report.interviewer?.ok ? ['Interviewer'] : []),
      ...(report.assistant && !report.assistant.ok ? ['Assistant agent'] : []),
    ]
    if (failed.length > 0) {
      throw new ModelSettingsError(`Connection check failed for ${failed.join(' and ')}. Test the connection for details.`)
    }
    return {
      provider: 'real', apiKey: choice.apiKey, baseUrl: choice.baseUrl, modelName: next.modelName.trim() || choice.model,
      mode: 'perAgent', teacherModelName: choice.model, coLearnerModelName: coLearner.model,
      interviewerModelName: interviewer.model,
      // Kept blank when blank, so it goes on following the Teacher's.
      assistantModelName: next.assistantModelName?.trim() ?? '',
    }
  }

  return {
    provider: 'real',
    apiKey: choice.apiKey,
    baseUrl: choice.baseUrl,
    modelName: choice.model,
    mode: 'shared',
  }
}

function resolveModelChoiceOrThrow(settings: ModelSettings, options: Parameters<typeof resolveModelChoice>[1]) {
  try {
    return resolveModelChoice(settings, options)
  }
  catch (error) {
    throw new ModelSettingsError(error instanceof Error ? error.message : 'The model settings are not usable.')
  }
}

async function present(store: ModelSettingsStore, env: ModelSettings): Promise<ModelSettingsView> {
  const saved = await store.read()
  const settings = saved ?? env
  const provider = settings.provider.trim().toLowerCase() || 'real'
  if (provider !== 'real') {
    throw new ModelSettingsError(`The model provider is "${provider}": the only provider is real.`)
  }
  const view = {
    provider,
    apiKeyMask: maskApiKey(settings.apiKey.trim()),
    baseUrl: settings.baseUrl.trim().replace(/\/+$/, ''),
    modelName: settings.modelName.trim(),
    saved: saved !== null,
  } as const
  return settings.mode === 'perAgent'
    ? {
        ...view,
        mode: 'perAgent',
        teacherModelName: settings.teacherModelName?.trim() ?? '',
        coLearnerModelName: settings.coLearnerModelName?.trim() ?? '',
        // The name the Interviewer runs on, which is the Teacher's when it has none of its own.
        interviewerModelName: settings.interviewerModelName?.trim() || settings.teacherModelName?.trim() || '',
        assistantModelName: settings.assistantModelName?.trim() ?? '',
      }
    : { ...view, mode: 'shared' }
}

// The first few and last few characters are enough to recognise a key. A short
// key would be revealed by that, so it is replaced with an ellipsis instead.
function maskApiKey(apiKey: string): string {
  if (apiKey.length === 0) return ''
  if (apiKey.length < 8) return '…'
  return `${apiKey.slice(0, 3)}…${apiKey.slice(-4)}`
}
