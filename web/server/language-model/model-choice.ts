import type { ModelMode } from '../../shared/model-settings'

export interface ModelSettings {
  provider: string
  apiKey: string
  baseUrl: string
  modelName: string
  mode?: ModelMode
  teacherModelName?: string
  coLearnerModelName?: string
  // Absent or blank on settings saved before there was an Interviewer: the Teacher's is used.
  interviewerModelName?: string
  // Blank or absent uses the Teacher's.
  assistantModelName?: string
}

type ModelRole = 'teacher' | 'coLearner' | 'interviewer' | 'assistant'

export type ModelChoice = { kind: 'real', apiKey: string, baseUrl: string, model: string }

// DeepSeek's address, the default. The owner may name any other
// OpenAI-compatible host; production only insists that it is https, so
// students' prompts never travel in clear text.
export const approvedModelAddress = 'https://api.deepseek.com'

// Production locks the address unless a caller says otherwise. Tests pass the
// flag outright, so the process environment does not decide them.
export function modelAddressLocked(override?: boolean): boolean {
  return override ?? process.env.NODE_ENV === 'production'
}

// The provider is named outright. A blank name means the real
// OpenAI-compatible client, which is how DeepSeek is reached.
// resolveModelChoice reads neither the environment nor the network. The caller
// says whether this is production. In production the real address has to be
// the approved one; development may name another host.
export function resolveModelChoice(settings: ModelSettings, options?: { production?: boolean, role?: ModelRole }): ModelChoice {
  const provider = settings.provider.trim().toLowerCase() || 'real'

  if (provider === 'real') {
    const address = baseUrl(required(settings.baseUrl, 'base URL'))
    if (options?.production && !isHttpsUrl(address)) {
      throw new Error('The model address must be an https:// URL.')
    }
    return {
      kind: 'real',
      apiKey: required(settings.apiKey, 'API key'),
      baseUrl: address,
      model: modelNameFor(settings, options?.role ?? 'teacher'),
    }
  }

  throw new Error(`The model provider is "${provider}": the only provider is real.`)
}

function modelNameFor(settings: ModelSettings, role: ModelRole): string {
  if (settings.mode !== 'perAgent') return required(settings.modelName, 'model name')
  if (role === 'coLearner') return required(settings.coLearnerModelName ?? '', 'Co-learner agent model name')
  const ownName = role === 'interviewer'
    ? settings.interviewerModelName?.trim()
    : role === 'assistant' ? settings.assistantModelName?.trim() : ''
  return ownName || required(settings.teacherModelName ?? '', 'Teacher agent model name')
}

// A real model cannot be called without these, and a value carrying stray
// whitespace would travel to the provider and come back as a 404. Fail at the
// moment of resolution, naming the field to fix.
function required(value: string, field: string): string {
  const trimmed = value.trim()
  if (trimmed === '') throw new Error(`The ${field} is blank, and a real model needs it.`)
  return trimmed
}

// The client appends /chat/completions itself, so the base URL is the root the
// provider documents. DeepSeek's is https://api.deepseek.com. A trailing slash
// would make that path miss.
function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  }
  catch {
    return false
  }
}

function baseUrl(value: string): string {
  return value.replace(/\/+$/, '')
}
