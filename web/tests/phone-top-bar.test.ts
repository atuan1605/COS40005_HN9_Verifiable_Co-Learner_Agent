import { describe, expect, it } from 'vitest'
import { phoneTopBar } from '../app/workspace/layout'

const base = { syllabusOpen: false, phonePanel: 'working' as const, moduleName: 'Loops', course: 'Intro to Python' }

describe('phoneTopBar', () => {
  it('names the module and the Study layout in Study', () => {
    expect(phoneTopBar({ ...base, layout: 'study' })).toEqual({ title: 'Loops', layoutName: 'Study' })
  })

  it('names the Syllabus when it fills the work panel', () => {
    expect(phoneTopBar({ ...base, layout: 'study', syllabusOpen: true }).title).toBe('Syllabus')
  })

  it('names the other layouts on the second line, not the course', () => {
    expect(phoneTopBar({ ...base, layout: 'mindmap' })).toEqual({ title: 'Loops', layoutName: 'Progress map' })
    expect(phoneTopBar({ ...base, layout: 'weak-spots' })).toEqual({ title: 'Loops', layoutName: 'Weak spots' })
  })

  it('falls back to the course name before a module is open', () => {
    expect(phoneTopBar({ ...base, layout: 'weak-spots', moduleName: undefined }).title).toBe('Intro to Python')
  })
})
