// The exercise or quiz question a mistake was made on. The server's learning
// pattern, the Teacher's prompt and the staff review all name a target this way.
export interface MistakeTarget {
  kind: 'exercise' | 'question'
  id: string
}

// e.g. "exercise say_hello", the way staff-facing text names a target.
export function targetLabel(target: MistakeTarget): string {
  return `${target.kind} ${target.id}`
}
