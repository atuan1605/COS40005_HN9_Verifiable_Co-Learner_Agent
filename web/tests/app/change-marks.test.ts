import { describe, expect, it } from 'vitest'
import { changeMarks } from '../../app/lecturer/change-marks'
import { pythonCourseSpec } from '../../server/course/python-course'

const published = pythonCourseSpec
const draft = () => structuredClone(published) as any

describe('change marks against the published course', () => {
  it('marks nothing in an untouched draft', () => {
    expect(changeMarks(draft(), published)).toEqual({ course: null, modules: {} })
  })

  it('marks a changed module M, and nothing once it is changed back by hand', () => {
    const spec = draft()
    const [first] = spec.modules
    const summary = first.summary
    first.summary = 'Something else'
    expect(changeMarks(spec, published)).toEqual({ course: null, modules: { [first.id]: 'M' } })
    first.summary = summary
    expect(changeMarks(spec, published).modules).toEqual({})
  })

  it('marks a module the published course does not have A', () => {
    const spec = draft()
    spec.modules.push({ id: 'new', name: 'New', part: spec.parts[0], summary: '', keywords: [] })
    expect(changeMarks(spec, published)).toEqual({ course: null, modules: { new: 'A' } })
  })

  it('marks the course details M for a changed title or a removed module', () => {
    const titled = draft()
    titled.title = 'Another title'
    expect(changeMarks(titled, published)).toEqual({ course: 'M', modules: {} })
    const shorter = draft()
    shorter.modules.pop()
    expect(changeMarks(shorter, published)).toEqual({ course: 'M', modules: {} })
  })

  it('marks one of two swapped modules M', () => {
    const spec = draft()
    ;[spec.modules[0], spec.modules[1]] = [spec.modules[1], spec.modules[0]]
    expect(Object.values(changeMarks(spec, published).modules)).toEqual(['M'])
  })

  it('ignores the order of keys and an emptied file list', () => {
    const spec = draft()
    const { id, ...rest } = spec.modules[0]
    spec.modules[0] = { ...rest, id }
    const without = { ...published, extraMaterials: undefined }
    spec.extraMaterials = []
    expect(changeMarks(spec, without)).toEqual({ course: null, modules: {} })
  })
})
