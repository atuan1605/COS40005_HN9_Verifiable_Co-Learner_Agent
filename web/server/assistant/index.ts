// The Assistant component's interface (ADR 0030): the agent that helps a lecturer write their
// course. It answers about the Course draft it is sent, proposes Suggested edits and looks for
// suggestions. It keeps nothing, reads no store and nothing about a student. The prompts and the
// limits on an edit stay behind this file.
export { createAssistant } from './assistant'
export type { Assistant, ChatInput, ScanInput, AssistantResult } from './assistant'
export { createConfiguredAssistant } from './configured-assistant'
export { parseAssistantRequest } from './request'
