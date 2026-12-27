import { getCurrentScope, onScopeDispose, ref, shallowRef } from 'vue'
import {
  assistantMessageLimit,
  assistantMessagesSent,
  type AssistantExercise,
  type AssistantMessage,
  type AssistantModule,
  type AssistantReply,
  type AssistantRequest,
  type SuggestedEdit,
} from '#shared/assistant'
import { messageFrom } from '../admin/message'
import type { Outcome } from './course-checks'
import { outlineOf } from './course-issues'
import { applyEdit, canUndo, editState, undoEdit, type AppliedEdit, type EditState } from './suggested-edits'

// The Assistant chat beside the Course editor (Spec 15). It outlives the panel, which closes, and
// changing module; a reload starts empty. Nothing here saves or publishes: applying a Suggested
// edit changes only the draft on screen.

export interface ChatCard {
  key: number
  edit: SuggestedEdit
  // The module the edit was made for, and the draft it was read from.
  moduleId: string
  draft: number
  // For an added block, the block it was to follow.
  follows?: unknown
  applied: AppliedEdit | null
  dismissed: boolean
  // Whether the edited exercise's reference solution passes its tests.
  solution: 'checking' | Outcome | null
}

export type ChatEntry =
  | { role: 'lecturer', text: string }
  // `question` is what was asked, to ask again.
  | { role: 'assistant', text: string, question: string, moduleId: string, cards: ChatCard[], leftOut: number }

// What the Assistant is reminded it said. Its Suggested edits go with the words, so "make it
// shorter" means something before an edit is applied.
function remembered(entry: ChatEntry): string {
  if (entry.role === 'lecturer' || !entry.cards.length) return entry.text
  const edits = entry.cards.map(({ edit, applied, dismissed }) => {
    const { before: _, ...proposed } = edit as SuggestedEdit & { before?: unknown }
    return `${applied ? 'applied' : dismissed ? 'dismissed' : 'not applied'}: ${JSON.stringify(proposed)}`
  })
  return `${entry.text}\n\n[Edits proposed with this answer]\n${edits.join('\n')}`
}

export type CardState = EditState | 'applied' | 'done' | 'dismissed'

export interface CourseChatOptions {
  courseId: string
  modules: () => readonly AssistantModule[]
  // The open module's id; empty for the course details.
  openId: () => string
  send: (request: Extract<AssistantRequest, { action: 'chat' }>, signal: AbortSignal) => Promise<AssistantReply>
  checkSolution: (exercise: Pick<AssistantExercise, 'referenceSolution' | 'tests'>) => Promise<Outcome>
}

export function useCourseChat(options: CourseChatOptions) {
  const entries = ref<ChatEntry[]>([])
  const input = ref('')
  // The question being answered, or null.
  const asking = shallowRef<string | null>(null)
  const failure = shallowRef<{ question: string, message: string } | null>(null)
  const abort = new AbortController()
  // Counts the drafts: discarding or importing replaces the one the edits were read from.
  let draft = 0
  let keys = 0

  const moduleOf = (id: string) => options.modules().find(module => module.id === id)

  async function check(card: ChatCard) {
    const { edit } = card
    if (edit.kind !== 'exercise' || edit.action === 'remove') return
    card.solution = 'checking'
    card.solution = await options.checkSolution(edit.after).catch(() => 'unchecked' as const)
  }

  async function send(text: string = input.value) {
    const question = text.trim()
    if (!question || asking.value !== null) return
    asking.value = question
    failure.value = null
    const open = moduleOf(options.openId())
    const module = open ? JSON.parse(JSON.stringify(open)) as AssistantModule : null
    const readDraft = draft
    const history = entries.value.map((entry): AssistantMessage => ({ role: entry.role, text: remembered(entry) }))
    const messages = [...history, { role: 'lecturer' as const, text: question }]
      .slice(-assistantMessagesSent)
      .map(message => ({ ...message, text: message.text.slice(0, assistantMessageLimit) }))
    try {
      const reply = await options.send({ action: 'chat', courseId: options.courseId, outline: outlineOf(options.modules()), module, messages }, abort.signal)
      const moduleId = module?.id ?? ''
      const cards = reply.edits.map((edit): ChatCard => ({
        key: ++keys,
        edit,
        moduleId,
        draft: readDraft,
        follows: edit.action === 'add' && edit.kind === 'block' ? module?.content?.materials[edit.index - 1] : undefined,
        applied: null,
        dismissed: false,
        solution: null,
      }))
      entries.value.push({ role: 'lecturer', text: question }, { role: 'assistant', text: reply.answer, question, moduleId, cards, leftOut: reply.leftOut })
      // The cards as the entries hold them, so what the checks find shows.
      const added = entries.value.at(-1)
      if (added?.role === 'assistant') added.cards.forEach(check)
      if (input.value.trim() === question) input.value = ''
    }
    catch (error) {
      failure.value = { question, message: messageFrom(error, 'The Assistant did not answer. Try again.') }
      if (!input.value.trim()) input.value = question
    }
    finally {
      asking.value = null
    }
  }

  const retry = () => send(failure.value?.question)

  function state(card: ChatCard): CardState {
    if (card.dismissed) return 'dismissed'
    const module = moduleOf(card.moduleId)
    if (card.applied) return card.draft === draft && canUndo(module, card.applied) ? 'applied' : 'done'
    if (!module) return 'gone'
    return card.draft === draft ? editState(module, card.edit) : 'stale'
  }

  function apply(card: ChatCard) {
    const module = moduleOf(card.moduleId)
    if (!module || state(card) !== 'ready') return
    card.applied = applyEdit(module, card.edit, { newId: () => `exercise_${crypto.randomUUID().slice(0, 8)}`, follows: card.follows })
  }

  function undo(card: ChatCard) {
    const module = moduleOf(card.moduleId)
    if (module && card.applied && state(card) === 'applied' && undoEdit(module, card.applied)) card.applied = null
  }

  function dismiss(card: ChatCard) {
    card.dismissed = true
  }

  function newDraft() {
    draft++
  }

  if (getCurrentScope()) onScopeDispose(() => abort.abort())

  return { entries, input, asking, failure, send, retry, state, apply, undo, dismiss, newDraft }
}

export type CourseChat = ReturnType<typeof useCourseChat>
