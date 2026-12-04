import { describe, expect, it } from 'vitest'
import { busiestStop, coursePath, furthestBehind, listedStops, moduleMistakes, pageNumbers, pathStops, studentPage } from '../app/lecturer/course-insights'
import type { LecturerStudent } from '../shared/lecturer'
import type { ModuleState } from '../shared/turn'

const student = (displayName: string, campus: LecturerStudent['campus'], moduleStates: Record<string, ModuleState>, percent = 0): LecturerStudent => ({
  displayName,
  studentNumber: displayName,
  campus,
  email: `${displayName}@example.com`,
  enrolledAt: '2026-11-14T08:00:00Z',
  progress: { mastered: 0, total: 3, percent },
  moduleStates,
})
const modules = [{ id: 'm1', name: 'Variables' }, { id: 'm2', name: 'Loops' }, { id: 'm3', name: 'Files' }]
const an = student('An', 'Hanoi', { m1: 'open' }, 0)
const binh = student('Binh', 'Can Tho', { m1: 'mastered', m2: 'open', m3: 'open' }, 33)
const chi = student('Chi', null, { m1: 'mastered', m2: 'mastered', m3: 'closed' }, 66)

describe('coursePath', () => {
  it('puts each student on the first module open to them, and counts who has mastered each', () => {
    const path = coursePath(modules, [an, binh, chi])

    expect(path.modules.map(item => [item.number, item.name, item.here.map(one => one.displayName), item.mastered])).toEqual([
      [1, 'Variables', ['An'], 2],
      [2, 'Loops', ['Binh'], 1],
      [3, 'Files', [], 0],
    ])
  })

  it('lists a student with no module open apart from the path', () => {
    expect(coursePath(modules, [an, chi]).noneOpen).toEqual([chi])
  })
})

describe('furthestBehind', () => {
  it('lists the least Course progress first, by name when equal, leaving out who finished', () => {
    const done = student('Dung', null, {}, 100)
    const em = student('Em', null, {}, 0)

    expect(furthestBehind([chi, done, em, binh, an], 3).map(one => one.displayName)).toEqual(['An', 'Em', 'Binh'])
    expect(furthestBehind([done], 3)).toEqual([])
  })
})

describe('pathStops', () => {
  it('is every module in course order, then the students with none open', () => {
    expect(pathStops(coursePath(modules, [an, binh, chi])).map(stop => [stop.number, stop.name, stop.here.length, stop.mastered])).toEqual([
      [1, 'Variables', 1, 2],
      [2, 'Loops', 1, 1],
      [3, 'Files', 0, 0],
      [null, 'No module open', 1, null],
    ])
  })
})

describe('studentPage', () => {
  const crowd = Array.from({ length: 23 }, (_, index) => student(`S${index + 1}`, null, {}))

  it('holds 10 students in the order given, and says which of how many they are', () => {
    expect(studentPage(crowd, 1)).toMatchObject({ page: 1, pageCount: 3, from: 1, to: 10 })
    expect(studentPage(crowd, 3)).toMatchObject({ page: 3, from: 21, to: 23 })
    expect(studentPage(crowd, 3).students.map(one => one.displayName)).toEqual(['S21', 'S22', 'S23'])
  })

  it('holds as many as a longer list asks for', () => {
    expect(studentPage(crowd, 2, 20)).toMatchObject({ page: 2, pageCount: 2, from: 21, to: 23 })
  })

  it('stays within the pages there are', () => {
    expect(studentPage(crowd, 9).page).toBe(3)
    expect(studentPage([], 4)).toEqual({ page: 1, pageCount: 1, from: 0, to: 0, students: [] })
  })
})

