import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { moveItem, panelOutOfView, newBlock, placeholderImageUrl, renamePart, stepGaps, totalGaps, type EditableModule } from '../app/lecturer/course-editor'

describe('moveItem', () => {
  it('moves an item up or down by one', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b'])
  })

  it('leaves the order alone past either end', () => {
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
  })
})

describe('renamePart', () => {
  it('takes the modules of the part along with the new name', () => {
    const parts = ['Basics', 'Loops']
    const modules = [{ part: 'Basics' }, { part: 'Loops' }, { part: 'Basics' }]
    renamePart(parts, modules, 0, 'Foundations')
    expect(parts).toEqual(['Foundations', 'Loops'])
    expect(modules.map(module => module.part)).toEqual(['Foundations', 'Loops', 'Foundations'])
  })
})

describe('stepGaps', () => {
  const complete: EditableModule = {
    name: 'Variables',
    part: 'Basics',
    summary: 'Naming values',
    content: {
      materials: [{ type: 'text', markdown: 'Hello' }],
      quiz: [{ prompt: 'Q', choices: ['a', 'b', 'c', 'd'], explanation: 'E' }],
      exercises: [{ title: 'T', statement: 'S', referenceSolution: 'x = 1' }],
      hintLadder: ['1', '2', '3'],
    },
  }

  it('counts nothing for a complete module', () => {
    expect(totalGaps(complete, ['Basics'])).toBe(0)
  })

  it('counts each empty field in its own step', () => {
    const module: EditableModule = {
      ...complete,
      summary: ' ',
      part: 'Gone',
      content: {
        materials: [{ type: 'image', url: placeholderImageUrl, alt: '' }],
        quiz: [{ prompt: '', choices: ['a', '', 'c', ''], explanation: 'E' }],
        exercises: [{ title: 'T', statement: '', referenceSolution: '' }],
        hintLadder: ['1', '', '3'],
      },
    }
    expect(stepGaps(module, ['Basics'])).toEqual({ details: 2, materials: 2, quiz: 3, exercises: 2, hints: 1 })
  })

  it('counts the starter text of a new block as still to write', () => {
    const module: EditableModule = { ...complete, content: { ...complete.content!, materials: [newBlock('text'), newBlock('image')] } }
    expect(stepGaps(module, ['Basics']).materials).toBe(3)
  })

  it('asks for at least one material, and only details of a module with no content', () => {
    expect(stepGaps({ ...complete, content: { ...complete.content!, materials: [] } }, ['Basics']).materials).toBe(1)
    expect(totalGaps({ name: 'Later', part: 'Basics', summary: '' }, ['Basics'])).toBe(1)
  })
})

describe('panelOutOfView', () => {
  // A 640px-tall phone screen whose pinned header and save bar end 200px down.
  const clearance = 200
  const viewport = 640

  it('scrolls when the panel top is hidden under the header and save bar', () => {
    expect(panelOutOfView(150, clearance, viewport)).toBe(true)
    expect(panelOutOfView(-900, clearance, viewport)).toBe(true)
  })

  it('scrolls when the panel top is below the screen, as under the outline on a phone', () => {
    expect(panelOutOfView(1800, clearance, viewport)).toBe(true)
  })

  it('scrolls when the panel heading would be cut off at the bottom', () => {
    expect(panelOutOfView(600, clearance, viewport)).toBe(true)
  })

  it('stays put when the panel top is already in view', () => {
    expect(panelOutOfView(200, clearance, viewport)).toBe(false)
    expect(panelOutOfView(400, clearance, viewport)).toBe(false)
  })
})

describe('fields on a phone', () => {
  // iOS zooms into any field under 16px when it takes focus; below md every field is 16px.
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('gives code fields 16px text below md', () => {
    const editor = read('../app/components/lecturer/CourseEditor.vue')
    const codeClass = editor.match(/const codeClass = `([^`]*)`/)?.[1] ?? ''
    expect(codeClass).toContain('${field}')
    expect(codeClass).not.toMatch(/(?:^| )text-(?:xs|sm)/)
    expect(editor).toMatch(/const field = '[^']*(?:^| )text-base\/6 [^']*md:text-sm\/5/)
  })

  it('gives the Common mistakes module picker 16px text below md', () => {
    const picker = read('../app/components/lecturer/CommonMistakes.vue').match(/<select[^>]*class="([^"]*)"/)?.[1] ?? ''
    expect(picker.split(' ')).toContain('text-base')
    expect(picker.split(' ')).toContain('md:text-sm')
    expect(picker.split(' ')).not.toContain('text-sm')
  })
})
