import { isRunOutcome, type MessageRequest, type PracticeTestResult, type QuizAnswerRequest, type Quote, type RunFinishedRequest, type RunOutput, type SubmissionRequest } from '../../shared/turn'

// The request body is the browser's, so each event is checked field by field before the turn reads it.

// A message whose optional parts are still unchecked; `messageQuote`, `messageDraft` and `messageRun`
// read them.
type MessageEvent = Omit<MessageRequest, 'draft' | 'run' | 'quote'> & { draft?: unknown, run?: unknown, quote?: unknown }

type RunFinishedEvent = Omit<RunFinishedRequest, 'errorType' | 'errorMessage'> & { errorType?: unknown, errorMessage?: unknown }

export function isOpenEvent(input: unknown): input is { event: 'open' } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'open'
}

export function isSelectModule(input: unknown): input is { event: 'select_module', moduleId: string } {
  return isModuleEvent(input, 'select_module')
}

export function isPreviewModule(input: unknown): input is { event: 'preview_module', moduleId: string } {
  return isModuleEvent(input, 'preview_module')
}

export function isModuleEvent<Event extends 'select_module' | 'preview_module' | 'plan_request'>(
  input: unknown,
  event: Event,
): input is { event: Event, moduleId: string } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === event
    && 'moduleId' in input
    && typeof input.moduleId === 'string'
    && input.moduleId.length > 0
}

export function isSelectExercise(input: unknown): input is { event: 'select_exercise', exerciseId: string } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'select_exercise'
    && 'exerciseId' in input
    && typeof input.exerciseId === 'string'
    && input.exerciseId.length > 0
}

export function isPlanStart(input: unknown): input is { event: 'plan_start', moduleId?: string } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'plan_start'
    && (!('moduleId' in input) || typeof input.moduleId === 'string')
}

export function isDismissStudySuggestion(input: unknown): input is { event: 'dismiss_study_suggestion', key: string } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'dismiss_study_suggestion'
    && 'key' in input
    && typeof input.key === 'string'
}

export function isIdle(input: unknown): input is { event: 'idle' } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'idle'
}

export function isEditorSnapshotRequest(input: unknown): input is { event: 'editor_snapshot' } & Record<string, unknown> {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'editor_snapshot'
}

export function isMessage(input: unknown): input is MessageEvent {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'message'
    && 'text' in input
    && typeof input.text === 'string'
    && input.text.trim().length > 0
    && (!('clientMessageId' in input) || isLearningEventId(input.clientMessageId))
    && (!('moduleId' in input) || typeof input.moduleId === 'string')
    && (!('exerciseId' in input) || typeof input.exerciseId === 'string')
}

export function messageQuote(body: MessageEvent): Quote | null {
  const quote = body.quote
  if (typeof quote !== 'object' || quote === null) return null
  if (!('text' in quote) || typeof quote.text !== 'string' || quote.text.trim() === '') return null
  if (!('moduleId' in quote) || typeof quote.moduleId !== 'string' || quote.moduleId.trim() === '') return null
  if (!('source' in quote) || (quote.source !== 'agent' && quote.source !== 'materials')) return null
  return { text: quote.text.trim(), source: quote.source, moduleId: quote.moduleId.trim() }
}

export function messageDraft(body: MessageEvent): string | null {
  return typeof body.draft === 'string' ? body.draft : null
}

export function messageRun(body: MessageEvent): RunOutput | null {
  const run = body.run
  if (typeof run !== 'object' || run === null) return null
  if (!('stdout' in run) || !('stderr' in run) || !('error' in run)) return null
  if (typeof run.stdout !== 'string' || typeof run.stderr !== 'string') return null
  if (run.error === null) return { stdout: run.stdout, stderr: run.stderr, error: null }
  if (typeof run.error !== 'object' || run.error === null) return null
  if (!('message' in run.error) || !('line' in run.error)) return null
  if (typeof run.error.message !== 'string' || typeof run.error.line !== 'number') return null
  if (!Number.isInteger(run.error.line) || run.error.line < 1) return null
  return {
    stdout: run.stdout,
    stderr: run.stderr,
    error: { message: run.error.message, line: run.error.line },
  }
}

export function isSubmission(input: unknown): input is SubmissionRequest {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'submission'
    && 'code' in input
    && typeof input.code === 'string'
    && 'results' in input
    && Array.isArray(input.results)
    && input.results.length > 0
    && input.results.every(isPracticeResult)
    && (!('attemptId' in input) || (isLearningEventId(input.attemptId)
      && 'moduleId' in input && typeof input.moduleId === 'string'
      && 'exerciseId' in input && typeof input.exerciseId === 'string'))
}

function isPracticeResult(input: unknown): input is PracticeTestResult {
  return typeof input === 'object'
    && input !== null
    && 'name' in input
    && typeof input.name === 'string'
    && input.name.length > 0
    && 'passed' in input
    && typeof input.passed === 'boolean'
    && 'expected' in input
    && typeof input.expected === 'string'
    && 'actual' in input
    && typeof input.actual === 'string'
}

export function isRunFinished(input: unknown): input is RunFinishedEvent {
  return typeof input === 'object' && input !== null
    && 'event' in input && input.event === 'run_finished'
    && 'moduleId' in input && typeof input.moduleId === 'string'
    && 'exerciseId' in input && typeof input.exerciseId === 'string'
    && 'eventId' in input && isLearningEventId(input.eventId)
    && 'outcome' in input && isRunOutcome(input.outcome)
}

export function isQuizAnswer(input: unknown): input is QuizAnswerRequest {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'quiz_answer'
    && 'moduleId' in input
    && typeof input.moduleId === 'string'
    && input.moduleId.length > 0
    && 'questionId' in input
    && typeof input.questionId === 'string'
    && input.questionId.length > 0
    && 'choice' in input
    && typeof input.choice === 'number'
    && (!('firstAnswer' in input) || (input.firstAnswer === true && !('practiceEventId' in input)))
    && (!('practiceEventId' in input) || isLearningEventId(input.practiceEventId))
}

export function isChoiceIndex(choice: number): boolean {
  return Number.isInteger(choice) && choice >= 0 && choice <= 3
}

function isLearningEventId(value: unknown): value is string {
  return typeof value === 'string' && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
}

// The question of a Find: a message that starts with `/find` and a space. Null for any other message.
export function findQuestion(text: string): string | null {
  return /^\/find\s+(\S[\s\S]*)$/.exec(text)?.[1] ?? null
}