describe('pageNumbers', () => {
  it('lists every page when there are few', () => {
    expect(pageNumbers(2, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('keeps the ends and the neighbours of the current page when there are many', () => {
    expect(pageNumbers(1, 30)).toEqual([1, 2, null, 30])
    expect(pageNumbers(15, 30)).toEqual([1, null, 14, 15, 16, null, 30])
    expect(pageNumbers(30, 30)).toEqual([1, null, 29, 30])
  })

  it('on a phone keeps only the ends and the current page, so the picker fits one row', () => {
    expect(pageNumbers(2, 5, 'phone')).toEqual([1, 2, 3, 4, 5])
    expect(pageNumbers(1, 9, 'phone')).toEqual([1, null, 9])
    expect(pageNumbers(4, 9, 'phone')).toEqual([1, null, 4, null, 9])
    expect(pageNumbers(2, 9, 'phone')).toEqual([1, 2, null, 9])
    expect(pageNumbers(9, 9, 'phone')).toEqual([1, null, 9])
  })
})

describe('listedStops', () => {
  const stops = pathStops(coursePath(modules, [an, binh]))
  const ids = (list: { id: string }[]) => list.map(stop => stop.id)

  it('lists only the stops with students on them, and counts the ones it leaves out', () => {
    expect(ids(listedStops(stops, false, 'm1').listed)).toEqual(['m1', 'm2'])
    expect(listedStops(stops, false, 'm1').hidden).toBe(2)
  })

  it('lists every stop in course order when asked', () => {
    expect(ids(listedStops(stops, true, 'm1').listed)).toEqual(['m1', 'm2', 'm3', 'none'])
    expect(listedStops(stops, true, 'm1').hidden).toBe(0)
  })

  it('keeps the chosen stop even when nobody is on it', () => {
    expect(ids(listedStops(stops, false, 'm3').listed)).toEqual(['m1', 'm2', 'm3'])
  })
})

describe('busiestStop', () => {
  it('is the stop with the most students, the earlier one when equal', () => {
    const dung = student('Dung', null, { m1: 'mastered', m2: 'open' })
    expect(busiestStop(pathStops(coursePath(modules, [an, binh, dung])))?.name).toBe('Loops')
    expect(busiestStop(pathStops(coursePath(modules, [an, binh])))?.name).toBe('Variables')
  })
})

describe('moduleMistakes', () => {
  const none = { syntax: 0, runtime: 0, logic: 0, concept: 0, strategy: 0, slip: 0 }
  const kinds = [
    { moduleId: 'm1', total: 1, counts: { ...none, syntax: 1 } },
    { moduleId: 'm2', total: 5, counts: { ...none, logic: 3, concept: 1, slip: 1 } },
    { moduleId: 'm3', total: 0, counts: none },
  ]

  it('shows the selected module\'s error kinds, most common first, leaving out kinds with none', () => {
    const view = moduleMistakes(modules, kinds, 'm2')

    expect(view.module).toEqual({ id: 'm2', name: 'Loops', number: 2 })
    expect(view.total).toBe(5)
    expect(view.kinds).toEqual([
      { kind: 'logic', label: 'Logic', count: 3 },
      { kind: 'concept', label: 'Concept', count: 1 },
      { kind: 'slip', label: 'Slip', count: 1 },
    ])
  })

  it('selects the module with the most Mistake records when none is chosen or the choice is gone', () => {
    expect(moduleMistakes(modules, kinds, null).module.id).toBe('m2')
    expect(moduleMistakes(modules, kinds, 'removed').module.id).toBe('m2')
  })

  it('has no kinds for a module without records, and starts on the first module when the course has none', () => {
    expect(moduleMistakes(modules, kinds, 'm3')).toMatchObject({ total: 0, kinds: [] })
    const empty = modules.map(({ id }) => ({ moduleId: id, total: 0, counts: none }))
    expect(moduleMistakes(modules, empty, null)).toMatchObject({ module: { id: 'm1' }, total: 0, kinds: [] })
    expect(moduleMistakes([], [], null)).toEqual({ module: null, total: 0, kinds: [] })
  })
})
