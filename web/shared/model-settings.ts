export type ModelMode = 'shared' | 'perAgent'

export type ModelSettingsView = {
  provider: 'real' | 'fake'
  apiKeyMask: string
  baseUrl: string
  modelName: string
  saved: boolean
} & (
  | { mode: 'shared', teacherModelName?: never, coLearnerModelName?: never }
  | { mode: 'perAgent', teacherModelName: string, coLearnerModelName: string }
)

export interface ConnectionCheck {
  ok: boolean
  ms: number
  error?: string
}

export interface ConnectionReport {
  reply: ConnectionCheck
  toolCall: ConnectionCheck
  coLearner?: ConnectionCheck
}
