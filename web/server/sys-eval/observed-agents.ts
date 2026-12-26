// The turn swallows a model failure and speaks a fallback, which a pass rule could read as good
// behaviour. These agents remember every failure and whether the model was called at all.
import type { Agents } from '../agents'

export interface ObservedAgents {
  agents: Agents
  errors: unknown[]
  readonly called: boolean
}

export function observeAgents(agents: Agents): ObservedAgents {
  const errors: unknown[] = []
  let calls = 0

  function watched<Args extends unknown[], Value>(call: (...args: Args) => Promise<Value>) {
    return async (...args: Args): Promise<Value> => {
      calls += 1
      try {
        return await call(...args)
      }
      catch (error) {
        errors.push(error)
        throw error
      }
    }
  }
  function watchedStream<Args extends unknown[]>(call: (...args: Args) => AsyncIterable<string>) {
    return async function* (...args: Args) {
      calls += 1
      try {
        yield* call(...args)
      }
      catch (error) {
        errors.push(error)
        throw error
      }
    }
  }

  const { teacher, assessResearch, rewriteQuery } = agents
  return {
    errors,
    get called() { return calls > 0 },
    // Tests replace the turn and give no Teacher.
    agents: teacher
      ? {
          ...(assessResearch ? { assessResearch: watched(assessResearch.bind(agents)) } : {}),
          ...(rewriteQuery ? { rewriteQuery: watched(rewriteQuery.bind(agents)) } : {}),
          teacher: {
            propose: watched(teacher.propose.bind(teacher)),
            plan: watched(teacher.plan.bind(teacher)),
            render: watchedStream(teacher.render.bind(teacher)),
            answerFind: watchedStream(teacher.answerFind.bind(teacher)),
            // A failed reading suggestion changes no result, so it is only counted.
            ...(teacher.suggestReading
              ? {
                  suggestReading: (...args) => {
                    calls += 1
                    return teacher.suggestReading!(...args)
                  },
                } satisfies Partial<Agents['teacher']>
              : {}),
            ...(teacher.takeUsage ? { takeUsage: teacher.takeUsage.bind(teacher) } : {}),
          },
        }
      : agents,
  }
}
