import type { AssistantReply, AssistantScan } from '../../shared/assistant'
import { parseAssistantRequest, type Assistant, type AssistantResult } from '../assistant'
import { defaultCourseId } from '../course'
import { RequestError } from '../request-error'
import type { AssistantUsageLog } from '../storage/assistant-usage-log'
import type { LecturerStore } from '../storage/lecturer-store'
import { LecturerError, requireLecturer } from './handle-lecturer'

export class AssistantError extends RequestError {
  constructor(readonly statusCode: 502 | 503, message: string) {
    super(message)
    this.name = 'AssistantError'
  }
}

// One question or one module's scan from the lecturer who owns the course (ADR 0030). Neither the
// draft nor the messages are stored; only the call and its tokens are counted. A lecturer has no
// daily limit.
export async function handleAssistant(request: {
  email: string | null
  lecturerEmails: string
  store: Pick<LecturerStore, 'exportSpec'>
  body: unknown
  // Called only for a request that will reach the model; throws when the settings name none.
  assistant: () => Promise<Assistant>
  usage: AssistantUsageLog
}): Promise<AssistantReply | AssistantScan> {
  const email = requireLecturer(request)
  const asked = parseAssistantRequest(request.body)
  if (!asked) throw new LecturerError(400, 'The Assistant cannot read this request. The draft may be too large.')
  if (asked.courseId !== defaultCourseId || !(await request.store.exportSpec(email, defaultCourseId))) {
    throw new LecturerError(404, 'Course not found.')
  }

  let assistant: Assistant
  try {
    assistant = await request.assistant()
  }
  catch (error) {
    console.error('Could not set up the Assistant:', error instanceof Error ? error.message : error)
    throw new AssistantError(503, 'The Assistant has no usable model. Ask the administrator to check Settings.')
  }
  const { value, tokens }: AssistantResult<AssistantReply | AssistantScan> = asked.action === 'chat'
    ? await assistant.chat(asked)
    : await assistant.scan(asked)

  // A count that cannot be written does not cost the lecturer their answer.
  try {
    await request.usage.record({ failed: value === null, inputTokens: tokens.input ?? 0, outputTokens: tokens.output ?? 0 })
  }
  catch (error) {
    console.error('Could not count an Assistant call:', error instanceof Error ? error.message : error)
  }
  if (value === null) throw new AssistantError(502, 'The Assistant did not answer. Try again.')
  return value
}
