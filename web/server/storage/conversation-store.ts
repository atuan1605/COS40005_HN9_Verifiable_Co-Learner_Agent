import type { Quote, ReadingSuggestion } from '../../shared/turn'

export type MessageAuthor = 'student' | 'teacher' | 'event'

export interface StoredMessage {
  id: string
  sequence: number
  author: MessageAuthor
  approvedMove: string | null
  text: string
  exerciseId: string
  // When the message was written, as an ISO time. Messages written before
  // times were recorded have none.
  createdAt: string | null
  quote: Quote | null
  // The checked reading suggestion a Teacher reply carries, if any.
  readingSuggestion?: ReadingSuggestion | null
}

export interface ResumePoint {
  moduleId: string
  exerciseId: string
}

export interface NewMessage {
  author: MessageAuthor
  approvedMove: string | null
  text: string
  exerciseId: string
  quote?: Quote | null
  readingSuggestion?: ReadingSuggestion | null
  clientMessageId?: string
}

type AppendedMessage = StoredMessage & { replayed?: true, recordedAt?: string }

export interface ConversationStore {
  displayName: (studentId: string) => Promise<string>
  resumePoint: (studentId: string) => Promise<ResumePoint | null>
  saveResumePoint: (studentId: string, point: ResumePoint) => Promise<void>
  messages: (studentId: string, moduleId: string) => Promise<StoredMessage[]>
  appendMessage: (studentId: string, moduleId: string, message: NewMessage) => Promise<AppendedMessage>
  // Attaches the Teacher's reading suggestion to a reply already stored, so the
  // reply is saved before the suggestion is asked for.
  attachReadingSuggestion: (studentId: string, moduleId: string, messageId: string, suggestion: ReadingSuggestion) => Promise<void>
}

export function createMemoryConversationStore(
  displayNames: Readonly<Record<string, string>> = {},
): ConversationStore {
  const resumePoints = new Map<string, ResumePoint>()
  const conversations = new Map<string, StoredMessage[]>()
  const requestedMessages = new Map<string, StoredMessage>()

  function key(studentId: string, moduleId: string) {
    return `${studentId}\0${moduleId}`
  }

  return {
    async displayName(studentId) {
      const name = displayNames[studentId]
      if (name === undefined) throw new Error('That student has no display name.')
      return name
    },
    async resumePoint(studentId) {
      const point = resumePoints.get(studentId)
      return point ? { ...point } : null
    },
    async saveResumePoint(studentId, point) {
      resumePoints.set(studentId, { moduleId: point.moduleId, exerciseId: point.exerciseId })
    },
    async messages(studentId, moduleId) {
      return (conversations.get(key(studentId, moduleId)) ?? []).map(message => ({ ...message }))
    },
    async appendMessage(studentId, moduleId, message) {
      const conversation = key(studentId, moduleId)
      const request = message.clientMessageId ? `${conversation}\0${message.clientMessageId}` : null
      const existing = request ? requestedMessages.get(request) : undefined
      if (existing) return { ...existing, replayed: true }
      const stored = conversations.get(conversation) ?? []
      const appended: StoredMessage = {
        id: crypto.randomUUID(),
        sequence: stored.length + 1,
        author: message.author,
        approvedMove: message.approvedMove,
        text: message.text,
        exerciseId: message.exerciseId,
        createdAt: new Date().toISOString(),
        quote: message.quote ?? null,
        ...(message.readingSuggestion ? { readingSuggestion: { ...message.readingSuggestion } } : {}),
      }
      stored.push(appended)
      conversations.set(conversation, stored)
      if (request) requestedMessages.set(request, appended)
      return { ...appended }
    },
    async attachReadingSuggestion(studentId, moduleId, messageId, suggestion) {
      const message = conversations.get(key(studentId, moduleId))?.find(item => item.id === messageId)
      if (message) message.readingSuggestion = { ...suggestion }
    },
  }
}
