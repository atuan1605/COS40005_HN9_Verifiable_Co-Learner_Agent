import { z } from 'zod'
import {
  assistantMessageLimit,
  type AssistantMessage,
  type AssistantModule,
  type AssistantReply,
  type AssistantScan,
  type CourseOutlineEntry,
  type CourseSuggestion,
  type ModuleItem,
} from '../../shared/assistant'
import { callWithin } from '../bounded-call'
import type { LanguageModel, ModelTokenUsage } from '../language-model'
import { suggestedEdits } from './edits'
import { chatInstructions, conversationText, draftText, scanInstructions } from './prompts'

// The lecturer is waiting.
const callTimeoutMs = 60_000
const mostSuggestions = 20

// Each proposal is checked on its own, so one bad edit does not lose the reply.
const replySchema = z.object({ answer: z.string(), edits: z.array(z.unknown()).optional() })
const scanSchema = z.object({ suggestions: z.array(z.unknown()) })
const item = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('details') }),
  z.object({ kind: z.literal('block'), index: z.int().min(0) }),
  z.object({ kind: z.literal('question'), id: z.string() }),
  z.object({ kind: z.literal('exercise'), id: z.string() }),
  z.object({ kind: z.literal('hint'), index: z.union([z.literal(0), z.literal(1), z.literal(2)]) }),
])
const suggestion = z.object({ item, text: z.string().trim().min(1).max(1000) })

export interface ChatInput {
  outline: readonly CourseOutlineEntry[]
  // Null when the course details are open.
  module: AssistantModule | null
  // Oldest first; the last is the lecturer's.
  messages: readonly AssistantMessage[]
}

export interface ScanInput {
  outline: readonly CourseOutlineEntry[]
  module: AssistantModule
}

export interface AssistantResult<Value> {
  // Null when the call failed, ran out of time or could not be read.
  value: Value | null
  // Both null when none were reported.
  tokens: ModelTokenUsage
}

export interface Assistant {
  chat: (input: ChatInput) => Promise<AssistantResult<AssistantReply>>
  scan: (input: ScanInput) => Promise<AssistantResult<AssistantScan>>
}

export function createAssistant(model: LanguageModel): Assistant {
  async function call<Value>(instructions: string, prompt: string, schema: z.ZodType, read: (output: unknown) => Value | null): Promise<AssistantResult<Value>> {
    const result = await callWithin(callTimeoutMs, async (signal) => {
      if (!model.analyse) throw new Error('The model has no structured call.')
      return model.analyse(instructions, prompt, schema, signal)
    })
    if (result.status !== 'ok') return { value: null, tokens: { input: null, output: null } }
    return { value: read(result.value.output), tokens: result.value.tokens }
  }

  return {
    chat({ outline, module, messages }) {
      const prompt = `${draftText(outline, module)}\n\nThe conversation so far:\n\n${conversationText(messages)}`
      return call(chatInstructions, prompt, replySchema, (output) => {
        const reply = replySchema.safeParse(output)
        if (!reply.success) return null
        const answer = reply.data.answer.trim().slice(0, assistantMessageLimit)
        const proposed = reply.data.edits ?? []
        if (answer === '' && proposed.length === 0) return null
        return { answer, ...suggestedEdits(proposed, module) }
      })
    },

    scan({ outline, module }) {
      return call(scanInstructions, draftText(outline, module), scanSchema, (output) => {
        const scan = scanSchema.safeParse(output)
        if (!scan.success) return null
        const suggestions = scan.data.suggestions.flatMap((proposed): CourseSuggestion[] => {
          const parsed = suggestion.safeParse(proposed)
          return parsed.success && holds(module, parsed.data.item) ? [parsed.data] : []
        })
        return { suggestions: suggestions.slice(0, mostSuggestions) }
      })
    },
  }
}

function holds(module: AssistantModule, target: ModuleItem): boolean {
  if (target.kind === 'details') return true
  const content = module.content
  if (!content) return false
  if (target.kind === 'block') return target.index < content.materials.length
  if (target.kind === 'hint') return target.index < content.hintLadder.length
  return (target.kind === 'question' ? content.quiz : content.exercises).some(entry => entry.id === target.id)
}
