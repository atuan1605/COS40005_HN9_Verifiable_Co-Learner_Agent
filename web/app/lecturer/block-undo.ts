import { getCurrentScope, onScopeDispose, shallowRef, watch, type Ref } from 'vue'
import type { MaterialBlock } from '#shared/turn'

// Removing a material block in the Course editor happens at once, with an Undo offer beside
// where the block was. The offer puts the block back in place, and ends after ten seconds or
// at the next edit.

export const undoWindowMs = 10_000

export interface RemovedBlock {
  moduleId: string
  index: number
  block: MaterialBlock
}

// Takes the block out of the materials and returns what Undo needs to put it back.
export function removeBlock(materials: MaterialBlock[], index: number, moduleId: string): RemovedBlock | null {
  const [block] = materials.splice(index, 1)
  return block ? { moduleId, index, block } : null
}

// Puts a removed block back at its old position, or at the end if the list has since shrunk.
export function restoreBlock(materials: MaterialBlock[], removed: RemovedBlock) {
  materials.splice(Math.min(removed.index, materials.length), 0, removed.block)
}

export interface UndoOffer<T> {
  offer: Readonly<Ref<T | null>>
  open: (item: T) => void
  take: () => T | null
}

// One Undo offer at a time. `edits` reads the draft (as a string, so any change shows); the
// offer ends when it changes from what it was when the offer opened.
export function useUndoOffer<T>(edits: () => string): UndoOffer<T> {
  const offer = shallowRef<T | null>(null)
  let baseline = ''
  let timer: ReturnType<typeof setTimeout> | undefined

  function close() {
    clearTimeout(timer)
    timer = undefined
    offer.value = null
  }

  function open(item: T) {
    close()
    offer.value = item
    baseline = edits()
    timer = setTimeout(close, undoWindowMs)
  }

  function take(): T | null {
    const item = offer.value
    close()
    return item
  }

  watch(edits, (current) => {
    if (offer.value !== null && current !== baseline) close()
  })
  if (getCurrentScope()) onScopeDispose(close)

  return { offer, open, take }
}
