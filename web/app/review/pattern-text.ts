// The Staff review's Learning pattern in plain words.

// Every module's hint ladder has three levels, the first the gentlest (the course spec fixes it).
const hintLevels = 3

// The hint levels the VerifyShield approved in a module, by the most direct one reached.
export function hintUseText(levels: readonly number[]): string {
  return `hints up to level ${Math.max(...levels)} of ${hintLevels}`
}
