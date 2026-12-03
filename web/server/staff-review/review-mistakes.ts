import type { ReviewEvent, ReviewMistakeEvidence, ReviewMistakeRecord, ReviewSubmission } from '../../shared/staff-review'
import { moduleName, type Course } from '../course'
import type { ReviewConversation, StoredMistakeRecord } from '../storage/staff-review-store'

// The reviewed student's own work in the reviewed course, already read for the review.
// A record's reference becomes a link only when it leads into this.
export interface ReviewedWork {
  submissions: readonly ReviewSubmission[]
  events: readonly ReviewEvent[]
  conversations: readonly ReviewConversation[]
}

// Each stored Mistake record in the review's words, with a link to its evidence where
// the reference leads to the student's own work; no link otherwise.
export function reviewMistakes(records: readonly StoredMistakeRecord[], work: ReviewedWork, course: Course): ReviewMistakeRecord[] {
  return records.map(record => ({
    id: record.id,
    source: record.source,
    moduleId: record.moduleId,
    moduleName: moduleName(course, record.moduleId),
    exerciseId: record.exerciseId,
    questionId: record.questionId,
    errorKind: record.errorKind,
    observation: record.observation,
    confidence: record.confidence,
    time: record.recordedAt,
    evidence: evidenceOf(record, work),
  }))
}

// What a stored reference names: the source, its target and the reference itself.
export type EvidenceReference = Pick<StoredMistakeRecord, 'source' | 'moduleId' | 'exerciseId' | 'questionId' | 'evidenceRef'>

// Where the reference leads in the student's own work; null when it leads nowhere in it.
export function evidenceOf(record: EvidenceReference, work: ReviewedWork): ReviewMistakeEvidence | null {
  if (record.source === 'submission') {
    const submission = work.submissions.find(candidate => candidate.id === record.evidenceRef
      && candidate.moduleId === record.moduleId && candidate.exerciseId === record.exerciseId)
    return submission ? { kind: 'submission', submissionId: submission.id } : null
  }
  if (record.source === 'student_message') {
    const message = work.conversations
      .filter(conversation => conversation.moduleId === record.moduleId)
      .flatMap(conversation => conversation.messages)
      .find(candidate => candidate.id === record.evidenceRef && candidate.author === 'student' && candidate.exerciseId === record.exerciseId)
    return message ? { kind: 'message', moduleId: record.moduleId, messageId: message.id } : null
  }
  if (record.source === 'snapshot') {
    const event = work.events.find(candidate => candidate.type === 'editor_snapshot'
      && candidate.payload.eventId === record.evidenceRef && candidate.payload.exerciseId === record.exerciseId)
    return event ? { kind: 'snapshot', eventId: event.id } : null
  }
  const event = work.events.find(candidate => candidate.payload.eventId === record.evidenceRef
    && candidate.payload.moduleId === record.moduleId
    && (record.source === 'run'
      ? candidate.type === 'run_finished' && candidate.payload.exerciseId === record.exerciseId
      : candidate.type === 'quiz_answered' && candidate.payload.questionId === record.questionId))
  return event ? { kind: 'event', eventId: event.id } : null
}

// The activity events the records or runs link to, so the activity list keeps each one.
export function linkedEventIds(records: readonly Pick<ReviewMistakeRecord, 'evidence'>[]): number[] {
  return records.flatMap(record => record.evidence?.kind === 'event' ? [record.evidence.eventId] : [])
}
