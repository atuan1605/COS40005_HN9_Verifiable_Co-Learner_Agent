// The kind of a Mistake record (ADR 0014), in the order they are listed.
export const errorKinds = ['syntax', 'runtime', 'logic', 'concept', 'strategy', 'slip'] as const
export type ErrorKind = typeof errorKinds[number]
