import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const profile = readFileSync(new URL('../app/pages/profile.vue', import.meta.url), 'utf8')
const activity = readFileSync(new URL('../app/components/review/LatestActivityTable.vue', import.meta.url), 'utf8')

describe('editor observation on the profile', () => {
  it('shows the switch with the DeepSeek notice and saves the new setting', () => {
    expect(profile).toContain('role="switch"')
    expect(profile).toContain('aria-label="Editor observation"')
    expect(profile).toContain('your draft code is sent after a pause in typing and analysed by DeepSeek')
    expect(profile).toContain('It is never kept and never changes your mastery.')
    expect(profile).toMatch(/event: 'profile_changed', editorObservation: next/)
  })

  it('is shown in staff review as a profile change', () => {
    expect(activity).toContain('profile_changed: \'Changed their profile\'')
  })
})
