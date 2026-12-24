import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ReviewEvent } from '../../shared/staff-review'
import { evidenceOf } from '../../server/staff-review/review-mistakes'

const table = readFileSync(new URL('../../app/components/review/LatestActivityTable.vue', import.meta.url), 'utf8')
const panel = readFileSync(new URL('../../app/components/workspace/PracticePanel.vue', import.meta.url), 'utf8')
const page = readFileSync(new URL('../../app/pages/index.vue', import.meta.url), 'utf8')
const review = readFileSync(new URL('../../app/pages/review/[studentNumber].vue', import.meta.url), 'utf8')
const runs = readFileSync(new URL('../../app/components/review/CoLearnerRunsTable.vue', import.meta.url), 'utf8')
const adminAgents = readFileSync(new URL('../../app/pages/admin/agents.vue', import.meta.url), 'utf8')

function event(id: number, type: string, payload: Record<string, unknown>): ReviewEvent {
  return { id, type, time: '2026-12-03T00:00:00.000Z', payload }
}

const snapshotWork = {
  submissions: [],
  conversations: [],
  events: [
    event(1, 'editor_snapshot', { eventId: 'event-1', exerciseId: 'say_hello', hash: '9b2f7c41' }),
    event(2, 'run_finished', { eventId: 'event-2', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'error' }),
  ],
}


describe('editor snapshots in the workspace and review', () => {
  it('sends a snapshot from the editor through the turn route', () => {
    expect(panel).toContain("from '~/drafts/editor-snapshot'")
    expect(panel).toContain('snapshotDue(')
    expect(panel).toContain("emit('snapshot'")
    // The request itself is tested in turn-client.test.ts.
    expect(page).toContain('turns.sendSnapshot(snapshot')
    expect(page).toContain('@snapshot="onSnapshot"')
    expect(page).toContain(':editor-observation="editorObservation"')
  })

  it('shows snapshot events in staff review', () => {
    expect(table).toContain('editor_snapshot: \'Editor snapshot\'')
  })

  it('links a snapshot Mistake record to its activity event and says the code was not kept', () => {
    const record = { source: 'snapshot' as const, moduleId: 'getting_started', exerciseId: 'say_hello', questionId: null, evidenceRef: 'event-1' }
    expect(evidenceOf(record, snapshotWork)).toEqual({ kind: 'snapshot', eventId: 1 })
    expect(evidenceOf({ ...record, exerciseId: 'join_words' }, snapshotWork)).toBeNull()
    expect(evidenceOf({ ...record, evidenceRef: 'event-2' }, snapshotWork)).toBeNull()
    expect(review).toContain("link: 'Open the snapshot (code not kept)'")
    expect(runs).toContain('Open (code not kept)')
    expect(adminAgents).toContain("'student_message', 'snapshot'")
  })
})
