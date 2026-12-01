// The misconception library is retired (ADR 0015): a course spec carries optional
// feedback on tests and quiz choices instead. A spec stored before then, published
// or a draft, is migrated when it is read, so no stored course stops working; a spec
// a lecturer imports or saves now is refused if it still names the library.

const retiredContentFields = ['misconceptionResponses', 'codeMisconception'] as const

type Fields = Record<string, unknown>

function isRecord(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function contents(spec: unknown): { moduleId: string, content: Fields }[] {
  if (!isRecord(spec) || !Array.isArray(spec.modules)) return []
  return spec.modules.flatMap((module: unknown) =>
    isRecord(module) && isRecord(module.content)
      ? [{ moduleId: String(module.id), content: module.content }]
      : [])
}

function questions(content: Fields): Fields[] {
  return Array.isArray(content.quiz) ? content.quiz.filter(isRecord) : []
}

// Refuses a spec that still names the misconception library, saying where and what to use instead.
export function refuseRetiredFields(spec: unknown): void {
  for (const { moduleId, content } of contents(spec)) {
    for (const field of retiredContentFields) {
      if (field in content) {
        throw new Error(`Module ${moduleId}: ${field} is no longer part of a course spec. Write feedback on the exercise tests and choiceFeedback on the quiz choices instead.`)
      }
    }
    const question = questions(content).find(item => 'misconceptions' in item)
    if (question) {
      throw new Error(`Module ${moduleId}, quiz question ${String(question.id)}: misconceptions is no longer part of a course spec. Write choiceFeedback on the quiz choices instead.`)
    }
  }
}

// Migrates a stored spec in place. A wrong choice that named a misconception keeps
// that misconception's response as its feedback, unless the lecturer already wrote
// feedback for the choice; the static code checks are dropped, since tests are the
// only evidence a submission is judged by.
export function retireMisconceptions(spec: unknown): void {
  for (const { content } of contents(spec)) {
    const responses = new Map<string, string>()
    if (Array.isArray(content.misconceptionResponses)) {
      for (const item of content.misconceptionResponses) {
        if (isRecord(item) && typeof item.id === 'string' && typeof item.response === 'string' && item.response.trim()) {
          responses.set(item.id, item.response.trim())
        }
      }
    }
    for (const question of questions(content)) {
      const named = question.misconceptions
      delete question.misconceptions
      if (!isRecord(named)) continue
      const feedback: Fields = isRecord(question.choiceFeedback) ? { ...question.choiceFeedback } : {}
      for (const [choice, id] of Object.entries(named)) {
        const response = typeof id === 'string' ? responses.get(id) : undefined
        if (response && feedback[choice] === undefined) feedback[choice] = response
      }
      if (Object.keys(feedback).length > 0) question.choiceFeedback = feedback
    }
    for (const field of retiredContentFields) delete content[field]
  }
}
