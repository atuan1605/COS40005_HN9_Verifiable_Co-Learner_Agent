import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const table = readFileSync(new URL('../app/components/review/LatestActivityTable.vue', import.meta.url), 'utf8')
const panel = readFileSync(new URL('../app/components/workspace/PracticePanel.vue', import.meta.url), 'utf8')
const page = readFileSync(new URL('../app/pages/index.vue', import.meta.url), 'utf8')

describe('editor snapshots in the workspace and review', () => {
  it('sends a snapshot from the editor through the turn route', () => {
    expect(panel).toContain("from '~/drafts/editor-snapshot'")
    expect(panel).toContain('snapshotDue(')
    expect(panel).toContain("emit('snapshot'")
    expect(page).toContain("event: 'editor_snapshot'")
    expect(page).toContain(':editor-observation="editorObservation"')
  })

  it('shows snapshot events in staff review', () => {
    expect(table).toContain('editor_snapshot: \'Editor snapshot\'')
  })
})
