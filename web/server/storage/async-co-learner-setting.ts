// The administrator's Asynchronous Co-learner switch (ADR 0025). `read` is null when nothing has
// been saved, which counts as off.
export interface AsyncCoLearnerSetting {
  read: () => Promise<boolean | null>
  save: (enabled: boolean) => Promise<void>
}

export function createMemoryAsyncCoLearnerSetting(initial: boolean | null = null): AsyncCoLearnerSetting {
  let enabled = initial
  return {
    async read() { return enabled },
    async save(value) { enabled = value },
  }
}
