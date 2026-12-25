import { createRealLanguageModel, resolveModelChoice, type ModelSettings } from '../language-model'
import { createInterviewer, type Interviewer } from './interviewer'

// The Interviewer on the administrator's settings: its own model in perAgent mode, the shared
// model otherwise.
export function createConfiguredInterviewer(
  settings: ModelSettings,
  options: { production?: boolean, studentId?: string } = {},
): Interviewer {
  const choice = resolveModelChoice(settings, { production: options.production ?? false, role: 'interviewer' })
  return createInterviewer(createRealLanguageModel({
    apiKey: choice.apiKey,
    baseUrl: choice.baseUrl,
    studentId: options.studentId,
    model: choice.model,
  }))
}
