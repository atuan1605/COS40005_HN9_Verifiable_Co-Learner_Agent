import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Quote, ReadingSuggestion } from '../../shared/turn'
import type { ConversationStore, MessageAuthor, ResumePoint, StoredMessage } from './conversation-store'

const messageColumns = 'id, sequence, author, approved_move, text, exercise_id, created_at, quote, reading_suggestion'

// Scoped to one course: it reads and writes only that course's rows.
// The conversation is read through `reader`, the signed-in student's own client,
// so row level security returns nothing of any other student (#231).
// Writes and the other reads use the secret key.
export function createSupabaseConversationStore(options: {
  url: string
  secretKey: string
  courseId: string
  reader: SupabaseClient
}): ConversationStore {
  const reader = options.reader
  const supabase = createClient(options.url, options.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  async function conversationId(studentId: string, moduleId: string): Promise<string> {
    const existing = await supabase
      .from('conversations')
      .select('id')
      .eq('student_id', studentId)
      .eq('course_id', options.courseId)
      .eq('module_id', moduleId)
      .maybeSingle()
    if (existing.error) throw new Error(existing.error.message)
    if (existing.data) return existing.data.id

    const inserted = await supabase
      .from('conversations')
      .insert({ student_id: studentId, course_id: options.courseId, module_id: moduleId })
      .select('id')
      .single()
    if (!inserted.error) return inserted.data.id
    if (inserted.error.code !== '23505') throw new Error(inserted.error.message)

    const again = await supabase
      .from('conversations')
      .select('id')
      .eq('student_id', studentId)
      .eq('course_id', options.courseId)
      .eq('module_id', moduleId)
      .single()
    if (again.error) throw new Error(again.error.message)
    return again.data.id
  }

  return {
    async displayName(studentId) {
      const result = await supabase
        .from('students')
        .select('display_name')
        .eq('id', studentId)
        .single()
      if (result.error) throw new Error(result.error.message)
      return result.data.display_name
    },
    async resumePoint(studentId) {
      const result = await supabase
        .from('resume_points')
        .select('module_id, exercise_id')
        .eq('student_id', studentId)
        .eq('course_id', options.courseId)
        .maybeSingle()
      if (result.error) throw new Error(result.error.message)
      if (!result.data) return null
      return {
        moduleId: result.data.module_id,
        exerciseId: result.data.exercise_id,
      } satisfies ResumePoint
    },
    async saveResumePoint(studentId, point) {
      const result = await supabase.from('resume_points').upsert({
        student_id: studentId,
        course_id: options.courseId,
        module_id: point.moduleId,
        exercise_id: point.exerciseId,
      }, { onConflict: 'student_id,course_id' })
      if (result.error) throw new Error(result.error.message)
    },
    async messages(studentId, moduleId) {
      const conversation = await reader
        .from('conversations')
        .select('id')
        .eq('student_id', studentId)
        .eq('course_id', options.courseId)
        .eq('module_id', moduleId)
        .maybeSingle()
      if (conversation.error) throw new Error(conversation.error.message)
      if (!conversation.data) return []

      const result = await reader
        .from('messages')
        .select(messageColumns)
        .eq('conversation_id', conversation.data.id)
        .order('sequence', { ascending: true })
      if (result.error) throw new Error(result.error.message)
      return (result.data ?? []).map(presentRow)
    },
    async appendMessage(studentId, moduleId, message) {
      const id = await conversationId(studentId, moduleId)
      const row = {
        conversation_id: id,
        author: message.author,
        approved_move: message.approvedMove,
        text: message.text,
        exercise_id: message.exerciseId,
        quote: message.quote ?? null,
        ...(message.readingSuggestion ? { reading_suggestion: message.readingSuggestion } : {}),
      }
      const messages = supabase.from('messages')
      const insert = message.clientMessageId
        ? messages.upsert({ ...row, client_message_id: message.clientMessageId }, {
            onConflict: 'conversation_id,client_message_id', ignoreDuplicates: true,
          })
        : messages.insert(row)
      const result = await insert.select(messageColumns).maybeSingle()
      if (result.error) throw new Error(result.error.message)
      if (result.data) {
        const saved = presentRow(result.data)
        // The Learning pattern orders diagnostic records against Submissions
        // at database precision, while the conversation view uses ISO millis.
        return saved.author === 'student' && result.data.created_at
          ? { ...saved, recordedAt: result.data.created_at }
          : saved
      }
      if (!message.clientMessageId) throw new Error('Could not store the message.')
      const prior = await supabase.from('messages').select(messageColumns)
        .eq('conversation_id', id).eq('client_message_id', message.clientMessageId).single()
      if (prior.error) throw new Error(prior.error.message)
      return { ...presentRow(prior.data), replayed: true }
    },
    async attachReadingSuggestion(_studentId, _moduleId, messageId, suggestion) {
      const result = await supabase.from('messages').update({ reading_suggestion: suggestion }).eq('id', messageId)
      if (result.error) throw new Error(result.error.message)
    },
  }
}

function presentRow(row: {
  id: string
  sequence: number
  author: string
  approved_move: string | null
  text: string
  exercise_id: string
  created_at: string | null
  quote: unknown
  reading_suggestion?: unknown
}): StoredMessage {
  const readingSuggestion = readingSuggestionOf(row.reading_suggestion)
  return {
    id: row.id,
    sequence: row.sequence,
    author: authorOf(row.author),
    approvedMove: row.approved_move,
    text: row.text,
    exerciseId: row.exercise_id,
    createdAt: row.created_at === null ? null : new Date(row.created_at).toISOString(),
    quote: quoteOf(row.quote),
    ...(readingSuggestion ? { readingSuggestion } : {}),
  }
}

function readingSuggestionOf(value: unknown): ReadingSuggestion | null {
  if (typeof value !== 'object' || value === null) return null
  const { passageId, url, documentTitle, section, page } = value as Record<string, unknown>
  if (typeof passageId !== 'string' || typeof documentTitle !== 'string' || typeof section !== 'string') return null
  return { passageId, ...(typeof url === 'string' ? { url } : {}), documentTitle, section, page: typeof page === 'number' ? page : null }
}

function quoteOf(value: unknown): Quote | null {
  if (typeof value !== 'object' || value === null) return null
  if (!('text' in value) || typeof value.text !== 'string' || value.text.length === 0) return null
  if (!('moduleId' in value) || typeof value.moduleId !== 'string' || value.moduleId.length === 0) return null
  if (!('source' in value) || (value.source !== 'agent' && value.source !== 'materials')) return null
  return { text: value.text, source: value.source, moduleId: value.moduleId }
}

function authorOf(author: string): MessageAuthor {
  if (author === 'student' || author === 'teacher' || author === 'event') {
    return author
  }
  throw new Error('Stored message has an unknown author.')
}
