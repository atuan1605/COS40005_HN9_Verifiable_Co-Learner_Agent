import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const profile = readFileSync(new URL('../app/pages/profile.vue', import.meta.url), 'utf8')

describe('Teacher check-ins on the profile', () => {
  it('shows the switch with what it allows and saves the new setting', () => {
    expect(profile).toContain('aria-label="Teacher check-ins"')
    expect(profile).toContain('the Teacher may check in once after three quiet minutes in Practice mode')
    expect(profile).toContain('It offers help but never gives a hint unasked.')
    expect(profile).toMatch(/event: 'profile_changed', teacherCheckIns: next/)
  })
})
