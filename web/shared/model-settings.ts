export type ModelMode = 'shared' | 'perAgent'

export type ModelSettingsView = {
  provider: 'real'
  apiKeyMask: string
  baseUrl: string
  modelName: string
  saved: boolean
} & (
  | { mode: 'shared', teacherModelName?: never, coLearnerModelName?: never, interviewerModelName?: never, assistantModelName?: never }
  | { mode: 'perAgent', teacherModelName: string, coLearnerModelName: string, interviewerModelName: string, assistantModelName: string }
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
  interviewer?: ConnectionCheck
  assistant?: ConnectionCheck
}
