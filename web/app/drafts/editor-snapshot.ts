// Whether the workspace sends an Editor snapshot of the draft (ADR 0022, spec 05).
// Five seconds after the last edit, at most once every thirty seconds per exercise,
// and only when the code differs from the last hash sent and from the starter code.

export const snapshotPauseMs = 5_000
const snapshotIntervalMs = 30_000

export interface SnapshotMemory {
  // When each exercise last had a snapshot accepted by the decision.
  sentAt: Record<string, number>
  // The hash last sent for each exercise.
  hash: Record<string, string>
}

export interface EditorSnapshot {
  moduleId: string
  exerciseId: string
  hash: string
}

// retryInMs is set when only the thirty second limit holds the snapshot back,
// so the workspace can offer the same code again once the limit passes.
export type SnapshotDecision = { send: false, retryInMs?: number } | { send: true, hash: string }

// FNV-1a. The server never sees the code, only this stable hash of it.
export function codeHash(code: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < code.length; index += 1) {
    hash ^= code.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function snapshotDue(input: {
  enabled: boolean
  now: number
  exerciseId: string
  // When the student last edited the draft.
  editedAt: number
  code: string
  starterCode: string
  memory: SnapshotMemory
}): SnapshotDecision {
  if (!input.enabled) return { send: false }
  if (input.now - input.editedAt < snapshotPauseMs) return { send: false }
  const sentAt = input.memory.sentAt[input.exerciseId]
  if (sentAt !== undefined) {
    const retryInMs = snapshotIntervalMs - (input.now - sentAt)
    if (retryInMs > 0) return { send: false, retryInMs }
  }

  const hash = codeHash(input.code)
  if (hash === codeHash(input.starterCode)) return { send: false }
  if (hash === input.memory.hash[input.exerciseId]) return { send: false }
  return { send: true, hash }
}
