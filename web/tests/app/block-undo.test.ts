import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { MaterialBlock } from '#shared/turn'
import { removeBlock, restoreBlock, undoWindowMs, useUndoOffer } from '../../app/lecturer/block-undo'

const text = (markdown: string): MaterialBlock => ({ type: 'text', markdown })

describe('removing a block and undoing it', () => {
  it('puts the block back at the same position', () => {
    const materials = [text('a'), text('b'), text('c')]
    const removed = removeBlock(materials, 1, 'loops')
    expect(materials).toEqual([text('a'), text('c')])
    restoreBlock(materials, removed!)
    expect(materials).toEqual([text('a'), text('b'), text('c')])
  })

  it('puts the last block back at the end', () => {
    const materials = [text('a'), text('b')]
    const removed = removeBlock(materials, 1, 'loops')
    restoreBlock(materials, removed!)
    expect(materials).toEqual([text('a'), text('b')])
  })

  it('remembers which module the block came from', () => {
    expect(removeBlock([text('a')], 0, 'loops')).toEqual({ moduleId: 'loops', index: 0, block: text('a') })
  })

  it('removes nothing for a position past the end', () => {
    const materials = [text('a')]
    expect(removeBlock(materials, 3, 'loops')).toBeNull()
    expect(materials).toEqual([text('a')])
  })
})

describe('the Undo offer', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  function setup() {
    const draft = ref({ materials: [text('a'), text('b')] })
    const scope = effectScope()
    const undo = scope.run(() => useUndoOffer<string>(() => JSON.stringify(draft.value)))!
    return { draft, scope, undo }
  }

  it('stays open just under ten seconds and ends at ten', async () => {
    const { undo } = setup()
    undo.open('removed')
    vi.advanceTimersByTime(undoWindowMs - 1)
    expect(undo.offer.value).toBe('removed')
    vi.advanceTimersByTime(1)
    expect(undo.offer.value).toBeNull()
    expect(undoWindowMs).toBe(10_000)
  })

  it('ends at the next edit', async () => {
    const { draft, undo } = setup()
    undo.open('removed')
    await nextTick()
    expect(undo.offer.value).toBe('removed')
    draft.value.materials[0] = text('edited')
    await nextTick()
    expect(undo.offer.value).toBeNull()
  })

  it('is not ended by the removal that opened it', async () => {
    const { draft, undo } = setup()
    draft.value.materials.splice(0, 1)
    undo.open('removed')
    await nextTick()
    expect(undo.offer.value).toBe('removed')
  })

  it('hands the offer over once when taken, and is then closed', () => {
    const { undo } = setup()
    undo.open('removed')
    expect(undo.take()).toBe('removed')
    expect(undo.offer.value).toBeNull()
    expect(undo.take()).toBeNull()
  })

  it('a second removal replaces the first offer and restarts the ten seconds', async () => {
    const { draft, undo } = setup()
    undo.open('first')
    vi.advanceTimersByTime(6_000)
    draft.value.materials.splice(0, 1)
    undo.open('second')
    await nextTick()
    vi.advanceTimersByTime(6_000)
    expect(undo.offer.value).toBe('second')
    vi.advanceTimersByTime(4_000)
    expect(undo.offer.value).toBeNull()
  })

  it('stops its timer when the editor goes away', () => {
    const { scope, undo } = setup()
    undo.open('removed')
    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})
